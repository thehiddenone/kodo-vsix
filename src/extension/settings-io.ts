/**
 * Read/write access to `~/.kodo/etc/settings.json` (server-mirrored) and
 * `~/.kodo/etc/ui-settings.json` (kodo-vsix-only), plus the small derived
 * readers (mode, active local/cloud model, folder map) built on top of them.
 */

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import { CATALOG_VENDORS, mergeCloudModels } from '../cloud-catalog-policy';
import { makeRequest } from '../envelope';
import type { UiSettings } from '../settings-panel/types';
import { DEFAULT_UI_SETTINGS, parseUiSettings } from '../ui-settings-parse';
import { sendControl } from './control-send';
import { showTransientNotification } from './server-lifecycle';
import { DEFAULT_BEDROCK_REGION, DEFAULT_CLOUD_VENDOR, DEFAULT_LOCAL_MODEL, state } from './state';
import { broadcastSamplingContext } from './sampling-context';
import { broadcastThinkingContext } from './thinking-context';
import { captureIntoActiveSession } from './session-llm-capture';

function kodoHomeDir(): string {
  return path.join(os.homedir(), '.kodo');
}

function settingsPath(): string {
  return path.join(kodoHomeDir(), 'etc', 'settings.json');
}

export function readSettings(): Record<string, unknown> {
  try {
    return JSON.parse(fs.readFileSync(settingsPath(), 'utf8')) as Record<string, unknown>;
  } catch {
    return {};
  }
}

/** Merge a patch into the global ~/.kodo/etc/settings.json, preserving other keys. */
export function writeSettings(patch: Record<string, unknown>): void {
  const settings = readSettings();
  Object.assign(settings, patch);
  fs.mkdirSync(path.dirname(settingsPath()), { recursive: true });
  fs.writeFileSync(settingsPath(), JSON.stringify(settings, null, 2), 'utf8');
}

/**
 * `~/.kodo/etc/ui-settings.json` — kodo-vsix's own display preferences (Kōdo
 * Settings' "General" section: where sessions open, Show Timestamps, …). Deliberately a **separate file** from
 * `settings.json`: that one mirrors state the kodo server also reads/writes
 * (mode, active models, …); this one is pure client-side display preference
 * the server never sees, so it gets its own file rather than sharing that
 * wire-format-adjacent one.
 */
function uiSettingsPath(): string {
  return path.join(kodoHomeDir(), 'etc', 'ui-settings.json');
}

/** Read `ui-settings.json`, filling in defaults for a missing file or any
 *  malformed/missing field (`parseUiSettings`; never throws). */
export function readUiSettings(): UiSettings {
  return readUiSettingsIfReadable() ?? DEFAULT_UI_SETTINGS;
}

/**
 * Like `readUiSettings`, but `null` when the file exists and cannot be read
 * or parsed — an I/O error, malformed JSON, or another window caught between
 * `writeUiSettings`' truncate and write (an empty file). A missing file still
 * reads as the defaults. For callers that must not act on a transient misread
 * as if the user had chosen the defaults (`applySessionPlacement`: reading
 * `sessionsInTabs: true` by mistake would move the docked session out).
 */
export function readUiSettingsIfReadable(): UiSettings | null {
  let text: string;
  try {
    text = fs.readFileSync(uiSettingsPath(), 'utf8');
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === 'ENOENT' ? DEFAULT_UI_SETTINGS : null;
  }
  try {
    return parseUiSettings(JSON.parse(text));
  } catch {
    return null;
  }
}

/** Overwrite `ui-settings.json` with `settings` (the whole object — unlike
 *  `writeSettings`'s patch-merge, there are no other keys in this file to
 *  preserve) and return it, so the caller can push the same value onward
 *  without a redundant re-read. */
export function writeUiSettings(settings: UiSettings): UiSettings {
  fs.mkdirSync(path.dirname(uiSettingsPath()), { recursive: true });
  fs.writeFileSync(uiSettingsPath(), JSON.stringify(settings, null, 2), 'utf8');
  return settings;
}

/** Pin/unpin a local LLM registry entry for the sidebar's card ordering.
 *  Newly pinned names are appended, so `pinnedLocalModels` is in pin order
 *  (oldest pin first/topmost) — see `sidebar-provider.ts`'s `renderLocalCards`. */
export function togglePinnedLocalModel(name: string): UiSettings {
  const settings = readUiSettings();
  const pinnedLocalModels = settings.pinnedLocalModels.includes(name)
    ? settings.pinnedLocalModels.filter((n) => n !== name)
    : [...settings.pinnedLocalModels, name];
  return writeUiSettings({ ...settings, pinnedLocalModels });
}

