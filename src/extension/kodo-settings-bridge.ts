/**
 * Everything that opens the Kōdo Settings panel and answers the messages it
 * sends back — the fetch-then-createOrShow sequence, the sidebar's two
 * "jump to a specific tab" entry points, and the full `KodoSettingsMessage`
 * dispatch (rules, stuck-detection, notes, llama.cpp, sessions, HF tokens, cloud
 * keys/models, and the former "Local Inference" panel's message set).
 */

import * as vscode from 'vscode';
import * as cloudCredentials from '../cloud-credentials';
import { makeRequest } from '../envelope';
import * as hfTokens from '../hf-tokens';
import { KodoSettingsPanel, type LocalModelModal } from '../settings-panel/panel';
import type {
  AgentsState,
  KodoSettingsMessage,
  SessionListEntry,
  SkillsState,
} from '../settings-panel/types';
import { applyUiSettingsPatch } from '../ui-settings-parse';
import {
  cloudAiStateForPanel,
  pruneMissingCloudKeys,
  pushCloudAiSettingsState,
  refreshBedrockCatalog,
  refreshOpenRouterCatalog,
  setBedrockProfile,
  setBedrockRegion,
  setCloudModel,
  setCloudUniformEnabled,
  setCloudUniformModel,
  setMetaContributorTier,
  setOpenRouterAutoMode,
} from './cloud-ai-settings';
import { installAwsCli, recheckAwsSetup, runAwsConfigure } from './aws-setup';
import { fetchHarborOptionsForPanel } from './benchmark';
import { refreshCloudCatalog, refreshCloudCatalogSilently } from './cloud-catalog';
import { sendControl, sendControlAwait } from './control-send';
import { parseHfSearchReply } from './hf-search';
import {
  installLlamaCpp,
  llamaCppInfoForPanel,
  promptInstallLlamaCppVersion,
  refreshLlamaCppVersionInfo,
  uninstallLlamaCpp,
  updateLlamaCppToLatest,
} from './llamacpp';
import { dwarfStarInfoForPanel, installDwarfStar, refreshDwarfStarStatus, uninstallDwarfStar } from './dwarfstar';
import {
  pickGgufFile,
  pushLocalInferenceState,
  revealLocalLlmFiles,
  sendCheckLocalLlmUpdates,
  setActiveProfile,
  setKnobs,
  setLlamaServerOverride,
} from './local-llm-registry';
import { currentWorkspaceShapeForList, parseRememberedWorkspace, resumeSessionIntoWorkspace } from './session-resume';
import { fetchGlobalRules, parseRuleEntries } from './security-rules';
import { broadcastUiSettings, readUiSettings, writeUiSettings } from './settings-io';
import { state } from './state';
import { fetchNotesSettings, parseNotesSettings } from './notes-settings';
import { fetchStuckDetection, parseStuckDetection } from './stuck-detection';
import { fetchCommandScreening, setCommandScreening } from './command-screening';
import { fetchDefaultAgent, parseDefaultAgent } from './default-agent';
import { fetchHousekeeperLlm } from './housekeeper-llm';
import { applySessionPlacement, findBySessionId, newSession, openExistingSession } from './window-sessions';

/** The built-in non-interactive agent behind "Add local LLM (GGUF) from
 *  huggingface.com" (kodo/src/kodo/agents/kodo_model_importer.json). It is
 *  absent from `top_agents.list` by design, so its name is known here. */
const MODEL_IMPORTER_AGENT = 'kodo_model_importer';

/** The built-in non-interactive agent behind the Agents table's "Review with AI"
 *  button (kodo/src/kodo/agents/kodo_agent_review.json, kodo/doc/AGENT_BUILDER.md
 *  §5.3). Absent from `top_agents.list` for the same reason as the importer. */
const AGENT_REVIEW_AGENT = 'kodo_agent_review';

/** The query of the newest `hf_search` the import dialog sent. Replies can
 *  arrive out of order (each is answered from its own server task), and one
 *  for text the user has already typed past must not replace newer results. */
let latestHfSearchQuery = '';

/** Search Hugging Face for GGUF repos as the user types in the "Add local LLM
 *  (GGUF) from huggingface.com" dialog (`local_llm.hf_search`,
 *  kodo/doc/WS_PROTOCOL.md §7.6m). The reply lands in `hfSearch`; a failure
 *  is shown inline in the dialog, never as a toast, since a search fires on
 *  every pause in typing. The timeout outlasts the server's own Hub timeout,
 *  so a slow Hub comes back as the server's error rather than ours. */
async function searchHfForPanel(query: string): Promise<void> {
  latestHfSearchQuery = query;
  let resp: Record<string, unknown>;
  try {
    resp = await sendControlAwait('local_llm.hf_search', { query }, 12_000);
  } catch {
    resp = { results: [], error: 'Could not reach the Kōdo server.' };
  }
  if (query !== latestHfSearchQuery) { return; }
  KodoSettingsPanel.instance?.update({ hfSearch: parseHfSearchReply(query, resp) });
}

/** The sidebar's "Local inference settings" button — opens (or reveals) the
 * Kōdo Settings panel with its "Local Inference" tab forced selected (the
 * standalone "Local Inference Settings" panel this used to open directly was
 * folded into that panel as a tab). */
export function openLocalInferenceSettings(): void {
  void openKodoSettings('local-inference');
  // Fire-and-forget — the reply (local_llm.updates_available) lands later
  // and re-pushes state on its own (onLocalLlmUpdatesAvailable).
  sendCheckLocalLlmUpdates();
}

/** The sidebar's "Cloud AI settings" button — opens (or reveals) the Kōdo
 * Settings panel with the currently active cloud vendor's tab forced
 * selected (the standalone "Cloud AI Settings" panel this used to open
 * directly was folded into that panel, one tab per vendor). */
export function openCloudAiSettings(): void {
  void openKodoSettings(state.activeCloudVendorState);
}

/** Fetch `session.list` and shape it for the Kōdo Settings panel's
 * "Sessions" list — the same data `pickSession()` parses (reusing
 * `parseRememberedWorkspace`), so opening the panel needs only this one
 * `session.list` round-trip. Returns `[]` (and shows a toast) if the server
 * is unreachable. */
async function fetchSessionsForPanel(): Promise<SessionListEntry[]> {
  try {
    const resp = await sendControlAwait('session.list', currentWorkspaceShapeForList());
    const list = Array.isArray(resp.sessions) ? (resp.sessions as Record<string, unknown>[]) : [];
    return list.map((s) => ({
      id: String(s.id ?? ''),
      name: String(s.name ?? s.id ?? ''),
      agent: typeof s.agent === 'string' ? s.agent : null,
      agentLabel: typeof s.agent_label === 'string' ? s.agent_label : null,
      taken: Boolean(s.taken),
      workspace: parseRememberedWorkspace(s.workspace),
    }));
  } catch {
    vscode.window.showErrorMessage('Kōdo: could not reach the server to list sessions.');
    return [];
  }
}

/** Fetch the installed Agent Skills backing the Kōdo Settings panel's "Skills"
 * section (`skills.list`, kodo/doc/WS_PROTOCOL.md §7.6j). `root` comes from the
 * server rather than being rebuilt here, so the path the section tells the user
 * to drop skills into is always the one the server actually scans. Entries with
 * a non-empty `error` are kept — the section renders them as error rows so a
 * broken skill can be seen and deleted (kodo/doc/SKILLS.md §5). Returns an empty
 * listing (and shows a toast) if the server is unreachable. */
