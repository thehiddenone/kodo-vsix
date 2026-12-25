/** Host-side wire shapes for the Kōdo Settings panel — the `KodoSettingsState`
 *  pushed to the webview and the `KodoSettingsMessage`s it sends back. The
 *  webview bundle (`src/settings-webview/`) keeps its own independent copies
 *  of these same shapes (see `session/types.ts`'s doc comment on why host and
 *  webview sides duplicate small wire types rather than share one module). */

import type { AwsConfigureMode } from '../aws-cli';
import type { ApiKeyEntry } from '../cloud-credentials';
import type { CommandScreeningSettings } from '../command-screening';
import type { HfTokenEntry } from '../hf-tokens';
import type {
  CloudRegistry,
  CloudUniformEntry,
  EffortLevel,
  KnobDefs,
  LlamaArgSpec,
  LocalDownloadState,
  LocalRegistryEntry,
  BedrockModelInfo,
  BedrockTokenStatus,
  AwsSetupStatus,
  OpenRouterModelInfo,
  SamplingParamSpec,
} from '../llm-registry-types';
import type { RememberedWorkspace } from '../workspace-resume-policy';

/** A granted "always allow" rule (doc/SECURITY_RULES_PLAN.md §2.7,
 * kodo/doc/WS_PROTOCOL.md §7.6c/§7.6e). `kind: "command"` is an (executable,
 * subcommand) pair; `kind: "path"` is a workspace-escape (executable,
 * resolved absolute path) pair. Same shape for both the global store
 * (`security.rules.*`) and a single session's store
 * (`session.security_rules.*`). */
export interface GlobalRuleEntry {
  kind: 'command' | 'path';
  executable: string;
  value: string;
}

/** One row of the Kōdo Settings panel's "Sessions" list — the same data
 * `pickSession()` already parses from `session.list` (kodo/doc/WS_PROTOCOL.md
 * § "New client→server: session.list"), reused here so opening the panel
 * needs no extra round-trip beyond the one `session.list` fetch. */
export interface SessionListEntry {
  id: string;
  name: string;
  /** The session's top-level agent, and what to call it — both resolved
   *  server-side, so nothing here maps a name to a label. */
  agent: string | null;
  agentLabel: string | null;
  taken: boolean;
  workspace: RememberedWorkspace | null;
}

/** The session-scoped allow-rules currently shown in the "Session Settings"
 * modal — `null` while no modal is open or its fetch hasn't resolved yet. */
export interface SessionRulesState {
  sessionId: string;
  rules: GlobalRuleEntry[];
}

/** One row of the Kōdo Settings panel's "Skills" table — one installed Agent
 * Skill under `~/.kodo/skills` (kodo/doc/SKILLS.md, WS_PROTOCOL.md §7.6j).
 * `name` is the skill's *directory* name, which is its identity: it is what
 * Open and Delete act on and what the server matches. A directory whose
 * `SKILL.md` failed to load is still listed, with an empty `description` and a
 * non-empty `error` — shown as an error row so a broken skill is visible and
 * deletable rather than silently missing. */
export interface SkillEntry {
  name: string;
  description: string;
  /** Absolute path of the skill's directory — what "Open" opens. */
  path: string;
  /** Empty for a healthy skill; the load failure otherwise. */
  error: string;
  /** A skill shipped with Kōdo (name prefix `kodo-`): viewed read-only, never
   * deleted (kodo/doc/AGENT_BUILDER.md §7). */
  builtin: boolean;
}

/** The "Skills" section's whole state. `root` is the server-reported skills
 * directory (`~/.kodo/skills`), shown in the section's intro so the user knows
 * where to drop a skill — never rebuilt client-side. */
export interface SkillsState {
  root: string;
  skills: SkillEntry[];
}

/** One Hugging Face GGUF repository matched by `local_llm.hf_search`
 * (kodo/doc/WS_PROTOCOL.md §7.6m) — a row in the "Add local LLM (GGUF) from
 * huggingface.com" dialog's search list. `publisher_tier` is the server's
 * ranking bucket (the original labs, established quantizers, everyone else);
 * `in_catalog` means an entry the local registry serves already uses the repo. */
export interface HfSearchHit {
  repo_id: string;
  author: string;
  publisher_tier: 'top' | 'known' | 'other';
  downloads: number;
  likes: number;
  gated: boolean;
  last_modified: string;
  base_model: string;
  license: string;
  in_catalog: boolean;
}