/** Same as `togglePinnedLocalModel` but for cloud vendor keys. */
export function togglePinnedCloudVendor(vendor: string): UiSettings {
  const settings = readUiSettings();
  const pinnedCloudVendors = settings.pinnedCloudVendors.includes(vendor)
    ? settings.pinnedCloudVendors.filter((v) => v !== vendor)
    : [...settings.pinnedCloudVendors, vendor];
  return writeUiSettings({ ...settings, pinnedCloudVendors });
}

/** Permanently suppress the pre-launch memory/llama.cpp-version warning
 *  dialog (`confirmLocalLlamaLaunch`, `extension/local-llm-registry.ts`) for
 *  one local registry entry — the "Start anyway, don't ask again" button's
 *  effect. One-way (unlike `togglePinnedLocalModel`, this never removes
 *  `name` again) and idempotent (a no-op write if already dismissed). */
export function dismissLocalLaunchWarnings(name: string): UiSettings {
  const settings = readUiSettings();
  if (settings.dismissedLocalLaunchWarnings.includes(name)) {
    return settings;
  }
  return writeUiSettings({
    ...settings,
    dismissedLocalLaunchWarnings: [...settings.dismissedLocalLaunchWarnings, name],
  });
}

/** Remember the directory the "+" attach-file dialog last opened into, so
 *  the next attach opens there instead of VS Code's own last-used default.
 *  Host-only; see `UiSettings.lastAttachDir`'s doc comment. */
export function setLastAttachDir(dir: string): UiSettings {
  return writeUiSettings({ ...readUiSettings(), lastAttachDir: dir });
}

/** Push the current "Show Timestamps" flags to every open session tab in
 *  this window — called right after `set_ui_settings` writes them, mirroring
 *  `broadcastThinkingContext`. */
export function broadcastUiSettings(settings: UiSettings): void {
  for (const s of state.sessions.values()) {
    s.updateUiSettings(settings);
  }
}

/** Logical-root folder map: VS-Code-disambiguated name → physical path. */
export function buildFolderMap(): Record<string, string> {
  const folders = vscode.workspace.workspaceFolders ?? [];
  const byName = new Map<string, vscode.WorkspaceFolder[]>();
  for (const f of folders) {
    const list = byName.get(f.name) ?? [];
    list.push(f);
    byName.set(f.name, list);
  }
  const map: Record<string, string> = {};
  for (const [name, list] of byName) {
    if (list.length === 1) {
      map[name] = list[0].uri.fsPath;
    } else {
      for (const f of list) {
        const parent = path.basename(path.dirname(f.uri.fsPath));
        map[`${name} (${parent})`] = f.uri.fsPath;
      }
    }
  }
  return map;
}

/**
 * Absolute path of the `.code-workspace` file the window was opened from, or
 * `undefined` for a plain folder workspace. Deliberately excludes VS Code's
 * own in-memory `untitled:` scheme (minted for a brand-new multi-root
 * workspace, e.g. right after `addWorkspaceFolder` promotes a folder-less
 * window past its first folder) — there is no file on disk a future session
 * could reopen, so remembering it would be actively wrong.
 */
export function codeWorkspaceFile(): string | undefined {
  const file = vscode.workspace.workspaceFile;
  return file?.scheme === 'file' ? file.fsPath : undefined;
}

export function readMode(): 'local' | 'cloud' {
  return readSettings()['mode'] === 'cloud' ? 'cloud' : 'local';
}

export function readActiveLocalModel(): string {
  const models = readSettings()['models'] as Record<string, unknown> | undefined;
  return typeof models?.['local'] === 'string' ? models['local'] : DEFAULT_LOCAL_MODEL;
}

export function readActiveCloudVendor(): string {
  const value = readSettings()['active_cloud_vendor'];
  return typeof value === 'string' && value ? value : DEFAULT_CLOUD_VENDOR;
}

/** Meta's account-wide "contributor" pricing tier (kodo/doc/SETTINGS.md
 *  §2.2a) -- `false` (off) unless the settings.json key is explicitly `true`. */
export function readMetaContributorTier(): boolean {
  return readSettings()['meta_contributor_tier'] === true;
}

/** OpenRouter's Cloud AI Settings tab "Auto mode" toggle (kodo/doc/SETTINGS.md
 *  §2.2b) -- `false` (Manual mode) unless the settings.json key is explicitly
 *  `true`. */
export function readOpenRouterAutoMode(): boolean {
  return readSettings()['openrouter_auto_mode'] === true;
}

/** The AWS region Bedrock is called in (kodo/doc/SETTINGS.md §2.2c).
 *  Bedrock is regional — the model catalog, the available cross-region
 *  inference profiles, and pricing all depend on it. Deliberately a plain
 *  setting rather than part of the stored credential: a region is not a
 *  secret. */