async function fetchSkillsForPanel(): Promise<SkillsState> {
  try {
    const resp = await sendControlAwait('skills.list', {});
    return parseSkillsResponse(resp);
  } catch {
    vscode.window.showErrorMessage('Kōdo: could not reach the server to list skills.');
    return { root: '', skills: [] };
  }
}

/** Shape a `skills.list.ack`/`skills.delete.ack` payload into `SkillsState`.
 * Both acks carry the same listing, which is what lets a delete refresh the
 * table from its own response with no follow-up round-trip. */
function parseSkillsResponse(resp: Record<string, unknown>): SkillsState {
  const list = Array.isArray(resp.skills) ? (resp.skills as Record<string, unknown>[]) : [];
  return {
    root: typeof resp.root === 'string' ? resp.root : '',
    skills: list.map((s) => ({
      name: String(s.name ?? ''),
      description: String(s.description ?? ''),
      path: String(s.path ?? ''),
      error: String(s.error ?? ''),
      builtin: s.builtin === true,
    })),
  };
}

/** Fetch the user-installed agents backing the Kōdo Settings panel's "Agents"
 * section (`agents.list`, kodo/doc/WS_PROTOCOL.md §7.6l). `root` comes from the
 * server rather than being rebuilt here, so the path the section tells the user
 * to drop a bundle into is always the one the server actually scans. Entries
 * with a non-empty `error` are kept — the section renders them as error rows so
 * a broken bundle can be seen and deleted (kodo/doc/USER_AGENTS.md §5). Returns
 * an empty listing (and shows a toast) if the server is unreachable. */
async function fetchAgentsForPanel(): Promise<AgentsState> {
  try {
    const resp = await sendControlAwait('agents.list', {});
    return parseAgentsResponse(resp);
  } catch {
    vscode.window.showErrorMessage('Kōdo: could not reach the server to list agents.');
    return { root: '', agents: [], builtins: [], topBuiltins: [] };
  }
}

/** Shape any `agents.*` ack into `AgentsState`. Every one of them carries the
 * same listing, which is what lets an install, a delete and a reload each
 * refresh the table from its own response with no follow-up round-trip. */
function parseAgentsResponse(resp: Record<string, unknown>): AgentsState {
  const list = Array.isArray(resp.agents) ? (resp.agents as Record<string, unknown>[]) : [];
  const builtins = Array.isArray(resp.builtins)
    ? (resp.builtins as Record<string, unknown>[])
    : [];
  const topBuiltins = Array.isArray(resp.top_builtins)
    ? (resp.top_builtins as Record<string, unknown>[])
    : [];
  return {
    root: typeof resp.root === 'string' ? resp.root : '',
    agents: list.map((a) => ({
      name: String(a.name ?? ''),
      kind: String(a.kind ?? 'agent'),
      version: String(a.version ?? ''),
      label: String(a.label ?? ''),
      description: String(a.description ?? ''),
      path: String(a.path ?? ''),
      error: String(a.error ?? ''),
      warnings: typeof a.warnings === 'number' ? a.warnings : 0,
      selectable: a.selectable === true,
    })),
    builtins: builtins.map((b) => ({
      name: String(b.name ?? ''),
      kind: String(b.kind ?? 'agent'),
      label: String(b.label ?? ''),
    })),
    topBuiltins: topBuiltins.map((b) => ({
      name: String(b.name ?? ''),
      label: String(b.label ?? ''),
      description: String(b.description ?? ''),
    })),
  };
}

/** Open an installed agent's folder in a new window (folder icon).
 * The path comes from `agents.list`, so it is the server's own resolved path. */
async function openAgentFolder(agentPath: string): Promise<void> {
  if (!agentPath) {
    return;
  }
  await vscode.commands.executeCommand('vscode.openFolder', vscode.Uri.file(agentPath), {
    forceNewWindow: true,
  });
}

/** Delete a user-installed agent from the panel's "Agents" list (trash icon).
 * Both the success and failure acks carry the refreshed listing, so the table
 * updates from the response either way — a failure is most often an agent
 * someone already removed from disk, and the refreshed table shows that. */
async function deleteAgentFromSettingsPanel(name: string, kind: string): Promise<void> {
  const choice = await vscode.window.showWarningMessage(
    `Delete the ${kind} "${name}"?`,
    {
      modal: true,
      detail: 'This is a destructive action that cannot be undone. The files will be '
        + 'permanently deleted from disk.\n\n'
        + 'A session currently running this agent will say so on its next prompt rather '
        + 'than silently continuing as a different one.',
    },
    'Yes',
  );
  if (choice !== 'Yes') {
    return;
  }
  let resp: Record<string, unknown>;
  try {
    resp = await sendControlAwait('agents.delete', { name, kind });
  } catch {
    vscode.window.showErrorMessage('Kōdo: could not reach the server to delete this agent.');
    return;
  }
  KodoSettingsPanel.instance?.update({ agents: parseAgentsResponse(resp) });
  const error = String(resp.error ?? '');
  if (error) {
    vscode.window.showErrorMessage(`Kōdo: could not delete this agent — ${error}`);
  }
}

/** Read a source for installable agents (`agents.install_scan`), for the
 * install modal's review step. Nothing is written by this call: a cloned source
 * goes to a throwaway temp directory the server deletes before replying. */
async function scanAgentSourceForPanel(source: string): Promise<void> {
  let resp: Record<string, unknown>;
  try {
    resp = await sendControlAwait('agents.install_scan', { source }, 70_000);
  } catch {
    KodoSettingsPanel.instance?.update({
      agentScan: {
        source,
        ok: false,
        candidates: [],
        conflicts: '',
        error: 'Could not reach the server.',
      },
    });
    return;
  }
  const list = Array.isArray(resp.candidates)
    ? (resp.candidates as Record<string, unknown>[])
    : [];
  KodoSettingsPanel.instance?.update({
    agentScan: {
      source,
      ok: resp.ok === true,
      candidates: list.map((c) => ({
        name: String(c.name ?? ''),
        kind: String(c.kind ?? 'agent'),
        version: String(c.version ?? ''),
        installedVersion: String(c.installed_version ?? ''),
        error: String(c.error ?? ''),
      })),
      conflicts: String(resp.conflicts ?? ''),
      error: String(resp.error ?? ''),
    },
  });
}

/** Install from a source (`agents.install`). `replace` is the user's answer to
 * the keep-or-replace question, applying to every conflicting entry. The server
 * reloads its registry before replying, so a newly installed agent is
 * selectable immediately — the refreshed listing on the ack is what the table
 * redraws from. */
async function installAgentsFromPanel(source: string, replace: boolean): Promise<void> {
  let resp: Record<string, unknown>;
  try {
    resp = await sendControlAwait('agents.install', { source, replace }, 70_000);
  } catch {
    KodoSettingsPanel.instance?.update({
      agentInstall: {
        source,
        ok: false,
        installed: [],
        kept: [],
        skipped: [],
        missing: [],
        error: 'Could not reach the server.',
      },
    });
    return;
  }
  const strings = (value: unknown): string[] =>
    Array.isArray(value) ? value.map((v) => String(v)) : [];
  KodoSettingsPanel.instance?.update({
    agents: parseAgentsResponse(resp),
    agentInstall: {
      source,
      ok: resp.ok === true,
      installed: strings(resp.installed),
      kept: strings(resp.kept),
      skipped: strings(resp.skipped),
      missing: strings(resp.missing),
      error: String(resp.error ?? ''),
    },
  });
}