/** The outcome of one `local_llm.hf_search` request. `null` until the first
 * reply arrives; `query` is the text the search was sent for, so the dialog
 * can tell a reply to what it last asked for apart from one left over from an
 * earlier opening. `error` is non-empty when the Hub could not be searched. */
export interface HfSearchResult {
  query: string;
  results: HfSearchHit[];
  error: string;
}

/** One candidate found while scanning a repo for `skills.install_scan`
 * (kodo/doc/WS_PROTOCOL.md §7.6j) — name/description only, since the temp
 * clone it came from is already deleted by the time the reply arrives. */
export interface SkillScanEntry {
  name: string;
  description: string;
}

/** The outcome of one `skills.install_scan` request, threaded into the Kōdo
 * Settings panel's install-from-repository modal. `null` until the modal's
 * first scan reply arrives; `repoUrl` lets the modal tell a reply for the URL
 * it currently has open apart from a stale one left over from a prior scan. */
export interface SkillScanResult {
  repoUrl: string;
  ok: boolean;
  skills: SkillScanEntry[];
  error: string;
}

/** The outcome of one `skills.install` request — the install modal's final
 * "here's what happened" step. `null` until the first install reply arrives. */
export interface SkillInstallResult {
  repoUrl: string;
  ok: boolean;
  installed: string[];
  conflicts: string[];
  missing: string[];
  error: string;
}

/** One row of the Kōdo Settings panel's "Agents" table — one **user-installed**
 * agent or sub-agent under `~/.kodo/agents` (kodo/doc/USER_AGENTS.md,
 * WS_PROTOCOL.md §7.6l). Built-in agents are deliberately absent: they are not
 * the user's to delete, and the picker already publishes them through
 * `hello.ack`. An entry that failed to load is still listed, with a non-empty
 * `error`, so a broken bundle is visible and deletable. */
export interface AgentEntry {
  name: string;
  /** `'agent'` for a top-level agent, `'subagent'` for one it delegates to. */
  kind: string;
  /** The `version:` its prompt declares; empty when it declares none. */
  version: string;
  /** Picker label for a top-level agent; the display name otherwise. */
  label: string;
  description: string;
  /** Absolute path of the entry's directory — the bundle, or `subagents/<name>/`. */
  path: string;
  /** Empty for a healthy entry; the load failure otherwise. */
  error: string;
  /** How many lint warnings its prompt has (kodo/doc/AGENT_BUILDER.md §5.2);
   * `agents.validate` lists them. */
  warnings: number;
  /** A top-level agent the picker offers — what Benchmark and Basics test run. */
  selectable: boolean;
}

/** The "Agents" section's whole state. `root` is the server-reported agents
 * directory (`~/.kodo/agents`) — never rebuilt client-side. */
export interface AgentsState {
  root: string;
  agents: AgentEntry[];
  /** The built-ins "Copy a built-in agent…" offers. */
  builtins: BuiltinAgentEntry[];
  /** The selectable built-in top-level agents, for the "Built-in agents" list. */
  topBuiltins: TopBuiltinEntry[];
}

/** One selectable built-in top-level agent, for the Agents section's read-only
 * "Built-in agents" list, where Benchmark, Basics test and Copy start for a
 * built-in (kodo/doc/AGENT_BUILDER.md §8, D23). From every `agents.*` ack's
 * `top_builtins`. */
export interface TopBuiltinEntry {
  name: string;
  label: string;
  description: string;
}

/** One model the Benchmark modal offers: a `kodo-harbor list-models --json`
 * row from `harbor.options` (kodo/doc/AGENT_BUILDER.md §8). For a cloud model,
 * `credential` is true when either the server's environment or the key stored
 * in Kōdo's Cloud AI settings holds one (D37); `null` for a local model. */
export interface HarborModelOption {
  model: string;
  kind: string;
  description: string;
  credential: boolean | null;
  vendor: string;
  thinkingTiers: string[];
  defaultThinkingTier: string;
  /** Whether a terminus-2 control arm can run this model. */
  control: boolean;
}

export interface HarborSuiteOption {
  name: string;
  description: string;
}

/** The outcome of one `harbor.options` request: what the Benchmark and Basics
 * test modal can offer, plus whether the server has a llama-server loaded
 * (the GPU warning, D20). */