export function readBedrockRegion(): string {
  const value = readSettings()['bedrock_region'];
  return typeof value === 'string' && value ? value : DEFAULT_BEDROCK_REGION;
}

/** The AWS profile Bedrock's token is minted from (kodo/doc/SETTINGS.md §2.2c).
 *  `''` means none: AWS_PROFILE stays unset and botocore's default credential
 *  chain applies, which is what an instance role or environment credentials
 *  need. */
export function readBedrockProfile(): string {
  const value = readSettings()['bedrock_profile'];
  return typeof value === 'string' ? value : '';
}

/** Every vendor's "use one model for all effort levels" shortcut
 *  (kodo/doc/SETTINGS.md's `models.cloud_uniform`) -- `{enabled: false,
 *  modelId: null}` for a vendor missing from settings.json entirely (a fresh
 *  install, or one predating this key). Mirrors `readCloudModels`' merge
 *  pattern: known vendors always come back with a well-formed entry, never
 *  `undefined`, so callers never need an extra fallback. */
export function readCloudUniform(): Record<string, { enabled: boolean; modelId: string | null }> {
  const result: Record<string, { enabled: boolean; modelId: string | null }> = {};
  for (const vendor of [...CATALOG_VENDORS, ...Object.keys(FIXED_CLOUD_MODEL_DEFAULTS)]) {
    result[vendor] = { enabled: false, modelId: null };
  }
  const models = readSettings()['models'] as Record<string, unknown> | undefined;
  const cloudUniform = models?.['cloud_uniform'];
  if (cloudUniform && typeof cloudUniform === 'object') {
    for (const [vendor, entry] of Object.entries(cloudUniform as Record<string, unknown>)) {
      if (entry && typeof entry === 'object') {
        const e = entry as Record<string, unknown>;
        result[vendor] = {
          enabled: e.enabled === true,
          modelId: typeof e.model_id === 'string' ? e.model_id : null,
        };
      }
    }
  }
  return result;
}

/**
 * Display-only fallback for the two vendors whose tier defaults are fixed
 * rather than read from a fetched catalog — mirrors the kodo server's own
 * `_DEFAULT_USER_SETTINGS["models"]["cloud"]` (kodo/src/kodo/server/_config.py).
 * The seven catalog vendors (`CATALOG_VENDORS`) take theirs from
 * `cloud_registry`'s `tier_defaults` instead (kodo/doc/CLOUD_CATALOG.md §10).
 * Never written to disk from here.
 */
const FIXED_CLOUD_MODEL_DEFAULTS: Record<string, Record<string, string>> = {
  // OpenRouter has no fixed lineup at all -- every tier defaults to the
  // router pseudo-model "openrouter/auto", overridable per tier in Manual
  // mode (kodo/doc/LLM_REGISTRY.md §3a).
  openrouter: {
    low: 'openrouter/auto',
    medium: 'openrouter/auto',
    high: 'openrouter/auto',
    max: 'openrouter/auto',
  },
  // Bedrock has no fixed lineup either, and unlike OpenRouter no router
  // pseudo-model to fall back on -- every Converse call names a concrete
  // model or inference profile. All four tiers start on one broadly
  // available cross-region Claude profile, meant to be re-pointed from the
  // Bedrock tab's picker once the catalog has loaded for the user's region
  // (kodo/doc/LLM_REGISTRY.md §3b).
  bedrock: {
    low: 'us.anthropic.claude-sonnet-4-6',
    medium: 'us.anthropic.claude-sonnet-4-6',
    high: 'us.anthropic.claude-sonnet-4-6',
    max: 'us.anthropic.claude-sonnet-4-6',
  },
};

/** vendor -> effort -> model_id, mirrors settings.json's `models.cloud`, with
 *  every tier it leaves unset filled from the vendor's catalog `tier_defaults`
 *  (or, for OpenRouter and Bedrock, their fixed defaults). A catalog vendor
 *  whose catalog has not arrived yet has only its stored picks. */
export function readCloudModels(): Record<string, Record<string, string>> {
  const models = readSettings()['models'] as Record<string, unknown> | undefined;
  return mergeCloudModels(models?.['cloud'], state.cloudRegistryState, FIXED_CLOUD_MODEL_DEFAULTS);
}

export function setMode(mode: 'cloud' | 'local'): void {
  writeSettings({ mode });
  sendControl(makeRequest('config.reload'));
  state.modeState = mode;
  state.sidebarProvider?.update({ mode });
  const label = mode === 'cloud' ? 'cloud AI (API key required)' : 'local AI via llama.cpp';
  showTransientNotification(`Kōdo: switched to ${label}.`);
  broadcastThinkingContext();
  broadcastSamplingContext();
  captureIntoActiveSession();
}