/** Rebuild the server's agent registry (`agents.reload`), for a bundle the user
 * edited by hand. A failed reload leaves the previous working set live, so this
 * reports the error rather than treating it as a broken session. */
async function reloadAgentsFromPanel(): Promise<void> {
  let resp: Record<string, unknown>;
  try {
    resp = await sendControlAwait('agents.reload', {});
  } catch {
    vscode.window.showErrorMessage('Kōdo: could not reach the server to reload agents.');
    return;
  }
  KodoSettingsPanel.instance?.update({ agents: parseAgentsResponse(resp) });
  const error = String(resp.error ?? '');
  if (error) {
    vscode.window.showErrorMessage(`Kōdo: agents could not be reloaded — ${error}`);
  }
}

/** Plan a copy of a built-in agent (`agents.copy_scan`, kodo/doc/AGENT_BUILDER.md
 * §3), for the copy modal's review step. Nothing is written by this call. */
async function scanAgentCopyForPanel(name: string, prefix: string): Promise<void> {
  let resp: Record<string, unknown>;
  try {
    resp = await sendControlAwait('agents.copy_scan', { name, prefix });
  } catch {
    KodoSettingsPanel.instance?.update({
      agentCopyScan: {
        name, prefix, ok: false, members: [], conflicts: '', error: 'Could not reach the server.',
      },
    });
    return;
  }
  const members = Array.isArray(resp.members) ? (resp.members as Record<string, unknown>[]) : [];
  KodoSettingsPanel.instance?.update({
    agentCopyScan: {
      name,
      prefix,
      ok: resp.ok === true,
      members: members.map((m) => ({
        source: String(m.source ?? ''),
        name: String(m.name ?? ''),
        kind: String(m.kind ?? 'agent'),
        installedVersion: String(m.installed_version ?? ''),
      })),
      conflicts: String(resp.conflicts ?? ''),
      error: String(resp.error ?? ''),
    },
  });
}

/** Copy a built-in agent into `~/.kodo/agents` (`agents.copy`). `replace` is
 * the user's answer to the keep-or-replace question. The server reloads its
 * registry before replying, so a copied top-level agent is in the picker at
 * once, and the ack's listing is what the Agents table redraws from. */
async function copyAgentFromPanel(name: string, prefix: string, replace: boolean): Promise<void> {
  let resp: Record<string, unknown>;
  try {
    resp = await sendControlAwait('agents.copy', { name, prefix, replace });
  } catch {
    KodoSettingsPanel.instance?.update({
      agentCopy: {
        name, prefix, ok: false, copied: [], kept: [], failed: [],
        error: 'Could not reach the server.',
      },
    });
    return;
  }
  const strings = (value: unknown): string[] =>
    Array.isArray(value) ? value.map((v) => String(v)) : [];
  KodoSettingsPanel.instance?.update({
    // A refused copy carries no listing; keep the table as it is then.
    ...(Array.isArray(resp.agents) ? { agents: parseAgentsResponse(resp) } : {}),
    agentCopy: {
      name,
      prefix,
      ok: resp.ok === true,
      copied: strings(resp.copied),
      kept: strings(resp.kept),
      failed: strings(resp.failed),
      error: String(resp.error ?? ''),
    },
  });
}

/** Validate one agent (`agents.validate`, kodo/doc/AGENT_BUILDER.md §5) for the
 * report modal: the load check plus the deterministic lint's warnings. */
async function validateAgentForPanel(name: string): Promise<void> {
  let resp: Record<string, unknown>;
  try {
    resp = await sendControlAwait('agents.validate', { name });
  } catch {
    KodoSettingsPanel.instance?.update({
      agentReport: { name, ok: false, report: null, error: 'Could not reach the server.' },
    });
    return;
  }
  const raw = resp.report && typeof resp.report === 'object'
    ? (resp.report as Record<string, unknown>)
    : null;
  const findings = raw && Array.isArray(raw.findings)
    ? (raw.findings as Record<string, unknown>[])
    : [];
  KodoSettingsPanel.instance?.update({
    agentReport: {
      name,
      ok: resp.ok === true && raw !== null,
      report: raw === null ? null : {
        name: String(raw.name ?? name),
        kind: String(raw.kind ?? 'agent'),
        load: raw.load === 'error' ? 'error' : 'ok',
        error: String(raw.error ?? ''),
        path: String(raw.path ?? ''),
        findings: findings.map((f) => ({
          rule: String(f.rule ?? ''),
          severity: String(f.severity ?? 'warning'),
          line: typeof f.line === 'number' ? f.line : null,
          message: String(f.message ?? ''),
        })),
      },
      error: String(resp.error ?? ''),
    },
  });
}

/** Open an agent's prompt file at a report finding's line, in this window. */
async function openAgentFile(filePath: string, line: number | null): Promise<void> {
  if (!filePath) {
    return;
  }
  const document = await vscode.workspace.openTextDocument(vscode.Uri.file(filePath));
  const editor = await vscode.window.showTextDocument(document, { preview: false });
  if (line !== null && line > 0) {
    const position = new vscode.Position(line - 1, 0);
    editor.selection = new vscode.Selection(position, position);
    editor.revealRange(new vscode.Range(position, position), vscode.TextEditorRevealType.InCenter);
  }
}

/** "Install from a local folder…" — a native folder picker whose result is fed
 * back into the same install modal as a repository URL would be, so the
 * keep-or-replace step is never skipped just because the source is local. */
async function pickAgentSource(): Promise<void> {
  const picked = await vscode.window.showOpenDialog({
    canSelectFiles: false,
    canSelectFolders: true,
    canSelectMany: false,
    openLabel: 'Use this folder',
    title: 'Choose a folder holding an agent bundle',
  });
  if (!picked || picked.length === 0) {
    return;
  }
  KodoSettingsPanel.instance?.openInstallAgents(picked[0].fsPath);
}

/** Open (or reveal) the Kōdo Settings panel, seeded with the current global
 * rules, stuck-detection settings, sessions and skills fetched up-front (the
 * llama.cpp latest-build check is the one thing that is NOT awaited — see
 * below). Pass `selectSection` (e.g. `'local-inference'`, or a cloud vendor
 * key like `'anthropic'`) to force the left nav to a specific tab — used by
 * `openLocalInferenceSettings`/`openCloudAiSettings` above; omitted, the
 * panel opens on whatever tab it last showed (or "General" for a brand-new
 * panel).
 *
 * State is fetched BEFORE the panel is created so its webview is constructed
 * with fully-populated state. The previous approach opened the panel with an
 * empty list and relied on a later `security.rules.list` response arriving
 * as an async `update` postMessage;
 * that message could race the freshly-created webview's load and be dropped,
 * leaving the panel showing nothing (the panel has no static shell — every
 * row is produced by the webview's `render()`, which only ran on receipt of
 * an `update`). Fetching first makes the initial data ride the reliable
 * `ready`→`update` handshake instead — `selectSection` rides that same
 * handshake (see `KodoSettingsPanel.createOrShow`/`selectSection`).
 *
 * The async llama.cpp refresh below is not a relapse into that bug: it lands
 * through `panel.update()`, which folds the patch into `KodoSettingsPanel`'s
 * own `state` before posting, so a push that beats the webview's load is
 * re-sent whole by the `ready` handler. What must not go async is state the
 * panel has no stand-in to render meanwhile — `llamaCpp` has one
 * (`latestChecking`, rendered as "checking…"). */