export interface HarborOptionsResult {
  ok: boolean;
  error: string;
  models: HarborModelOption[];
  suites: HarborSuiteOption[];
  basicsSuite: string;
  controls: string[];
  llamaRunning: boolean;
  llamaModel: string;
}

/** What the Benchmark modal asks for: the extension opens a benchmark session
 *  tab that sends it to the server as `harbor.run`. */
export interface BenchmarkRequest {
  agent: string;
  model: string;
  suite: string;
  attempts: number;
  /** `''` for the model's own default tier. */
  thinkingLevel: string;
  control: boolean;
}

/** One entry a source offers, from `agents.install_scan`
 * (kodo/doc/WS_PROTOCOL.md §7.6l). */
export interface AgentScanEntry {
  name: string;
  kind: string;
  version: string;
  installedVersion: string;
  error: string;
}

/** The outcome of one `agents.install_scan` request. `conflicts` is the
 * server-rendered existing-vs-incoming list, so every surface asks the
 * keep-or-replace question the same way. */
export interface AgentScanResult {
  source: string;
  ok: boolean;
  candidates: AgentScanEntry[];
  conflicts: string;
  error: string;
}

/** The outcome of one `agents.install` request. */
export interface AgentInstallResult {
  source: string;
  ok: boolean;
  installed: string[];
  kept: string[];
  skipped: string[];
  missing: string[];
  error: string;
}

/** One built-in agent the panel's "Copy a built-in agent…" modal offers, from
 * every `agents.*` ack's `builtins` (kodo/doc/AGENT_BUILDER.md §3). Only
 * built-ins `agents.copy` accepts are listed — never an engine-driven
 * sub-agent or a non-interactive top-level agent. */
export interface BuiltinAgentEntry {
  name: string;
  /** `'agent'` for a top-level agent, `'subagent'` for one it delegates to. */
  kind: string;
  label: string;
}

/** One member of a copy's closure, from `agents.copy_scan`. A non-empty
 * `installedVersion` is a member whose new name is already taken — the
 * keep-or-replace decision the modal puts to the user. */
export interface AgentCopyMember {
  /** The built-in being copied (`kodo_coder`). */
  source: string;
  /** The name of its copy (`acme_coder`). */
  name: string;
  kind: string;
  installedVersion: string;
}

/** The outcome of one `agents.copy_scan` request. `name` + `prefix` let the
 * modal tell a reply for the request it has open apart from a stale one;
 * `conflicts` is the server-rendered existing-vs-incoming list, worded exactly
 * as the install modal's. */
export interface AgentCopyScanResult {
  name: string;
  prefix: string;
  ok: boolean;
  members: AgentCopyMember[];
  conflicts: string;
  error: string;
}

/** The outcome of one `agents.copy` request — the copy modal's final step.
 * `failed` names every copied member the reloaded registry could not load,
 * as `"<name>: <why>"`. */
export interface AgentCopyResult {
  name: string;
  prefix: string;
  ok: boolean;
  copied: string[];
  kept: string[];
  failed: string[];
  error: string;
}

/** One lint warning on an agent's prompt (kodo/doc/AGENT_BUILDER.md §5.2).
 * `line` is the 1-based line in the report's `path`, or `null` for something
 * absent (a missing section). */
export interface AgentReportFinding {
  rule: string;
  severity: string;
  line: number | null;
  message: string;
}

/** One agent's validation report (`agents.validate`): whether it loads, and
 * the deterministic lint's warnings. */
export interface AgentReport {
  name: string;
  kind: string;
  load: 'ok' | 'error';
  /** Why the agent does not load; empty when it does. */
  error: string;
  /** The prompt file the findings' line numbers refer to; empty when unknown. */
  path: string;
  findings: AgentReportFinding[];
}

/** The outcome of one `agents.validate` request. `name` is what was asked
 * for, so the report modal ignores a reply meant for an earlier row. */
export interface AgentReportResult {
  name: string;
  ok: boolean;
  report: AgentReport | null;
  error: string;
}

/** The `stuck_detection` settings block (kodo/doc/SETTINGS.md §2.6,
 * kodo/doc/WS_PROTOCOL.md §7.6d) — backs the Kōdo Settings panel's
 * "General" section. */
