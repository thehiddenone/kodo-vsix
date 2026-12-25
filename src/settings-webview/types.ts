/**
 * Webview-local copies of the Kōdo Settings panel's wire shapes — kept
 * independent from `src/settings-panel/types.ts` (the host side), mirroring
 * the same host/webview type-duplication convention `src/webview/types.ts`
 * already uses relative to `src/session/types.ts`.
 */

import type { CommandScreeningSettings } from '../command-screening';

export type EffortLevel = 'low' | 'medium' | 'high' | 'max';

/** A sparse set of request-level sampling parameters (kodo/doc/SAMPLING.md).
 * Mirrors the shared `SamplingValues` in ../llm-registry-types, per this
 * file's webview-local-copy convention. */
export type SamplingValues = Record<string, number | string[]>;

/** Webview-local mirror of the shared `SamplingParamSpec` (see
 * ../llm-registry-types for the field docs). */
export interface SamplingParamSpec {
  name: string;
  kind: 'float' | 'int' | 'str_list';
  label: string;
  advanced: boolean;
  minimum: number | null;
  maximum: number | null;
  sensible_minimum: number | null;
  sensible_maximum: number | null;
  step: number | null;
  neutral: string;
  cli_flags: string[];
  help: string;
  valid_values: string[] | null;
}

export interface GlobalRuleEntry {
  kind: 'command' | 'path';
  executable: string;
  value: string;
}

export interface RememberedWorkspace {
  physicalRoot: string;
  folders: Record<string, string>;
  codeWorkspaceFile: string | null;
  locked: boolean;
  compatible: boolean;
}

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

export interface SessionRulesState {
  sessionId: string;
  rules: GlobalRuleEntry[];
}

/** One row of the Kōdo Settings panel's "Agents" table — one **user-installed**
 * agent or sub-agent under `~/.kodo/agents` (kodo/doc/USER_AGENTS.md,
 * WS_PROTOCOL.md §7.6l). Built-in agents are deliberately absent: they are not
 * the user's to delete, and the picker already publishes them through
 * `hello.ack`.
 *
 * `name` is the entry's identity — the directory name of a top-level agent's
 * bundle or of a sub-agent under `subagents/` — and is what Delete acts on. An entry
 * that failed to load is still listed, with a non-empty `error`, so a broken
 * bundle is visible and deletable rather than silently missing. */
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
 * directory (`~/.kodo/agents`), shown in the intro so the user knows where a
 * bundle goes — never rebuilt client-side. */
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
 * (kodo/doc/WS_PROTOCOL.md §7.6l). A non-empty `installedVersion` is the
 * existing-vs-incoming decision the modal puts to the user; a non-empty `error`
 * is an entry that cannot be installed at all, listed with its reason rather
 * than dropped. */
export interface AgentScanEntry {
  name: string;
  kind: string;
  version: string;
  installedVersion: string;
  error: string;
}

/** The outcome of one `agents.install_scan` request. `null` until the modal's
 * first scan reply arrives; `source` lets the modal tell a reply for the source
 * it currently has open apart from a stale one left over from a prior scan.
 * `conflicts` is the server-rendered existing-vs-incoming list — rendered there
 * so every surface asks the keep-or-replace question the same way. */
export interface AgentScanResult {
  source: string;
  ok: boolean;
  candidates: AgentScanEntry[];
  conflicts: string;
  error: string;
}

/** The outcome of one `agents.install` request — the modal's final
 * "here's what happened" step. `null` until the first install reply arrives. */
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

export interface StuckDetectionSettings {
  active: 'off' | 'local_only' | 'local_and_cloud';
  scope: 'top_level' | 'top_level_and_subagents';
  auto_unstuck_interactive: boolean;
}

/** How agents get to their notes (kodo/doc/NOTES.md §6, §7). */
export interface NotesSettings {
  delivery: 'on_demand' | 'match_prompt' | 'list_all';
}