export async function openKodoSettings(
  selectSection?: string,
  localModelModal?: LocalModelModal,
): Promise<void> {
  const [
    rules, stuckDetection, housekeeperLlm, defaultAgent, sessions, skills, agents, notes, commandScreening,
  ] =
    await Promise.all([
      fetchGlobalRules(),
      fetchStuckDetection(),
      fetchHousekeeperLlm(),
      fetchDefaultAgent(),
      fetchSessionsForPanel(),
      fetchSkillsForPanel(),
      fetchAgentsForPanel(),
      fetchNotesSettings(),
      fetchCommandScreening(),
    ]);
  // The one deliberate exception to "fetch before opening": the llama.cpp
  // version check is started here but never awaited — awaiting it delayed the
  // whole panel by however long the server's GitHub Releases scan took
  // (seconds). It is kicked off BEFORE the panel is seeded so the seed already
  // carries `latestChecking`, and pushes its own `llamaCpp` update when the
  // answer lands. Every read below is a fresh `llamaCppInfoForPanel()` rather
  // than one hoisted variable, so a check that finishes mid-open is never
  // clobbered by a stale seed.
  void refreshLlamaCppVersionInfo();
  // Same for DwarfStar's (much cheaper) status: never awaited, rendered as
  // "checking…" until it lands.
  void refreshDwarfStarStatus();
  // Unlike the four above, ui-settings.json is a local file kodo-vsix alone
  // owns — no server round trip — and the "Local Inference" tab's fields are
  // already continuously maintained in module state (see
  // `pushLocalInferenceState`), so both read synchronously rather than
  // joining the Promise.all.
  const uiSettings = readUiSettings();
  const localInference = {
    localRegistry: state.localRegistryState,
    llamaServerOverridePath: state.llamaServerOverridePathState,
    detectedVramGb: state.detectedVramGbState,
    detectedRamGb: state.detectedRamGbState,
    downloads: state.localDownloadsState,
    isMac: process.platform === 'darwin',
    updatableNames: state.localUpdatableNamesState,
    samplingSpecs: state.samplingSpecsState,
    knobDefs: state.knobDefsState,
    llamaArgCatalog: state.llamaArgCatalogState,
  };
  // Sweep dead keys before reading the key lists: the panel's "Active" badge
  // comes straight off cloud_settings.json, so a key whose secret is gone
  // would otherwise be displayed as usable right up until a turn asks for it.
  await pruneMissingCloudKeys();
  const cloudAi = cloudAiStateForPanel();
  const panel = KodoSettingsPanel.createOrShow(
    state.extensionContext!.extensionUri,
    {
      rules, stuckDetection, housekeeperLlm, defaultAgent, sessions, sessionRules: null, skills,
      notes, agents, agentScan: null, agentInstall: null, agentCopyScan: null, agentCopy: null,
      agentReport: null, harborOptions: null,
      llamaCpp: llamaCppInfoForPanel(),
      dwarfStar: dwarfStarInfoForPanel(),
      skillScan: null, skillInstall: null, hfSearch: null, commandScreening,
      uiSettings, hfTokens: hfTokens.listTokens(), ...localInference, ...cloudAi,
    },
    (msg) => void onKodoSettingsMessage(msg),
    selectSection,
    localModelModal,
  );
  // For an already-open panel, createOrShow only revealed it (initialState is
  // ignored) — push the freshly-fetched state in explicitly so re-opening the
  // panel always reflects current state. `sessionRules` is deliberately left
  // untouched here (omitted from the patch) — closing and reopening the panel
  // while the "Session Settings" modal state is stale just means its next
  // gear-icon click re-fetches, no need to blow away a matching one.
  panel.update({
    rules, stuckDetection, housekeeperLlm, defaultAgent, sessions, skills, agents, notes, uiSettings,
    llamaCpp: llamaCppInfoForPanel(),
    dwarfStar: dwarfStarInfoForPanel(),
    commandScreening,
    hfTokens: hfTokens.listTokens(), ...localInference, ...cloudAi,
  });
}

/** Delete a session by id from the Kōdo Settings panel's "Sessions" list —
 * same confirmation copy as `session-controller.ts`'s `_confirmAndDelete`,
 * but travels over the control connection via `session.delete_by_id`
 * (kodo/doc/WS_PROTOCOL.md §7.6e) rather than `session.delete`, since the
 * panel isn't that session's own tab connection (and the session may not
 * even be live). The panel's trash icon already disables itself for a
 * `taken` session, so this only ever fires for one this window doesn't own. */
async function deleteSessionFromSettingsPanel(sessionId: string): Promise<void> {
  const choice = await vscode.window.showWarningMessage(
    'Delete this Kōdo session?',
    {
      modal: true,
      detail: 'This is a destructive action that cannot be undone. All agent history '
        + 'associated with this session will be permanently deleted.\n\n'
        + 'The project this session was working on will not be affected.',
    },
    'Yes',
  );
  if (choice !== 'Yes') {
    return;
  }
  let resp: Record<string, unknown>;
  try {
    resp = await sendControlAwait('session.delete_by_id', { session_id: sessionId });
  } catch {
    vscode.window.showErrorMessage('Kōdo: could not reach the server to delete this session.');
    return;
  }
  if (resp.type === 'session.delete_by_id.error') {
    const message = typeof resp.message === 'string' ? resp.message : 'Unknown error.';
    vscode.window.showErrorMessage(`Kōdo: failed to delete this session — ${message}`);
    return;
  }
  KodoSettingsPanel.instance?.update({ sessions: await fetchSessionsForPanel() });
}

/** Scan a git repo for installable Agent Skills (`skills.install_scan`,
 * kodo/doc/WS_PROTOCOL.md §7.6j) — the install-from-repository modal's first
 * step. The result always lands in `skillScan`, success or failure, so the
 * modal's "Scanning…" state always clears; a missing `git` CLI or a clone
 * failure additionally shows an error toast, matching every other
 * server-round-trip failure in this file. A clone can take a while over the
 * network, hence the longer-than-default timeout. */
async function scanSkillRepoForPanel(repoUrl: string): Promise<void> {
  let resp: Record<string, unknown>;
  try {
    resp = await sendControlAwait('skills.install_scan', { repo_url: repoUrl }, 70_000);
  } catch {
    vscode.window.showErrorMessage('Kōdo: could not reach the server to scan this repository.');
    KodoSettingsPanel.instance?.update({
      skillScan: { repoUrl, ok: false, skills: [], error: 'Could not reach the server.' },
    });
    return;
  }
  const ok = resp.ok === true;
  const list = Array.isArray(resp.skills) ? (resp.skills as Record<string, unknown>[]) : [];
  KodoSettingsPanel.instance?.update({
    skillScan: {
      repoUrl,
      ok,
      skills: list.map((s) => ({
        name: String(s.name ?? ''),
        description: String(s.description ?? ''),
      })),
      error: typeof resp.error === 'string' ? resp.error : '',
    },
  });
  if (!ok) {
    const message = typeof resp.error === 'string' ? resp.error : 'Unknown error.';
    vscode.window.showErrorMessage(`Kōdo: could not scan this repository — ${message}`);
  }
}