export interface StuckDetectionSettings {
  active: 'off' | 'local_only' | 'local_and_cloud';
  scope: 'top_level' | 'top_level_and_subagents';
  auto_unstuck_interactive: boolean;
}

/** The `notes` settings block (kodo/doc/NOTES.md §6, §7): how agents get to
 * their notes. Backs the Kōdo Settings panel's "Notes" section. */
export interface NotesSettings {
  delivery: 'on_demand' | 'match_prompt' | 'list_all';
}

/** One entry in the "housekeeper LLM" catalog (kodo.titling.
 * HOUSEKEEPER_LLM_OPTIONS, kodo/doc/SETTINGS.md §2.7) — the small local model
 * that writes session titles/greetings. `id` is a `HousekeeperLlmOption.
 * model_id`, also the wire value persisted as `housekeeper_llm` in
 * settings.json. */
export interface HousekeeperLlmOption {
  id: string;
  name: string;
  description: string;
}

/** The `housekeeper_llm` settings block (kodo/doc/SETTINGS.md §2.7,
 * kodo/doc/WS_PROTOCOL.md §7.6f) — backs the Kōdo Settings panel's "General"
 * section's "Housekeeper LLM" subsection. `options` mirrors the server's
 * `HOUSEKEEPER_LLM_OPTIONS` catalog verbatim, in catalog order — the panel
 * renders one radio button per entry with no id hardcoded client-side, so a
 * new catalog entry server-side needs no kodo-vsix change to appear here. */
/** One selectable top-level agent, as `default_agent.get.ack` lists it.
 * `name` is the wire value persisted as `default_agent` in settings.json. */
export interface TopAgentOption {
  name: string;
  label: string;
  description: string;
}

/** The `default_agent` settings block backing the "General" section's
 * "Default agent" subsection.
 *
 * `selected` is the user's own preference, empty when they have expressed
 * none; `effective` is the agent a new session will actually start on, which
 * is the shipped default whenever `selected` is empty. Both are needed to
 * label the "use the default" choice with the agent it resolves to. */
export interface DefaultAgentSettings {
  selected: string;
  effective: string;
  agents: TopAgentOption[];
}

export interface HousekeeperLlmSettings {
  selected: string;
  options: HousekeeperLlmOption[];
}

/** llama.cpp install state backing the "Llama.cpp" section (kodo/doc/
 * WS_PROTOCOL.md §7.6, `llamacpp.version_info`). `installedVersion`/
 * `latestVersion` are `"bN"` strings or `null` ("not installed"/"unknown" —
 * the latter only when the GitHub Releases fetch failed). `busy` disables
 * every button while an install/update/uninstall is in flight. */
/** One DwarfStar build besides the main one (kodo/doc/DS4_BACKEND.md D33,
 * a `builds` row of `ds4.status`): kodo pins one commit per DwarfStar branch
 * a shipped model needs (Amazon Ergo runs only on `ergo`), builds them side
 * by side, and installs every one of them whenever it installs DwarfStar
 * (D43). `installedCommit` is `null` when it isn't built. */
export interface DwarfStarBuild {
  branch: string;
  pinnedCommit: string;
  installedCommit: string | null;
  upToDate: boolean;
}

/** DwarfStar (ds4) build state backing the "DwarfStar" section (kodo/doc/
 * WS_PROTOCOL.md §7.6p, `ds4.status`). DwarfStar has no releases: the server
 * builds pinned commits, so versions are full commit hashes.
 * `installedCommit`/`pinnedCommit`/`upToDate` are the main build's;
 * `installedCommit` is `null` when nothing is built; `pinnedCommit` is `null`
 * until the first status reply (or against a server without DwarfStar).
 * `extraBuilds` are the other pinned builds (the ergo one), every one of
 * them part of DwarfStar since D43, and `allUpToDate` says every pinned
 * build, the main one included, is at its pin: what Install/Update follows.
 * `problem` is "" or why this machine can't build it. `busy` disables the
 * buttons while an install or uninstall runs. */
export interface DwarfStarInfo {
  installedCommit: string | null;
  pinnedCommit: string | null;
  upToDate: boolean;
  extraBuilds: DwarfStarBuild[];
  allUpToDate: boolean;
  problem: string;
  checking: boolean;
  busy: boolean;
}