/** One entry in the "housekeeper LLM" catalog (kodo.titling.
 * HOUSEKEEPER_LLM_OPTIONS) — the small local model that writes session
 * titles/greetings. `id` is also the wire value persisted as
 * `housekeeper_llm` in settings.json. */
export interface HousekeeperLlmOption {
  id: string;
  name: string;
  description: string;
}

/** The `housekeeper_llm` settings block backing the "General" section's
 * "Housekeeper LLM" subsection. `options` mirrors the server's catalog
 * verbatim, in catalog order — one radio button per entry, no id hardcoded
 * client-side. */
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

export interface UiSettings {
  showTimestamps: boolean;
  timezone: string;
  clockFormat: string;
  /** Whether Enter (alone) sends the prompt and Shift+Enter adds a newline
   *  (`true`, the default), or the reverse (`false`). Backs the "General"
   *  section's "How to submit a prompt" radio choice. */
  enterSubmits: boolean;
  /** Auto-scroll mode for the chat webview's session feed: `off` never
   *  auto-scrolls; `auto` sticks to the bottom while the user is there and
   *  stops once they scroll up; `always` force-scrolls to the bottom on
   *  every new chunk of content regardless of scroll position. Backs
   *  `GeneralSection.tsx`'s "Auto-scroll" radio choice. */
  autoScroll: 'off' | 'auto' | 'always';
  /** Whether the "Local Inference" tab's "Modern LLM quants" and
   *  "Historical LLM quants" lists show every entry (`true`) or hides ones the detected VRAM+RAM can't
   *  run (`false`, the default). Never hides an already-installed entry.
   *  Backs `LocalLlmsSection.tsx`'s checkbox. */
  showAllLocalLlmQuants: boolean;
  /** Whether sessions open in editor tabs instead of the docked view in
   *  VS Code's Secondary Side Bar (`true`, the default). Backs
   *  `GeneralSection.tsx`'s "Where sessions open" checkbox. */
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

export interface HfTokenEntry {
  uuid: string;
  name: string;
  active: boolean;
}

export interface ApiKeyEntry {
  uuid: string;
  name: string;
  active: boolean;
}

/** Webview-local mirror of ../llm-registry-types' `CloudModelPricing`:
 * base-tier USD per 1M tokens. */
export interface CloudModelPricing {
  input: number;
  output: number;
  cache_write: number;
  cache_read: number;
}

export interface CloudModelInfo {
  model_id: string;
  name: string;
  recommendation?: string;
  context_window?: number;
  /** `0` or absent = unknown. */
  max_output_tokens?: number;
  /** `null` = price unknown; absent from an older server. */
  pricing?: CloudModelPricing | null;
  thinking_tiers?: string[];
  thinking_default?: string;
}

export interface CloudVendorRegistryInfo {
  display_name: string;
  models: CloudModelInfo[];
  /** Last fetch from the vendor's API, epoch seconds; `null` = Kōdo's
   * shipped snapshot; absent from a server without fetched catalogs. */
  fetched_at?: number | null;
  /** Why the last refresh failed, or `null`. */
  refresh_error?: string | null;
  /** Each effort tier's default model (kodo/doc/CLOUD_CATALOG.md D2). */
  tier_defaults?: Partial<Record<EffortLevel, string>>;
  /** Deprecated catalog models: hidden from `models`, yet a stored pick of
   *  one still runs as-is (kodo/doc/CLOUD_CATALOG.md §10). Absent from an
   *  older server. */
  deprecated_model_ids?: string[];
}

export type CloudRegistry = Record<string, CloudVendorRegistryInfo>;

/** One vendor's "use one model for all effort levels" shortcut state
 * (kodo/doc/SETTINGS.md's `models.cloud_uniform`) -- an alternative to
 * `modelsByVendor`'s per-effort-tier map, not a replacement for it: when
 * `enabled`, the server resolves every effort tier to `modelId` regardless of
 * the per-tier map, which is left untouched underneath. `modelId` is `null`
 * until the user first picks one. */
export interface CloudUniformEntry {
  enabled: boolean;
  modelId: string | null;
}

/** One model from OpenRouter's own fetched/cached catalog (kodo/doc/
 * LLM_REGISTRY.md §3a) -- a third, dynamic registry separate from
 * CloudRegistry above (OpenRouter has no compiled-in model tuple). Powers
 * the OpenRouter tab's searchable model picker. */
export interface OpenRouterModelInfo {
  id: string;
  name: string;
  context_length: number;
  price_prompt: number;
  price_completion: number;
  price_cache_read: number;
  price_cache_write: number;
  supports_reasoning: boolean;
  /** `0` = unknown. This and the fields below are absent from an older
   *  server; see `OpenRouterModelInfo` in ../llm-registry-types.ts. */
  max_completion_tokens?: number;
  /** Lowest first; `null` = every effort; `[]` = no effort choice. */
  reasoning_efforts?: string[] | null;
  /** `''` = none listed. */
  reasoning_default?: string;
  reasoning_mandatory?: boolean;
  /** `''` unless the id is an alias. */
  alias_target?: string;
}

/** Mirrors `BedrockTokenStatus` in `llm-registry-types.ts`: the state of the
 *  stored token, never the token itself. */
export interface BedrockTokenStatus {
  hasToken: boolean;
  /** Epoch seconds; `0` without a token. */
  expiresAt: number;
  /** Why the last attempt to mint one failed; `''` when it did not. */
  error: string;
}

/** Mirrors `AwsSetupStatus` in `llm-registry-types.ts`: the AWS CLI and
 *  profile checks on the server's machine. */
export interface AwsSetupStatus {
  cliChecked: boolean;
  /** `''` when the CLI is not installed. */
  cliPath: string;
  /** The profile list has been fetched, so an empty one means none exist. */
  profilesListed: boolean;
  /** Named under Remote-SSH and the like; `''` for a local window. */
  remoteHost: string;
}

/** One invocable AWS Bedrock target from the server's fetched/cached catalog
 * (kodo/doc/LLM_REGISTRY.md §3b) -- a fourth registry shape, and the only
 * region-scoped one, completed server-side from Kōdo's Bedrock table (AWS's
 * model cards and Price List). Powers the Bedrock tab's searchable model
 * picker. */
export interface BedrockModelInfo {
  id: string;
  name: string;
  provider: string;
  context_length: number;
  /** `true` for a cross-region inference profile (`global.`/`us.`/`eu.` ids).
   *  Many models are on-demand-invocable only this way, so these sort first. */
  inference_profile: boolean;
  supports_streaming: boolean;
  /** The foundation model behind a profile id (itself for a bare id). Like
   *  every field below, from Kōdo's Bedrock table server-side
   *  (kodo/doc/LLM_REGISTRY.md §3b); absent from an older server. */
  base_model_id?: string;
  /** Output ceiling from the model's AWS card; `0` when unknown. */
  max_output_tokens?: number;
  /** This id's base-tier price in the region, USD per 1M tokens (global
   *  rates for a `global.` profile, regional otherwise); `null` = unknown. */
  pricing?: CloudModelPricing | null;
  /** The `bedrock_effort` tiers Kōdo sends this model; `[]` = none. */
  thinking_tiers?: string[];
  /** The model's own default tier; `''` when AWS states none. */
  thinking_default?: string;
  /** `'supported'` or `'unknown'` (its card says nothing); models documented
   *  without tool use are not listed at all. */
  tool_use?: string;
  /** Whether Kōdo places prompt-cache checkpoints for it. */
  prompt_caching?: boolean;
}

/** Webview-local mirrors of the knob/profile shapes in ../llm-registry-types
 *  (see that file for the full field docs), per this file's
 *  webview-local-copy convention. */
export type KnobKind = 'checkbox' | 'dropdown' | 'number';

export interface KnobOptionInfo {
  id: string;
  name: string;
  description?: string;
  llama_args?: Record<string, string>;
  env?: Record<string, string>;
}

export interface KnobDef {
  id: string;
  name: string;
  description?: string;
  kind: KnobKind;
  advanced?: boolean;
  default?: string;
  options?: KnobOptionInfo[];
  flag?: string;
  minimum?: number | null;
  maximum?: number | null;
  step?: number | null;
  unset_label?: string;
}

export type KnobDefs = Record<string, KnobDef>;

/** A user-defined llama-server launch config. There is no predefined variant
 *  — what used to be a predefined flavor is a knob on the Default profile. */
export interface LocalProfile {
  id: string;
  name: string;
  description?: string;
  llama_args?: Record<string, string>;
}

/** One flag offered in the profile editor's "Add argument" picker. */
export interface LlamaArgSpec {
  flag: string;
  label: string;
  kind: 'str' | 'int' | 'float' | 'bool' | 'enum' | 'str_list';
  category: string;
  help: string;
  advanced?: boolean;
  minimum?: number | null;
  maximum?: number | null;
  step?: number | null;
  choices?: string[];
  placeholder?: string;
  default?: string;
  sensible_minimum?: number | null;
  sensible_maximum?: number | null;
  /** The value that turns the mirrored sampler off (`"0.0"` for `--min-p`),
   *  exempt from the recommended-band ⚠. `''`/absent for non-sampling flags
   *  and from an older kodo server that does not ship it. */
  neutral?: string;
  valid_values?: string[] | null;
}

export interface LocalRegistryEntry {
  name: string;
  kind: 'hardcoded_hf' | 'custom_hf' | 'custom_file' | 'custom_server_url';
  /** Defined by a file in `~/.kodo/local_llms/` ("user-installed"); a
   *  `hardcoded_hf` entry without it is "built-in". */
  user_catalog?: boolean;
  /** Its family is superseded or released before the server's cutoff, so it
   *  is listed under "Historical LLM quants". Missing (older servers) means
   *  modern. */
  historical?: boolean;
  description?: string;
  base_llm?: string;
  quant_type?: string;
  quant_author?: string;
  repo_id?: string;
  path?: string;
  url?: string;
  size_hint?: string;
  mac_tip?: string;
  gpu_tip?: string;
  min_memory?: number;
  memory?: number;
  llm_author?: string;
  license_name?: string;
  license_url?: string;
  llamacpp_version?: number;
  /** The engine that runs it: "llamacpp", or "ds4" (DwarfStar, kodo/doc/
   *  DS4_BACKEND.md). Missing (older servers) means llama.cpp. */
  engine?: string;
  installed: boolean;
  installed_path?: string;
  context_window?: number;
  /** Knob ids this entry's Default profile offers — look each up in
   *  `KodoSettingsState.knobDefs`. */
  knobs: string[];
  /** Resolved (never sparse) current selection for every knob in `knobs`. */
  knob_selections: Record<string, string>;
  /** What `knob_selections` resolves to right now: base args + knob args. */
  default_profile_args: Record<string, string>;
  profiles: LocalProfile[];
  /** Active profile id, or `''`/absent for the Default profile. */
  active_profile?: string;
}

export interface LocalDownloadState {
  name: string;
  repo_id: string;
  bytes_downloaded: number;
  bytes_total: number | null;
  bytes_per_second: number | null;
  status: 'downloading' | 'paused' | 'failed';
  error?: string;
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
  skills: SkillsState;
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
  hfTokens: HfTokenEntry[];
  cloudRegistry: CloudRegistry;
  modelsByVendor: Record<string, Record<string, string>>;
  keysByVendor: Record<string, ApiKeyEntry[]>;
  /** Meta's account-wide "contributor" pricing tier -- `false` (off) by
   * default; see the Meta tab's contributor toggle in
   * `CloudVendorSection.tsx`. */
  metaContributorTier: boolean;
  /** OpenRouter's own fetched/cached model catalog -- `[]` before the
   * server's first background fetch completes. See OpenRouterModelInfo. */
  openRouterCatalog: OpenRouterModelInfo[];
  /** OpenRouter's Cloud AI Settings tab "Auto mode" toggle -- `false`
   * (Manual mode) by default. */
  openRouterAutoMode: boolean;
  /** AWS Bedrock's own fetched/cached model catalog -- `[]` before the first
   * fetch, or whenever the server's cache holds a different region's
   * catalog. See BedrockModelInfo. */
  bedrockCatalog: BedrockModelInfo[];
  /** Which AWS region Bedrock is called in; the catalog above is scoped to
   * it. */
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
  /** vendor -> its "use one model for all effort levels" shortcut state. See
   * CloudUniformEntry. */
  cloudUniform: Record<string, CloudUniformEntry>;
  localRegistry: LocalRegistryEntry[];
  llamaServerOverridePath: string | null;
  detectedVramGb: number | null;
  detectedRamGb: number | null;
  downloads: LocalDownloadState[];
  isMac: boolean;
  updatableNames: string[];
  /** The server's request-level sampling parameter table (`sampling_specs`,
   * kodo/doc/SAMPLING.md). Supplies the recommended bands the profile
   * editor's argument rows warn against; `[]` before the first registry
   * payload lands. */
  samplingSpecs: SamplingParamSpec[];
  /** Every knob definition any entry offers, keyed by id — shipped once per
   * payload rather than repeated on every entry. Drives ConfigureModal. */
  knobDefs: KnobDefs;
  /** The curated llama-server flag table ProfileModal's "Add argument" picker
   * renders from. `[]` before the first registry payload lands, which falls
   * back to the raw text box alone. */
  llamaArgCatalog: LlamaArgSpec[];
}

export const EFFORT_LEVELS: EffortLevel[] = ['low', 'medium', 'high', 'max'];

export const EFFORT_LABELS: Record<EffortLevel, string> = {
  low: 'Low effort',
  medium: 'Medium effort',
  high: 'High effort',
  max: 'Max effort',
};

export const EFFORT_EXAMPLES: Record<EffortLevel, string> = {
  low: 'Example workload: renaming a variable across a few files, formatting cleanup, drafting a commit message.',
  medium: 'Example workload: implementing a small feature end-to-end, fixing a bug that touches a couple of files.',
  high: 'Example workload: refactoring a subsystem, debugging a subtle concurrency issue, reviewing a large diff.',
  max: 'Example workload: architecting a cross-cutting feature, untangling a gnarly production incident, deep multi-file refactors under tight constraints.',
};

export interface CloudVendorMeta {
  label: string;
  icon: string;
  coming_soon_text: string;
}

// Every cloud vendor gets its own top-level nav entry. A vendor without a
// cloudRegistry entry falls back to the "coming soon" panel: the seven catalog
// vendors only until hello.ack delivers their registry (so their text is
// empty), OpenRouter and Bedrock never (they have panels of their own).
export const CLOUD_VENDORS: Record<string, CloudVendorMeta> = {
  anthropic: { label: 'Anthropic', icon: '⚛️', coming_soon_text: '' },
  openai: { label: 'OpenAI', icon: '🧠', coming_soon_text: '' },
  google: { label: 'Google', icon: '✨', coming_soon_text: '' },
  meta: { label: 'Meta', icon: '🦙', coming_soon_text: '' },
  alibaba: { label: 'Alibaba', icon: '🧞', coming_soon_text: '' },
  deepseek: { label: 'DeepSeek', icon: '🐋', coming_soon_text: '' },
  kimi: { label: 'Kimi', icon: '🌙', coming_soon_text: '' },
  openrouter: { label: 'OpenRouter', icon: '🔀', coming_soon_text: "OpenRouter will let you tap into many vendors through a single key. We're building the plumbing — this page will host that configuration." },
  bedrock: { label: 'AWS Bedrock', icon: '🟧', coming_soon_text: "AWS Bedrock will let you run models on your own AWS account. We're building the plumbing — this page will host that configuration." },
};

export const CLOUD_VENDOR_KEYS = Object.keys(CLOUD_VENDORS);

/** AWS regions offered in the Bedrock tab's region picker. Mirrors
 *  `BEDROCK_REGIONS` in kodo/src/kodo/llms/_bedrock_catalog.py. Not
 *  exhaustive and not authoritative -- AWS adds Bedrock regions on its own
 *  schedule; the list exists so the common case is one click, and Bedrock
 *  itself is the authority on whether a region works. */
export const BEDROCK_REGIONS: string[] = [
  'us-east-1',
  'us-east-2',
  'us-west-2',
  'ca-central-1',
  'eu-central-1',
  'eu-west-1',
  'eu-west-2',
  'eu-west-3',
  'eu-north-1',
  'ap-northeast-1',
  'ap-northeast-2',
  'ap-northeast-3',
  'ap-south-1',
  'ap-southeast-1',
  'ap-southeast-2',
  'sa-east-1',
];

export interface NavEntry {
  key: string;
  label: string;
}

export const NAV: NavEntry[] = [
  { key: 'general', label: 'General' },
  { key: 'sessions', label: 'Sessions' },
  { key: 'skills', label: 'Skills' },
  { key: 'notes', label: 'Notes' },
  { key: 'agents', label: 'Agents' },
  { key: 'global-rules', label: 'Global Allow-Rules' },
  { key: 'local-inference', label: 'Local Inference' },
  ...CLOUD_VENDOR_KEYS.map((key) => ({ key, label: `${CLOUD_VENDORS[key].icon} ${CLOUD_VENDORS[key].label}` })),
];

/** A rule's identity for a checked-set (Set<string>), mirroring the original
 *  `ruleKey` helper exactly. */
export function ruleKey(rule: GlobalRuleEntry): string {
  return `${rule.kind}|${rule.executable}|${rule.value}`;
}

/** Every message this webview can post to the host — mirrors
 *  `src/settings-panel/types.ts`'s `KodoSettingsMessage` (host-side copy). */
export type OutboundMessage =
  | { type: 'ready' }
  | { type: 'close' }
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
  | { type: 'refresh_bedrock_profiles' }
  | { type: 'install_aws_cli' }
  | { type: 'run_aws_configure'; mode: 'sso' | 'keys' }
  | { type: 'refresh_bedrock_catalog' }
  | { type: 'refresh_cloud_catalog'; vendor: string }
  | { type: 'set_cloud_uniform_enabled'; vendor: string; enabled: boolean }
  | { type: 'set_cloud_uniform_model'; vendor: string; model_id: string }
  | { type: 'add_key'; vendor: string; name: string; secret: string }
  | { type: 'forget_key'; vendor: string; uuid: string }
  | { type: 'make_active'; vendor: string; uuid: string }
  | { type: 'import_hf_with_agent'; repo_id: string }
  | { type: 'hf_search'; query: string }
  | { type: 'add_file'; name: string; description: string; path: string; llama_args: Record<string, string>; context_window: number }
  | { type: 'add_server_url'; name: string; description: string; url: string }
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
  | { type: 'add_profile'; name: string; profile_name: string; description: string; llama_args_text: string }
  | { type: 'update_profile'; name: string; profile_id: string; profile_name: string; description: string; llama_args_text: string }
  | { type: 'remove_profile'; name: string; profile_id: string }
  | { type: 'set_active_profile'; name: string; profile_id: string }
  | { type: 'set_knobs'; name: string; knobs: Record<string, string> };

/** Messages the host can post into this webview. */
export type InboundMessage =
  | ({ type: 'update' } & Partial<KodoSettingsState>)
  | { type: 'select_section'; key: string }
  /** The sidebar card's ⚙ button deep-linking into this panel — open the
   *  Default-profile knobs modal for `name`. One-shot, never part of
   *  `KodoSettingsState` (see `KodoSettingsPanel.openLocalModelModal`). */
  | { type: 'configure_local_model'; name: string }
  /** The sidebar card's "Manage Profiles..." picker item deep-linking into
   *  this panel — open the user-defined profile editor for `name`. One-shot,
   *  same as `configure_local_model`. */
  | { type: 'manage_local_model_profiles'; name: string }
  | { type: 'gguf_file_picked'; path: string | null }
  | { type: 'open_install_agents'; source: string };