/** Install the user's selected skills from a git repo (`skills.install`,
 * kodo/doc/WS_PROTOCOL.md §7.6j) — the install modal's final step. Same
 * result-lands-either-way contract as `scanSkillRepoForPanel` above, and also
 * refreshes the main Skills table from the same reply — it carries the
 * post-install listing, the same refresh-from-response convention
 * `deleteSkillFromSettingsPanel` uses. */
async function installSkillsFromPanel(
  repoUrl: string,
  install: { name: string; overwrite: boolean }[],
): Promise<void> {
  let resp: Record<string, unknown>;
  try {
    resp = await sendControlAwait('skills.install', { repo_url: repoUrl, install }, 70_000);
  } catch {
    vscode.window.showErrorMessage('Kōdo: could not reach the server to install these skills.');
    KodoSettingsPanel.instance?.update({
      skillInstall: {
        repoUrl, ok: false, installed: [], conflicts: [], missing: [],
        error: 'Could not reach the server.',
      },
    });
    return;
  }
  const ok = resp.ok === true;
  const strings = (v: unknown): string[] => (Array.isArray(v) ? v.map((x) => String(x)) : []);
  KodoSettingsPanel.instance?.update({
    skills: parseSkillsResponse(resp),
    skillInstall: {
      repoUrl,
      ok,
      installed: strings(resp.installed),
      conflicts: strings(resp.conflicts),
      missing: strings(resp.missing),
      error: typeof resp.error === 'string' ? resp.error : '',
    },
  });
  if (!ok) {
    const message = typeof resp.error === 'string' ? resp.error : 'Unknown error.';
    vscode.window.showErrorMessage(`Kōdo: could not install these skills — ${message}`);
  }
}

/** "Install from a local file…" (Kōdo Settings → Skills) — a native
 * `showOpenDialog` file picker, filtered to `.md`, then straight to
 * `skills.install_local` (kodo/doc/WS_PROTOCOL.md §7.6j). Unlike "Install
 * from a repository…" this needs no custom modal: the picked file already
 * names the one skill to install (kodo/doc/SKILLS.md §2), so a filename
 * check plus a native confirm-on-conflict dialog is the whole UI. The
 * filename check happens here, client-side, before any round trip — the
 * server would reject it too, but there is no reason to pay a network hop
 * for a mistake this cheap to catch locally. */
async function installLocalSkillPicked(): Promise<void> {
  const picked = await vscode.window.showOpenDialog({
    title: 'Kōdo: Select a SKILL.md file',
    canSelectMany: false,
    filters: { 'Skill files': ['md'] },
  });
  const fsPath = picked?.[0]?.fsPath;
  if (!fsPath) {
    return;
  }
  const filename = fsPath.split(/[\\/]/).pop() ?? '';
  if (filename !== 'SKILL.md') {
    vscode.window.showErrorMessage('Kōdo: please select a SKILL.md file.');
    return;
  }
  await installLocalSkillOverWs(fsPath, false);
}

/** Send `skills.install_local` for *path*, and — on a conflict with an
 * already-installed skill — confirm with a native modal and resend with
 * `overwrite: true`. Recurses at most once: the second call always passes
 * `overwrite: true`, which the server accepts unconditionally (no further
 * conflict to report). Reuses `parseSkillsResponse`, since the ack carries
 * the same `root`/`skills` listing shape as every other skills ack. */
async function installLocalSkillOverWs(path: string, overwrite: boolean): Promise<void> {
  let resp: Record<string, unknown>;
  try {
    resp = await sendControlAwait('skills.install_local', { path, overwrite });
  } catch {
    vscode.window.showErrorMessage('Kōdo: could not reach the server to install this skill.');
    return;
  }
  if (resp.ok !== true) {
    const message = typeof resp.error === 'string' ? resp.error : 'Unknown error.';
    vscode.window.showErrorMessage(`Kōdo: could not install this skill — ${message}`);
    KodoSettingsPanel.instance?.update({ skills: parseSkillsResponse(resp) });
    return;
  }

  KodoSettingsPanel.instance?.update({ skills: parseSkillsResponse(resp) });

  const strings = (v: unknown): string[] => (Array.isArray(v) ? v.map((x) => String(x)) : []);
  const conflicts = strings(resp.conflicts);
  if (conflicts.length > 0) {
    const name = conflicts[0];
    const choice = await vscode.window.showWarningMessage(
      `A skill named "${name}" is already installed.`,
      { modal: true, detail: 'Overwrite it with the one at the file you selected?' },
      'Overwrite',
    );
    if (choice === 'Overwrite') {
      await installLocalSkillOverWs(path, true);
    }
    return;
  }

  const installed = strings(resp.installed);
  if (installed.length > 0) {
    vscode.window.showInformationMessage(`Kōdo: installed skill "${installed[0]}".`);
  }
}

/** Open one skill's folder in a **new** VS Code window (Kōdo Settings →
 * Skills, folder icon). A skill lives outside every workspace root, so the
 * useful thing to do with it is edit it on its own: `vscode.openFolder` with
 * `forceNewWindow` leaves whatever the user was working on untouched, unlike
 * the reuse-this-window behaviour that would discard their current workspace.
 * The path comes from `skills.list`, so it is the server's own resolved path
 * rather than one rebuilt here. */
async function openSkillFolder(skillPath: string): Promise<void> {
  if (!skillPath) {
    return;
  }
  await vscode.commands.executeCommand('vscode.openFolder', vscode.Uri.file(skillPath), {
    forceNewWindow: true,
  });
}

/** Open a shipped skill's `SKILL.md` read-only (Kōdo Settings → Skills, eye
 * icon). A shipped skill lives inside the installed Kōdo package, where an edit
 * would be lost on the next upgrade, so it is shown in a read-only editor
 * rather than opened as a folder to work in. */
async function viewSkillReadOnly(skillPath: string): Promise<void> {
  if (!skillPath) {
    return;
  }
  const uri = vscode.Uri.joinPath(vscode.Uri.file(skillPath), 'SKILL.md');
  const document = await vscode.workspace.openTextDocument(uri);
  await vscode.window.showTextDocument(document, { preview: true });
  await vscode.commands.executeCommand('workbench.action.files.setActiveEditorReadonlyInSession');
}

/** Delete a skill from the Kōdo Settings panel's "Skills" list (trash icon).
 * Confirms with the same native modal shape as `deleteSessionFromSettingsPanel`
 * above, then sends `skills.delete` (kodo/doc/WS_PROTOCOL.md §7.6j). Both the
 * success and failure acks carry the refreshed listing, so the table updates
 * from the response either way — a failure is most often a skill someone
 * already removed from disk, and the refreshed table is what shows that. */