export interface LlamaCppInfo {
  installedVersion: string | null;
  latestVersion: string | null;
  /** True while the extension host is asking the server for the latest
   *  published build (a multi-second GitHub Releases scan, so it runs after
   *  the panel opens rather than blocking it). The section renders
   *  "checking…" in place of the latest build and disables its
   *  install/update button while this is set. */
  latestChecking: boolean;
  busy: boolean;
}

/** The "Show Timestamps" flags (kodo-vsix-only — never sent to or read by the
 *  kodo server) backing the "General" section's top subsection. Persisted to
 *  `~/.kodo/etc/ui-settings.json` (`extension/settings-io.ts`'s
 *  `readUiSettings`/`writeUiSettings`) — a dedicated file, deliberately
 *  separate from the server-mirrored `~/.kodo/etc/settings.json`
 *  (`readSettings`/`writeSettings`). `clockFormat` is one of six presets
 *  (`<dateOrder>_<12h|24h>`, e.g. `"ymd_24h"`) the webview's `webview/types.ts`
 *  `ClockFormatPreset` also defines — kept as a plain `string` here (not that
 *  union) since the host and webview sides define their own copies of small
 *  wire types independently (see `session/types.ts`'s duplicated
 *  `EditControl`/`CommandControl`), and the six option values/labels are
 *  hardcoded into the settings webview's own copy
 *  (`settings-webview/GeneralSection.tsx`'s `CLOCK_FORMAT_OPTIONS`) rather
 *  than shared. */
export interface UiSettings {
  showTimestamps: boolean;
  timezone: string;
  clockFormat: string;
  /** Whether Enter (alone) sends the prompt and Shift+Enter adds a newline
   *  (`true`, the default — preserves the input box's original behavior), or
   *  the reverse (`false`: Enter adds a newline, Shift+Enter sends). Backs
   *  the "General" section's "How to submit a prompt" radio choice. */
  enterSubmits: boolean;
  /** Auto-scroll mode for the chat webview's session feed: `off` never
   *  auto-scrolls; `auto` sticks to the bottom while the user is there and
   *  stops once they scroll up; `always` force-scrolls to the bottom on
   *  every new chunk of content regardless of scroll position. Backs the
   *  "General" section's "Auto-scroll" radio choice; consumed by
   *  webview/App.tsx's stream-scroll effect (webview/types.ts's
   *  `AutoScrollMode`, kept as a plain union here rather than shared — see
   *  this file's `clockFormat` doc comment on why). */
  autoScroll: 'off' | 'auto' | 'always';
  /** Names of pinned local LLM registry entries, in pin order (oldest pin
   *  first/topmost) — sidebar-only, never surfaced in this settings panel.
   *  See `sidebar-provider.ts`'s pin/unpin handling. */
  pinnedLocalModels: string[];
  /** Same as `pinnedLocalModels` but for cloud vendor keys. */
  pinnedCloudVendors: string[];
  /** Local registry entry names ("quants") for which the user picked "Start
   *  anyway, don't ask again" on the pre-launch memory/llama.cpp-version
   *  warning dialog (`confirmLocalLlamaLaunch`, `extension/local-llm-registry.ts`)
   *  — every future launch attempt for that exact quant skips the dialog
   *  entirely, no matter what warnings apply at the time. One-way: nothing
   *  in the product removes an entry from this list once added (no "re-enable
   *  warnings" UI exists), mirroring how this whole file has no in-app editor. */
  dismissedLocalLaunchWarnings: string[];
  /** Absolute path of the directory the "+" attach-file dialog last opened
   *  into — updated to the containing folder of the most recently attached
   *  file. Host-only (never surfaced in this settings panel); falls back to
   *  the workspace root, then the user's home directory, when empty or when
   *  the saved directory no longer exists. See `attachment-manager.ts`. */
  lastAttachDir: string;
  /** Whether the "Local Inference" tab's "Modern LLM quants" and
   *  "Historical LLM quants" lists show every registry entry (`true`) or hides ones the detected
   *  VRAM+RAM can't run (`false`, the default — `ramWarning`'s red/yellow
   *  cases in `settings-webview/localLlmUtils.ts`). Never hides an already
   *  *installed* entry, regardless of its value. Backs the "Local Inference"
   *  section's "Show all LLM quants including those that will not run on
   *  this system due to insufficient RAM/VRAM" checkbox. */
  showAllLocalLlmQuants: boolean;
  /** Whether every session opens in an editor tab and the docked
   *  `kodo.sessionView` in the Secondary Side Bar stays hidden and unused
   *  (`true`, the default — how sessions opened before 2026-10-31), or
   *  user-started sessions open in the dock where VS Code has one (`false`).
   *  Turning it on hands a docked session off into a tab. Read by
   *  `dockEnabledHere`/`applySessionPlacement` (`extension/window-sessions.ts`);
   *  backs the "General" section's "Where sessions open" checkbox. */
  sessionsInTabs: boolean;
}

