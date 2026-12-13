/**
 * Defaults and parsing for `~/.kodo/etc/ui-settings.json` (kodo-vsix's own
 * display preferences, see `extension/settings-io.ts`). Pure — no file or
 * VS Code access — so the "a missing or malformed key reads as its default"
 * rule can be unit tested; settings-io does the file I/O around it.
 */

import type { UiSettings, UiSettingsPatch } from './settings-panel/types';

export const DEFAULT_UI_SETTINGS: UiSettings = {
  showTimestamps: false,
  timezone: 'system',
  clockFormat: 'ymd_24h',
  enterSubmits: true,
  autoScroll: 'auto',
  pinnedLocalModels: [],
  pinnedCloudVendors: [],
  dismissedLocalLaunchWarnings: [],
  lastAttachDir: '',
  showAllLocalLlmQuants: false,
  sessionsInTabs: true,
};

function stringList(value: unknown, fallback: string[]): string[] {
  return Array.isArray(value) ? value.filter((n): n is string => typeof n === 'string') : fallback;
}

/**
 * Turn the parsed contents of `ui-settings.json` into `UiSettings`, filling in
 * the default for any missing or malformed field — so a key added after the
 * user's file was written (e.g. `sessionsInTabs`, on by default) takes its
 * default for them too. Anything that is not a JSON object yields the
 * defaults.
 */
export function parseUiSettings(parsed: unknown): UiSettings {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return DEFAULT_UI_SETTINGS;
  }
  const raw = parsed as Record<string, unknown>;
  const d = DEFAULT_UI_SETTINGS;
  return {
    showTimestamps: typeof raw.showTimestamps === 'boolean' ? raw.showTimestamps : d.showTimestamps,
    timezone: typeof raw.timezone === 'string' && raw.timezone ? raw.timezone : d.timezone,
    clockFormat: typeof raw.clockFormat === 'string' && raw.clockFormat ? raw.clockFormat : d.clockFormat,
    enterSubmits: typeof raw.enterSubmits === 'boolean' ? raw.enterSubmits : d.enterSubmits,
    autoScroll: raw.autoScroll === 'off' || raw.autoScroll === 'auto' || raw.autoScroll === 'always'
      ? raw.autoScroll
      : d.autoScroll,
    pinnedLocalModels: stringList(raw.pinnedLocalModels, d.pinnedLocalModels),
    pinnedCloudVendors: stringList(raw.pinnedCloudVendors, d.pinnedCloudVendors),
    dismissedLocalLaunchWarnings: stringList(raw.dismissedLocalLaunchWarnings, d.dismissedLocalLaunchWarnings),
    lastAttachDir: typeof raw.lastAttachDir === 'string' ? raw.lastAttachDir : d.lastAttachDir,
    showAllLocalLlmQuants: typeof raw.showAllLocalLlmQuants === 'boolean'
      ? raw.showAllLocalLlmQuants
      : d.showAllLocalLlmQuants,
    sessionsInTabs: typeof raw.sessionsInTabs === 'boolean' ? raw.sessionsInTabs : d.sessionsInTabs,
  };
}

/** The `UiSettings` keys a `set_ui_settings` patch may change — the Kōdo
 *  Settings panel's own; the sidebar pins, launch-warning dismissals and the
 *  attach folder have their own writers in `extension/settings-io.ts`. */
const PANEL_UI_SETTING_KEYS = [
  'showTimestamps', 'timezone', 'clockFormat', 'enterSubmits', 'autoScroll', 'showAllLocalLlmQuants', 'sessionsInTabs',
] as const satisfies readonly (keyof UiSettingsPatch)[];

/**
 * Merge a `set_ui_settings` patch onto the settings currently on disk:
 * every key the patch does not carry keeps its current value (so a Kōdo
 * Settings panel left open in another window cannot write back stale
 * values), keys outside the panel's own are ignored, and a malformed value
 * reads as that key's default (`parseUiSettings`).
 */
export function applyUiSettingsPatch(current: UiSettings, patch: UiSettingsPatch): UiSettings {
  const picked: Record<string, unknown> = {};
  for (const key of PANEL_UI_SETTING_KEYS) {
    if (patch[key] !== undefined) {
      picked[key] = patch[key];
    }
  }
  return parseUiSettings({ ...current, ...picked });
}