async function deleteSkillFromSettingsPanel(name: string): Promise<void> {
  const choice = await vscode.window.showWarningMessage(
    `Delete the skill "${name}"?`,
    {
      modal: true,
      detail: 'This is a destructive action that cannot be undone. The skill\'s entire '
        + 'folder — its SKILL.md and every file alongside it — will be permanently '
        + 'deleted from disk.\n\n'
        + 'Agents will stop being offered this skill immediately.',
    },
    'Yes',
  );
  if (choice !== 'Yes') {
    return;
  }
  let resp: Record<string, unknown>;
  try {
    resp = await sendControlAwait('skills.delete', { name });
  } catch {
    vscode.window.showErrorMessage('Kōdo: could not reach the server to delete this skill.');
    return;
  }
  KodoSettingsPanel.instance?.update({ skills: parseSkillsResponse(resp) });
  if (resp.ok !== true) {
    const message = typeof resp.error === 'string' ? resp.error : 'Unknown error.';
    vscode.window.showErrorMessage(`Kōdo: failed to delete this skill — ${message}`);
  }
}

/** Open a session from the Kōdo Settings panel's "Sessions" list — the same
 * decision tree as `pickSession()`'s "existing session" branch (reveal if
 * already open in this window, `resumeSessionIntoWorkspace` otherwise, an
 * error toast if it's `taken` by another window), just triggered from the
 * new open-folder icon instead of the command-palette picker. Re-fetches
 * `session.list` rather than trusting the panel's cached row, since
 * `taken`/`workspace` can go stale while the panel sits open. */
async function openSessionFromSettingsPanel(sessionId: string): Promise<void> {
  if (findBySessionId(sessionId)) {
    openExistingSession(sessionId);
    return;
  }
  let resp: Record<string, unknown>;
  try {
    resp = await sendControlAwait('session.list', currentWorkspaceShapeForList());
  } catch {
    vscode.window.showErrorMessage('Kōdo: could not reach the server to open this session.');
    return;
  }
  const list = Array.isArray(resp.sessions) ? (resp.sessions as Record<string, unknown>[]) : [];
  const entry = list.find((s) => String(s.id ?? '') === sessionId);
  if (!entry) {
    vscode.window.showErrorMessage('Kōdo: this session no longer exists.');
    KodoSettingsPanel.instance?.update({ sessions: await fetchSessionsForPanel() });
    return;
  }
  if (Boolean(entry.taken)) {
    vscode.window.showInformationMessage('Cannot open this session: opened in another window.');
    return;
  }
  await resumeSessionIntoWorkspace(sessionId, parseRememberedWorkspace(entry.workspace));
}