/** The keys of `UiSettings` the Kōdo Settings panel edits, as the panel-only
 *  `set_ui_settings` message carries them: only the key(s) the user just
 *  changed, so the host merges them onto the file's current contents. A
 *  full copy of the panel's (possibly stale) `uiSettings` would write back
 *  every other key as the panel last saw it — undoing a change made since
 *  in another window, which for `sessionsInTabs` moves sessions. */
export type UiSettingsPatch = Partial<Pick<
  UiSettings,
  'showTimestamps' | 'timezone' | 'clockFormat' | 'enterSubmits' | 'autoScroll' | 'showAllLocalLlmQuants' | 'sessionsInTabs'
>>;

/** Payloads shared with the (former, now-merged-in) Local Inference Settings
 * panel — kodo/doc/LLM_REGISTRY.md §4. */
export interface AddFileLlmPayload {
  name: string;
  description: string;
  path: string;
  llama_args: Record<string, string>;
  context_window: number;
}

export interface AddServerUrlLlmPayload {
  name: string;
  description: string;
  url: string;
}

export interface AddProfilePayload {
  /** The local registry entry this profile is being added to. */
  name: string;
  profile_name: string;
  description: string;
  /** Raw multi-line "--flag value" text box content, parsed server-side.
   * Carries the argument picker's rows too — the picker and the raw box are
   * two views of the same text (see `ProfileModal.tsx`). */
  llama_args_text: string;
}

export interface UpdateProfilePayload {
  /** The local registry entry the edited profile belongs to. */
  name: string;
  /** The existing profile's id — kept fixed, never re-derived from profile_name. */
  profile_id: string;
  profile_name: string;
  description: string;
  /** Raw multi-line "--flag value" text box content, parsed server-side. */
  llama_args_text: string;
}