async function onKodoSettingsMessage(msg: KodoSettingsMessage): Promise<void> {
  if (msg.type === 'delete_rules') {
    try {
      const resp = await sendControlAwait('security.rules.delete', { rules: msg.rules });
      KodoSettingsPanel.instance?.update({ rules: parseRuleEntries(resp.rules) });
    } catch {
      vscode.window.showErrorMessage('Kōdo: could not reach the server to delete the selected rule(s).');
    }
    return;
  }
  if (msg.type === 'set_stuck_detection') {
    try {
      const resp = await sendControlAwait('stuck_detection.set', {
        active: msg.active,
        scope: msg.scope,
        auto_unstuck_interactive: msg.auto_unstuck_interactive,
      });
      KodoSettingsPanel.instance?.update({ stuckDetection: parseStuckDetection(resp) });
    } catch {
      vscode.window.showErrorMessage('Kōdo: could not reach the server to update stuck-detection settings.');
    }
    return;
  }
  if (msg.type === 'set_notes_settings') {
    try {
      const resp = await sendControlAwait('notes_settings.set', { delivery: msg.delivery });
      KodoSettingsPanel.instance?.update({ notes: parseNotesSettings(resp) });
    } catch {
      vscode.window.showErrorMessage('Kōdo: could not reach the server to update the notes setting.');
    }
    return;
  }
  if (msg.type === 'set_command_screening') {
    KodoSettingsPanel.instance?.update({ commandScreening: await setCommandScreening(msg.enabled) });
    return;
  }
  if (msg.type === 'set_default_agent') {
    try {
      const resp = await sendControlAwait('default_agent.set', { name: msg.name });
      if (resp.ok === false) {
        const message = typeof resp.error === 'string' ? resp.error : 'Unknown error.';
        vscode.window.showErrorMessage(`Kōdo: could not set the default agent — ${message}`);
        return;
      }
      // The `.set.ack` already carries the full `.get` shape, so unlike the
      // housekeeper handler below there is nothing to re-fetch.
      KodoSettingsPanel.instance?.update({ defaultAgent: parseDefaultAgent(resp) });
    } catch {
      vscode.window.showErrorMessage('Kōdo: could not reach the server to set the default agent.');
    }
    return;
  }
  if (msg.type === 'set_housekeeper_llm') {
    try {
      const resp = await sendControlAwait('housekeeper_llm.set', { id: msg.id });
      if (resp.ok === false) {
        const message = typeof resp.error === 'string' ? resp.error : 'Unknown error.';
        vscode.window.showErrorMessage(`Kōdo: could not select this housekeeper LLM — ${message}`);
        return;
      }
      // `.set.ack` only carries `{ok, selected}` (the catalog itself never
      // changes at runtime) — re-fetching the full `.get` shape is simpler
      // than threading the unchanged `options` array through here.
      KodoSettingsPanel.instance?.update({ housekeeperLlm: await fetchHousekeeperLlm() });
    } catch {
      vscode.window.showErrorMessage('Kōdo: could not reach the server to update the housekeeper LLM.');
    }
    return;
  }
  if (msg.type === 'set_ui_settings') {
    // Local file, no server round trip — write, reflect in the panel, and
    // push to every open session tab immediately (mirrors
    // broadcastThinkingContext; unlike that one, this fires from a user
    // action rather than a state change elsewhere). The message carries only
    // the key(s) the user changed, merged onto the file's current contents:
    // writeUiSettings overwrites the whole file, and a full copy of this
    // panel's uiSettings could be stale (another window may have changed the
    // file since the panel opened) — writing it back would undo that change,
    // and for sessionsInTabs move sessions. Keys outside the panel's own
    // (the sidebar pins, …) are never taken from the message.
    const uiSettings = writeUiSettings(applyUiSettingsPatch(readUiSettings(), msg.patch));
    KodoSettingsPanel.instance?.update({ uiSettings });
    broadcastUiSettings(uiSettings);
    // "Where sessions open": hand a docked session off into a tab and hide
    // the docked view, or bring the view back — no reload needed.
    void applySessionPlacement();
    return;
  }
  if (msg.type === 'install_llamacpp') {
    installLlamaCpp();
    return;
  }
  if (msg.type === 'update_llamacpp') {
    updateLlamaCppToLatest();
    return;
  }
  if (msg.type === 'uninstall_llamacpp') {
    await uninstallLlamaCpp();
    return;
  }
  if (msg.type === 'install_llamacpp_version_prompt') {
    await promptInstallLlamaCppVersion();
    return;
  }
  if (msg.type === 'install_dwarfstar') {
    installDwarfStar();
    return;
  }
  if (msg.type === 'uninstall_dwarfstar') {
    await uninstallDwarfStar();
    return;
  }
  if (msg.type === 'delete_session') {
    await deleteSessionFromSettingsPanel(msg.sessionId);
    return;
  }
  if (msg.type === 'open_session') {
    await openSessionFromSettingsPanel(msg.sessionId);
    return;
  }
  if (msg.type === 'open_skill') {
    await openSkillFolder(msg.path);
    return;
  }
  if (msg.type === 'view_skill') {
    await viewSkillReadOnly(msg.path);
    return;
  }
  if (msg.type === 'delete_skill') {
    await deleteSkillFromSettingsPanel(msg.name);
    return;
  }
  if (msg.type === 'scan_skill_repo') {
    await scanSkillRepoForPanel(msg.repoUrl);
    return;
  }
  if (msg.type === 'install_skills') {
    await installSkillsFromPanel(msg.repoUrl, msg.install);
    return;
  }
  if (msg.type === 'install_local_skill_pick') {
    await installLocalSkillPicked();
    return;
  }
  if (msg.type === 'open_agent') {
    await openAgentFolder(msg.path);
    return;
  }
  if (msg.type === 'delete_agent') {
    await deleteAgentFromSettingsPanel(msg.name, msg.kind);
    return;
  }
  if (msg.type === 'scan_agent_source') {
    await scanAgentSourceForPanel(msg.source);
    return;
  }
  if (msg.type === 'install_agents') {
    await installAgentsFromPanel(msg.source, msg.replace);
    return;
  }
  if (msg.type === 'scan_agent_copy') {
    await scanAgentCopyForPanel(msg.name, msg.prefix);
    return;
  }
  if (msg.type === 'copy_agent') {
    await copyAgentFromPanel(msg.name, msg.prefix, msg.replace);
    return;
  }
  if (msg.type === 'validate_agent') {
    await validateAgentForPanel(msg.name);
    return;
  }
  if (msg.type === 'open_agent_file') {
    await openAgentFile(msg.path, msg.line);
    return;
  }
  if (msg.type === 'review_agent') {
    // A new session tab runs Agent Review on this agent (agent.run,
    // kodo/doc/WS_PROTOCOL.md §7.4h): it has Agent Critic review the files and
    // shows each concern as a callout. The user watches but cannot type; the
    // review changes nothing, so the panel needs no refresh when it ends.
    newSession({ kind: 'agent_run', run: { name: AGENT_REVIEW_AGENT, prompt: msg.name } });
    return;
  }
  if (msg.type === 'fetch_harbor_options') {
    void fetchHarborOptionsForPanel();
    return;
  }
  if (msg.type === 'run_benchmark') {
    // A new session tab runs it (harbor.run, kodo/doc/BENCHMARK_SESSIONS.md
    // §4): the server runs kodo-harbor and the tab shows the run's progress.
    newSession({
      kind: 'benchmark',
      run: {
        agent: msg.agent,
        model: msg.model,
        suite: msg.suite,
        attempts: msg.attempts,
        control: msg.control,
        thinkingLevel: msg.thinkingLevel || null,
      },
    });
    return;
  }
  if (msg.type === 'pick_agent_source') {
    await pickAgentSource();
    return;
  }
  if (msg.type === 'reload_agents') {
    await reloadAgentsFromPanel();
    return;
  }
  if (msg.type === 'fetch_session_rules') {
    try {
      const resp = await sendControlAwait('session.security_rules.list', { session_id: msg.sessionId });
      KodoSettingsPanel.instance?.update({
        sessionRules: { sessionId: msg.sessionId, rules: parseRuleEntries(resp.rules) },
      });
    } catch {
      vscode.window.showErrorMessage("Kōdo: could not reach the server to load this session's allow-rules.");
    }
    return;
  }
  if (msg.type === 'delete_session_rules') {
    try {
      const resp = await sendControlAwait('session.security_rules.delete', {
        session_id: msg.sessionId,
        rules: msg.rules,
      });
      KodoSettingsPanel.instance?.update({
        sessionRules: { sessionId: msg.sessionId, rules: parseRuleEntries(resp.rules) },
      });
    } catch {
      vscode.window.showErrorMessage('Kōdo: could not reach the server to delete the selected rule(s).');
    }
    return;
  }
  if (msg.type === 'add_hf_token') {
    try {
      await hfTokens.addToken(state.extensionContext!, msg.name, msg.secret);
      KodoSettingsPanel.instance?.update({ hfTokens: hfTokens.listTokens() });
    } catch {
      vscode.window.showErrorMessage('Kōdo: failed to save HuggingFace token.');
    }
    return;
  }
  if (msg.type === 'remove_hf_token') {
    try {
      await hfTokens.removeToken(state.extensionContext!, msg.uuid);
      KodoSettingsPanel.instance?.update({ hfTokens: hfTokens.listTokens() });
    } catch {
      vscode.window.showErrorMessage('Kōdo: failed to remove HuggingFace token.');
    }
    return;
  }
  if (msg.type === 'activate_hf_token') {
    hfTokens.setActiveToken(msg.uuid);
    KodoSettingsPanel.instance?.update({ hfTokens: hfTokens.listTokens() });
    return;
  }
  if (msg.type === 'set_cloud_model') {
    setCloudModel(msg.vendor, msg.effort, msg.model_id);
    return;
  }
  if (msg.type === 'set_meta_contributor_tier') {
    setMetaContributorTier(msg.enabled);
    return;
  }
  if (msg.type === 'set_openrouter_auto_mode') {
    setOpenRouterAutoMode(msg.enabled);
    return;
  }
  if (msg.type === 'refresh_openrouter_catalog') {
    try {
      await refreshOpenRouterCatalog();
    } catch {
      vscode.window.showErrorMessage('Kōdo: could not reach the server to refresh the OpenRouter model list.');
    }
    return;
  }
  if (msg.type === 'set_bedrock_region') {
    setBedrockRegion(msg.region);
    return;
  }
  if (msg.type === 'set_cloud_uniform_enabled') {
    setCloudUniformEnabled(msg.vendor, msg.enabled);
    return;
  }
  if (msg.type === 'set_cloud_uniform_model') {
    setCloudUniformModel(msg.vendor, msg.model_id);
    return;
  }
  if (msg.type === 'set_bedrock_profile') {
    setBedrockProfile(msg.profile);
    return;
  }
  if (msg.type === 'refresh_bedrock_profiles') {
    // Also looks for the AWS CLI again. A failed profile list leaves the
    // dropdown with what it has, and the Custom box still works.
    await recheckAwsSetup();
    return;
  }
  if (msg.type === 'install_aws_cli') {
    await installAwsCli();
    return;
  }
  if (msg.type === 'run_aws_configure') {
    runAwsConfigure(msg.mode === 'keys' ? 'keys' : 'sso');
    return;
  }
  if (msg.type === 'refresh_bedrock_catalog') {
    try {
      await refreshBedrockCatalog();
    } catch (err) {
      vscode.window.showErrorMessage(
        `Kōdo: could not refresh the AWS Bedrock model list — ${err instanceof Error ? err.message : String(err)}`,
      );
    }
    return;
  }
  if (msg.type === 'refresh_cloud_catalog') {
    // A failure the server reports usually comes back inside the vendor's
    // registry entry as `refresh_error`, which the vendor tab shows under the
    // button; only a failure without one needs a toast.
    try {
      const result = await refreshCloudCatalog(msg.vendor);
      if (result.outcome === 'no_key') {
        vscode.window.showErrorMessage('Kōdo: add an API access key first, then refresh the model list.');
      } else if (result.outcome === 'failed' && !result.registryAdopted) {
        vscode.window.showErrorMessage(`Kōdo: could not refresh the model list — ${result.error}`);
      }
    } catch {
      vscode.window.showErrorMessage('Kōdo: could not reach the server to refresh the model list.');
    }
    return;
  }
  if (msg.type === 'add_key') {
    if (state.extensionContext) {
      await cloudCredentials.addKey(state.extensionContext, msg.vendor, msg.name, msg.secret);
      pushCloudAiSettingsState();
      // A new key may see models the old one did not (kodo/doc/CLOUD_CATALOG.md §8 trigger 2).
      void refreshCloudCatalogSilently(msg.vendor);
    }
    return;
  }
  if (msg.type === 'forget_key') {
    const confirm = await vscode.window.showWarningMessage(
      'Forget this API key? This cannot be undone.',
      { modal: true },
      'Forget key',
    );
    if (confirm === 'Forget key' && state.extensionContext) {
      await cloudCredentials.forgetKey(state.extensionContext, msg.vendor, msg.uuid);
      pushCloudAiSettingsState();
    }
    return;
  }
  if (msg.type === 'make_active') {
    cloudCredentials.makeActive(msg.vendor, msg.uuid);
    pushCloudAiSettingsState();
    void refreshCloudCatalogSilently(msg.vendor);
    return;
  }
  // Everything else belongs to the "Local Inference" tab (former standalone
  // Local Inference Settings panel's message set) — handled separately below
  // to keep that cluster of branches together.
  await onLocalInferenceSettingsMessage(msg);
}

/** "Remove LLM" on a user-installed (`~/.kodo/local_llms/`) quant's card.
 * `local_llm.remove` deletes the catalog file and, if the quant has a download
 * (finished or partial), that too — kodo/doc/WS_PROTOCOL.md §7.6. Its
 * `local_llm.registry_state` reply re-renders the list, so nothing is sent
 * back to the webview from here. */
async function removeUserLlmFromSettingsPanel(name: string): Promise<void> {
  const entry = state.localRegistryState.find((e) => e.name === name);
  const label = entry?.description || name;
  const downloaded = entry?.installed
    ? ` Its downloaded model file${entry.size_hint ? ` (${entry.size_hint})` : ''} will be deleted from disk too.`
    : state.localDownloadsState.some((d) => d.name === name)
      ? ' Its unfinished download will be cancelled and deleted too.'
      : '';
  const choice = await vscode.window.showWarningMessage(
    `Remove "${label}" from your local LLMs?`,
    {
      modal: true,
      detail: `This deletes its catalog file from ~/.kodo/local_llms/.${downloaded} `
        + 'If that file replaced a built-in quant of the same name, the built-in quant returns, '
        + 'not installed.\n\nThis cannot be undone.',
    },
    'Remove',
  );
  if (choice === 'Remove') {
    sendControl(makeRequest('local_llm.remove', { name }));
  }
}

async function onLocalInferenceSettingsMessage(msg: KodoSettingsMessage): Promise<void> {
  if (msg.type === 'import_hf_with_agent') {
    // A new session tab runs the Model Importer on this repo (agent.run,
    // kodo/doc/WS_PROTOCOL.md §7.4h); the user watches it but cannot type. The
    // entries it writes reach this panel when that session's turn ends
    // (SessionDeps.refreshLocalRegistry → local_llm.registry_get).
    newSession({ kind: 'agent_run', run: { name: MODEL_IMPORTER_AGENT, prompt: msg.repo_id } });
  } else if (msg.type === 'hf_search') {
    void searchHfForPanel(msg.query);
  } else if (msg.type === 'add_file') {
    // A file the user just picked from disk exists by construction — mark it
    // installed immediately rather than waiting for the next extension
    // restart's startup-time check (see doc/LLM_REGISTRY.md §4).
    state.customFileInstalledCache.set(msg.name, true);
    sendControl(
      makeRequest('local_llm.add_file', {
        name: msg.name,
        description: msg.description,
        path: msg.path,
        llama_args: msg.llama_args,
        context_window: msg.context_window,
      }),
    );
  } else if (msg.type === 'add_server_url') {
    sendControl(
      makeRequest('local_llm.add_server_url', {
        name: msg.name,
        description: msg.description,
        url: msg.url,
      }),
    );
  } else if (msg.type === 'pick_gguf_file') {
    await pickGgufFile();
  } else if (msg.type === 'install') {
    sendControl(makeRequest('local_llm.install', { name: msg.name }));
  } else if (msg.type === 'resume') {
    sendControl(makeRequest('local_llm.resume', { name: msg.name }));
  } else if (msg.type === 'pause') {
    sendControl(makeRequest('local_llm.pause', { name: msg.name }));
  } else if (msg.type === 'cancel') {
    // A download-in-progress has no registry-removal step — cancelling it is
    // exactly "free the partial GGUF", same as uninstalling a finished one.
    sendControl(makeRequest('local_llm.uninstall', { name: msg.name }));
  } else if (msg.type === 'uninstall') {
    sendControl(makeRequest('local_llm.uninstall', { name: msg.name }));
  } else if (msg.type === 'update') {
    // The server's local_llm.update handler uninstalls then re-downloads
    // (doc/LOCAL_MODEL_MANAGER.md §12) and will push fresh local_llm.
    // registry_state events reflecting each stage on its own — dropping
    // msg.name here immediately is correct, not just optimistic: the update
    // this triggers is what actually brings the file back in sync.
    state.localUpdatableNamesState = state.localUpdatableNamesState.filter((n) => n !== msg.name);
    pushLocalInferenceState();
    sendControl(makeRequest('local_llm.update', { name: msg.name }));
  } else if (msg.type === 'remove') {
    sendControl(makeRequest('local_llm.remove', { name: msg.name }));
  } else if (msg.type === 'remove_user_llm') {
    await removeUserLlmFromSettingsPanel(msg.name);
  } else if (msg.type === 'reveal') {
    revealLocalLlmFiles(msg.name);
  } else if (msg.type === 'set_override') {
    await setLlamaServerOverride();
  } else if (msg.type === 'remove_override') {
    sendControl(makeRequest('llama_server_override.remove'));
  } else if (msg.type === 'add_profile') {
    sendControl(
      makeRequest('local_llm.add_profile', {
        name: msg.name,
        profile_name: msg.profile_name,
        description: msg.description,
        llama_args_text: msg.llama_args_text,
      }),
    );
  } else if (msg.type === 'update_profile') {
    sendControl(
      makeRequest('local_llm.update_profile', {
        name: msg.name,
        profile_id: msg.profile_id,
        profile_name: msg.profile_name,
        description: msg.description,
        llama_args_text: msg.llama_args_text,
      }),
    );
  } else if (msg.type === 'remove_profile') {
    sendControl(makeRequest('local_llm.remove_profile', { name: msg.name, profile_id: msg.profile_id }));
  } else if (msg.type === 'set_active_profile') {
    setActiveProfile(msg.name, msg.profile_id);
  } else if (msg.type === 'set_knobs') {
    setKnobs(msg.name, msg.knobs);
  }
}