export interface KodoSettingsState {
  rules: GlobalRuleEntry[];
  stuckDetection: StuckDetectionSettings;
  notes: NotesSettings;
  housekeeperLlm: HousekeeperLlmSettings;
  defaultAgent: DefaultAgentSettings;
  commandScreening: CommandScreeningSettings;
  llamaCpp: LlamaCppInfo;
  dwarfStar: DwarfStarInfo;
  sessions: SessionListEntry[];
  sessionRules: SessionRulesState | null;
  /** Installed Agent Skills + the skills root (kodo/doc/SKILLS.md §5). */
  skills: SkillsState;
  /** The install-from-repository modal's latest scan/install replies (§2) —
   * `null` until each has fired at least once for the modal currently open. */
  skillScan: SkillScanResult | null;
  skillInstall: SkillInstallResult | null;
  hfSearch: HfSearchResult | null;
  agents: AgentsState;
  agentScan: AgentScanResult | null;
  agentInstall: AgentInstallResult | null;
  agentCopyScan: AgentCopyScanResult | null;
  agentCopy: AgentCopyResult | null;
  agentReport: AgentReportResult | null;
  /** The latest `harbor.options` reply, for the Benchmark / Basics test modal. */
  harborOptions: HarborOptionsResult | null;
  uiSettings: UiSettings;
  /** Configured HuggingFace tokens. */
  hfTokens: HfTokenEntry[];
  /** Per-vendor tab state (former standalone Cloud AI Settings panel) —
   * each catalog vendor's models (fetched or shipped snapshot) and tier defaults. */
  cloudRegistry: CloudRegistry;
  /** vendor -> effort -> model_id. */
  modelsByVendor: Record<string, Record<string, string>>;
  /** vendor -> its configured API keys. */
  keysByVendor: Record<string, ApiKeyEntry[]>;
  /** Meta's account-wide "contributor" pricing tier (kodo/doc/SETTINGS.md
   * §2.2a) -- `false` (off) by default; see the Meta tab's contributor
   * toggle in `settings-webview/CloudVendorSection.tsx`. */
  metaContributorTier: boolean;
  /** OpenRouter's own fetched/cached model catalog (kodo/doc/LLM_REGISTRY.md
   * §3a) -- a third, dynamic registry separate from `cloudRegistry` above
   * (OpenRouter has no compiled-in model tuple); `[]` before the server's
   * first background fetch completes. Drives the OpenRouter tab's searchable
   * model picker. */
  openRouterCatalog: OpenRouterModelInfo[];
  /** OpenRouter's Cloud AI Settings tab "Auto mode" toggle (kodo/doc/SETTINGS.md
   * §2.2b) -- `false` (Manual mode) by default; when `true`, every effort tier
   * resolves to "openrouter/auto" server-side and the per-tier pickers are
   * disabled client-side. */
  openRouterAutoMode: boolean;
  /** AWS Bedrock's own fetched/cached model catalog (kodo/doc/LLM_REGISTRY.md
   * §3b) -- a fourth registry shape, and the only region-scoped one. `[]`
   * both before the first fetch and whenever the server's cache holds a
   * different region's catalog; the extension treats both as "refresh it".
   * Drives the Bedrock tab's searchable model picker. */
  bedrockCatalog: BedrockModelInfo[];
  /** Which AWS region Bedrock is called in (kodo/doc/SETTINGS.md §2.2c).
   * A plain setting, not part of the stored credential -- a region is not a
   * secret, and the catalog above is scoped to it. */
  bedrockRegion: string;
  /** The AWS profile Bedrock's token is minted from; `''` for botocore's
   * default credential chain (kodo/doc/SETTINGS.md §2.2c). */
  bedrockProfile: string;
  /** The AWS profiles the server can see, for the dropdown. */
  bedrockProfiles: string[];
  /** The state of the stored token; never the token itself. */
  bedrockToken: BedrockTokenStatus;
  /** The AWS CLI and profile checks shown above the profile picker. */
  awsSetup: AwsSetupStatus;
  /** vendor -> its "use one model for all effort levels" shortcut state
   * (kodo/doc/SETTINGS.md's `models.cloud_uniform`). See CloudUniformEntry. */
  cloudUniform: Record<string, CloudUniformEntry>;
  /** "Local Inference" tab state (former Local Inference Settings panel). */
  localRegistry: LocalRegistryEntry[];
  llamaServerOverridePath: string | null;
  detectedVramGb: number | null;
  detectedRamGb: number | null;
  /** Live download progress, polled off disk — see local-model-downloads.ts. */
  downloads: LocalDownloadState[];
  /** Picks gpu_tip vs mac_tip and the "Show me local files" label. */
  isMac: boolean;
  /**
   * Names of installed models whose remote GGUF no longer matches what's on
   * disk (an ETag mismatch found by `local_llm.check_updates` /
   * `LocalModelManager.check_for_update` — kodo/doc/LOCAL_MODEL_MANAGER.md
   * §12). Drives the yellow "updates available" banner and each affected
   * card's "Update" button. Populated asynchronously — empty until the
   * fire-and-forget scan kicked off when the "Local Inference" tab opens
   * replies.
   */
  updatableNames: string[];
  /** The server's request-level sampling parameter table (`sampling_specs`,
   * kodo/doc/SAMPLING.md). Drives both the session sampling modal and the
   * profile editor's argument rows; `[]` before the first registry payload
   * lands, which simply hides that section. */
  samplingSpecs: SamplingParamSpec[];
  /** Every knob definition any entry offers, keyed by id (`knob_defs`,
   * kodo/doc/LLM_REGISTRY.md §4.6) — shipped once per payload rather than
   * repeated on all 82 entries. Drives the Configure modal. */
  knobDefs: KnobDefs;
  /** The curated llama-server flag table the user-defined profile editor's
   * "Add argument" picker renders from (`llama_arg_catalog`,
   * kodo/doc/LLM_REGISTRY.md §4.7). */
  llamaArgCatalog: LlamaArgSpec[];
}

export type KodoSettingsMessage =
  | { type: 'ready' }
  | { type: 'delete_rules'; rules: GlobalRuleEntry[] }
  | ({ type: 'set_stuck_detection' } & StuckDetectionSettings)
  | ({ type: 'set_notes_settings' } & NotesSettings)
  | { type: 'set_housekeeper_llm'; id: string }
  | { type: 'set_default_agent'; name: string }
  | { type: 'set_command_screening'; enabled: boolean }
  | { type: 'set_ui_settings'; patch: UiSettingsPatch }
  | { type: 'install_llamacpp' }
  | { type: 'uninstall_llamacpp' }
  | { type: 'update_llamacpp' }
  | { type: 'install_llamacpp_version_prompt' }
  | { type: 'install_dwarfstar' }
  | { type: 'uninstall_dwarfstar' }
  | { type: 'delete_session'; sessionId: string }
  | { type: 'open_session'; sessionId: string }
  | { type: 'fetch_session_rules'; sessionId: string }
  | { type: 'delete_session_rules'; sessionId: string; rules: GlobalRuleEntry[] }
  | { type: 'open_skill'; path: string }
  | { type: 'view_skill'; path: string }
  | { type: 'delete_skill'; name: string }
  | { type: 'scan_skill_repo'; repoUrl: string }
  | { type: 'install_skills'; repoUrl: string; install: { name: string; overwrite: boolean }[] }
  | { type: 'install_local_skill_pick' }
  | { type: 'open_agent'; path: string }
  | { type: 'delete_agent'; name: string; kind: string }
  | { type: 'scan_agent_source'; source: string }
  | { type: 'install_agents'; source: string; replace: boolean }
  | { type: 'pick_agent_source' }
  | { type: 'reload_agents' }
  | { type: 'scan_agent_copy'; name: string; prefix: string }
  | { type: 'copy_agent'; name: string; prefix: string; replace: boolean }
  | { type: 'validate_agent'; name: string }
  | { type: 'open_agent_file'; path: string; line: number | null }
  | { type: 'review_agent'; name: string }
  | { type: 'fetch_harbor_options' }
  | ({ type: 'run_benchmark' } & BenchmarkRequest)
  | { type: 'add_hf_token'; name: string; secret: string }
  | { type: 'remove_hf_token'; uuid: string }
  | { type: 'activate_hf_token'; uuid: string }
  | { type: 'set_cloud_model'; vendor: string; effort: EffortLevel; model_id: string }
  | { type: 'set_meta_contributor_tier'; enabled: boolean }
  | { type: 'set_openrouter_auto_mode'; enabled: boolean }
  | { type: 'refresh_openrouter_catalog' }
  | { type: 'set_bedrock_region'; region: string }
  | { type: 'set_bedrock_profile'; profile: string }
  /** Re-lists the AWS profiles and looks for the AWS CLI again. */
  | { type: 'refresh_bedrock_profiles' }
  | { type: 'install_aws_cli' }
  | { type: 'run_aws_configure'; mode: AwsConfigureMode }
  | { type: 'refresh_bedrock_catalog' }
  | { type: 'refresh_cloud_catalog'; vendor: string }
  | { type: 'set_cloud_uniform_enabled'; vendor: string; enabled: boolean }
  | { type: 'set_cloud_uniform_model'; vendor: string; model_id: string }
  | { type: 'add_key'; vendor: string; name: string; secret: string }
  | { type: 'forget_key'; vendor: string; uuid: string }
  | { type: 'make_active'; vendor: string; uuid: string }
  | { type: 'import_hf_with_agent'; repo_id: string }
  | { type: 'hf_search'; query: string }
  | ({ type: 'add_file' } & AddFileLlmPayload)
  | ({ type: 'add_server_url' } & AddServerUrlLlmPayload)
  | { type: 'pick_gguf_file' }
  | { type: 'install'; name: string }
  | { type: 'pause'; name: string }
  | { type: 'resume'; name: string }
  | { type: 'cancel'; name: string }
  | { type: 'uninstall'; name: string }
  | { type: 'update'; name: string }
  | { type: 'remove'; name: string }
  | { type: 'remove_user_llm'; name: string }
  | { type: 'reveal'; name: string }
  | { type: 'set_override' }
  | { type: 'remove_override' }
  | ({ type: 'add_profile' } & AddProfilePayload)
  | ({ type: 'update_profile' } & UpdateProfilePayload)
  | { type: 'remove_profile'; name: string; profile_id: string }
  | { type: 'set_active_profile'; name: string; profile_id: string }
  | { type: 'set_knobs'; name: string; knobs: Record<string, string> }
  | { type: 'close' };
