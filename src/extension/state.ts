/**
 * Window-global mutable state shared across the extension-host modules under
 * `src/extension/` — the pieces `extension.ts` used to hold as bare
 * module-level `let`s before being split apart. Every extracted module reads
 * and writes through this one object instead of its own copy, so behavior is
 * unchanged: there is still exactly one instance of each field per window.
 */

import type * as vscode from 'vscode';
import type { AwsSetupStatus, BedrockModelInfo, BedrockTokenStatus, CloudRegistry, KnobDefs, LlamaArgSpec, LocalDownloadState, LocalRegistryEntry, OpenRouterModelInfo, SamplingParamSpec, ThinkingFamilies } from '../llm-registry-types';
import type { LaunchOutcome } from '../server-attach-policy';
import type { ServerLauncher } from '../server-launcher';
import type { SessionController } from '../session/controller';
import type { SessionDock } from './session-dock';
import type { SidebarProvider } from '../sidebar-provider';
import type { WsClient } from '../ws-client';

// Mirrors _DEFAULT_USER_SETTINGS["models"]["local"] in kodo/server/_config.py.
export const DEFAULT_LOCAL_MODEL = 'llamacpp-qwen36-27b-q4-k-xl';
export const DEFAULT_CLOUD_VENDOR = 'anthropic';
/** Mirrors the kodo server's own `bedrock_region` default
 *  (kodo/src/kodo/server/_config.py) — the AWS region with the broadest
 *  Bedrock model availability. */
export const DEFAULT_BEDROCK_REGION = 'us-east-1';

interface WindowState {
  extensionContext: vscode.ExtensionContext | null;
  // Serial queue for api_key.request handling — at most one "enter key" dialog
  // at a time; later requests for the same vendor find the stored key immediately.
  apiKeyQueue: Promise<void>;
  // Serial queue for prompt.choose_project_folder handling — at most one native
  // folder-picker dialog at a time.
  chooseProjectFolderQueue: Promise<void>;

  launcher: ServerLauncher | null;
  wsUrl: string;
  // Session-less control connection (sidebar / llama / picker). Held for the
  // window's lifetime so the singleton stays up while the window is open.
  controlClient: WsClient | null;
  controlConnected: boolean;
  sidebarProvider: SidebarProvider | null;
  // The Secondary Side Bar's docked session view (session-dock.ts).
  sessionDock: SessionDock | null;
  deactivating: boolean;

  // Open sessions in this window — every tab plus the docked one — keyed by
  // the controller's internal key.
  sessions: Map<string, SessionController>;

  // Consecutive genuine start failures since the last successful control
  // connect — drives retry → venv rebuild → error (`startFailureAction`).
  serverStartFailures: number;
  // Consecutive "server went away" relaunches since the last successful
  // control connect (capped by MAX_FREE_RELAUNCHES).
  freeRelaunches: number;
  // A `launch()` (or the pause before a retry) is under way; connection
  // failures meanwhile must not start another one.
  serverLaunchInFlight: boolean;
  // How the most recent `launch()` resolved, and whether the control
  // connection has opened since — together they tell "the server we had went
  // away" from "the server we spawned never came up".
  lastLaunchOutcome: LaunchOutcome | null;
  controlConnectedSinceLaunch: boolean;

  // "Restarting local Kōdo server" progress notification, shown only while
  // `handleServerStartFailure` retries or rebuilds the venv, until the control
  // connection connects or remediation gives up. A normal start shows none.
  serverStartProgressResolve: (() => void) | null;
  serverStartProgressReporter: vscode.Progress<{ message?: string }> | null;

  projectRoot: string;
  physicalRoot: string;
  hasWorkspace: boolean;
  modeState: 'local' | 'cloud';
  // Stable per-window id (persisted) so the server lets this window reclaim its
  // sessions after a reload within the disconnect grace window.
  windowId: string;

  // ---------------------------------------------------------------------
  // Window-global control/LLM state (sidebar + settings-panel mirror)
  // ---------------------------------------------------------------------
  cloudRegistryState: CloudRegistry;
  // OpenRouter's own fetched/cached model catalog (doc/LLM_REGISTRY.md §3a)
  // -- a third, dynamic registry, separate from cloudRegistryState above
  // (OpenRouter has no compiled-in model tuple). From hello.ack's
  // `openrouter_catalog` field and the `openrouter.models.refresh` reply.
  openRouterCatalogState: OpenRouterModelInfo[];
  // AWS Bedrock's own fetched/cached model catalog (doc/LLM_REGISTRY.md §3b)
  // -- a fourth registry shape, and the only one that is region-scoped. From
  // hello.ack's `bedrock_catalog` field and the `bedrock.models.refresh`
  // reply. Empty means "not fetched for the configured region yet", which is
  // what triggers `maybeRefreshBedrockCatalog`.
  bedrockCatalogState: BedrockModelInfo[];
  // The model each Bedrock effort tier runs in the configured region when the
  // user picked none (kodo/doc/LLM_REGISTRY.md §3b). From hello.ack's
  // `bedrock_tier_defaults`, config.reload.ack (a region change moves it) and
  // the `bedrock.models.refresh` reply's `tier_defaults`; `{}` from an older
  // server, which leaves an unpicked tier blank.
  bedrockTierDefaultsState: Record<string, string>;
  // The AWS profiles the server can see, for the Bedrock tab's dropdown. Asked
  // for each time that tab opens, so a profile added to ~/.aws shows up.
  bedrockProfilesState: string[];
  // What the Bedrock tab shows about the token in SecretStorage, never the
  // token itself. Written by extension/bedrock-token.ts.
  bedrockTokenState: BedrockTokenStatus;
  // The AWS CLI and profile checks the Bedrock tab shows. Written by
  // extension/aws-setup.ts (the CLI) and cloud-ai-settings.ts (profiles).
  awsSetupState: AwsSetupStatus;
  activeCloudVendorState: string;
  localRegistryState: LocalRegistryEntry[];
  activeLocalModelState: string;
  effectiveLocalModelState: string;
  llamaInstalledState: boolean;
  llamaVersionState: string;
  // Latest build number available on GitHub Releases — only known once the
  // Kōdo Settings panel's "Llama.cpp" section has fetched `llamacpp.version_info`
  // at least once (not part of `hello.ack`); `null` until then or on fetch failure.
  llamaLatestVersionState: string | null;
  // True while a `llamacpp.version_info` round-trip is in flight. The server
  // resolves "latest" by scanning GitHub Releases, which can take seconds, so
  // the fetch is never awaited before the Kōdo Settings panel opens — the
  // panel renders "checking…" for the latest build and disables the
  // install/update button off this flag until the answer lands.
  llamaLatestCheckingState: boolean;
  llamaInstallingState: boolean;
  llamaRunningState: boolean;
  llamaRunningModelState: string;
  llamaStartingState: boolean;
  llamaStoppingState: boolean;
  llamaServerOverridePathState: string | null;
  llamaStartProgressResolve: (() => void) | null;
  detectedVramGbState: number | null;
  detectedRamGbState: number | null;
  // base_llm -> thinking-family metadata, from the server's `thinking_families`
  // payload (doc/LLM_REGISTRY.md §4.5). Forwarded to every open session tab —
  // thinking_level itself is per-session server-tracked state (doc/SESSIONS.md),
  // not a window-global setting.
  thinkingFamiliesState: ThinkingFamilies;
  // The server's request-level sampling parameter table, from the
  // `sampling_specs` field of the same `hello.ack`/`local_llm.registry_state`
  // payload (kodo/doc/SAMPLING.md). Static for the life of the server, so it
  // rides the registry push rather than every per-session `state`. Forwarded
  // to every open session tab; the per-quant override VALUES are per-session
  // server state instead, arriving on `state.sampling`.
  samplingSpecsState: SamplingParamSpec[];
  // Every knob definition any registry entry offers, keyed by id, from the
  // `knob_defs` field of the same payload (kodo/doc/LLM_REGISTRY.md §4.6).
  // Deduplicated server-side rather than repeated on every entry, since all
  // 82 built-ins share the same six knobs. Drives the Configure modal.
  knobDefsState: KnobDefs;
  // The curated llama-server flag table the user-defined profile editor's
  // "Add argument" picker renders from, from the same payload's
  // `llama_arg_catalog` field (kodo/doc/LLM_REGISTRY.md §4.7). Static.
  llamaArgCatalogState: LlamaArgSpec[];
  // Live download progress, read off manager-state.json on disk rather than
  // pushed over the WS wire (see local-model-downloads.ts and
  // doc/LOCAL_MODEL_MANAGER.md §11) — keyed by registry entry name.
  localDownloadsState: LocalDownloadState[];
  // Installed models whose remote GGUF has changed (ETag mismatch) — reported
  // asynchronously by `local_llm.updates_available` in reply to a
  // `local_llm.check_updates` fire-and-forget scan (doc/LOCAL_MODEL_MANAGER.md
  // §12). Empty until that reply lands, and reset per-scan (not merged).
  localUpdatableNamesState: string[];

  // custom_file entries' installed state is resolved ONCE per entry, the first
  // time this window's extension host sees that entry — never re-checked
  // afterward, per doc/LLM_REGISTRY.md §4.
  customFileInstalledCache: Map<string, boolean>;

  reconciledOpenSessions: boolean;
  // True when THIS activation follows a reload that changed the workspace
  // identity — see open-session-memory.ts's doc comment on
  // `_serializerStateIsDead` (now `serializerStateIsDead`) for the full story.
  serializerStateIsDead: boolean;

  // Pending control request/response round-trips (e.g. session.list).
  pendingControl: Map<string, (payload: Record<string, unknown>) => void>;

  llamaProgressReporter: vscode.Progress<{ message?: string; increment?: number }> | null;
  llamaProgressResolve: (() => void) | null;
  llamaProgressReject: ((err: Error) => void) | null;
  llamaLastPct: number;
  // -- session ↔ LLM binding (kodo/doc/SESSION_LLM_BINDING.md §5) --
  /** `key` of the session tab most recently brought to the front — where a
   *  sidebar edit is captured. Kept while focus moves to the sidebar itself. */
  lastActiveSessionKey: string;
  /** True while a session's own card is being written into the sidebar, so
   *  those writes are not captured straight back into a session. */
  applyingSessionLlm: boolean;
  /** A profile/knob edit is waiting for the server's `local_llm.registry_state`
   *  before it can be captured (the write happens server-side). */
  captureAfterRegistry: boolean;
  /** `key` of a tab activated before the registries arrived; re-applied then. */
  pendingActivationKey: string;
}

export const state: WindowState = {
  extensionContext: null,
  apiKeyQueue: Promise.resolve(),
  chooseProjectFolderQueue: Promise.resolve(),

  launcher: null,
  wsUrl: '',
  controlClient: null,
  controlConnected: false,
  sidebarProvider: null,
  sessionDock: null,
  deactivating: false,

  sessions: new Map(),

  serverStartFailures: 0,
  freeRelaunches: 0,
  serverLaunchInFlight: false,
  lastLaunchOutcome: null,
  controlConnectedSinceLaunch: false,

  serverStartProgressResolve: null,
  serverStartProgressReporter: null,

  projectRoot: '',
  physicalRoot: '',
  hasWorkspace: false,
  modeState: 'local',
  windowId: '',

  cloudRegistryState: {},
  openRouterCatalogState: [],
  bedrockCatalogState: [],
  bedrockTierDefaultsState: {},
  bedrockProfilesState: [],
  bedrockTokenState: { hasToken: false, expiresAt: 0, error: '' },
  awsSetupState: { cliChecked: false, cliPath: '', profilesListed: false, remoteHost: '' },
  activeCloudVendorState: DEFAULT_CLOUD_VENDOR,
  localRegistryState: [],
  activeLocalModelState: '',
  effectiveLocalModelState: '',
  llamaInstalledState: false,
  llamaVersionState: '',
  llamaLatestVersionState: null,
  llamaLatestCheckingState: false,
  llamaInstallingState: false,
  llamaRunningState: false,
  llamaRunningModelState: '',
  llamaStartingState: false,
  llamaStoppingState: false,
  llamaServerOverridePathState: null,
  llamaStartProgressResolve: null,
  detectedVramGbState: null,
  detectedRamGbState: null,
  thinkingFamiliesState: {},
  samplingSpecsState: [],
  knobDefsState: {},
  llamaArgCatalogState: [],
  localDownloadsState: [],
  localUpdatableNamesState: [],

  customFileInstalledCache: new Map(),

  reconciledOpenSessions: false,
  serializerStateIsDead: false,

  pendingControl: new Map(),

  llamaProgressReporter: null,
  llamaProgressResolve: null,
  llamaProgressReject: null,
  llamaLastPct: 0,
  lastActiveSessionKey: '',
  applyingSessionLlm: false,
  captureAfterRegistry: false,
  pendingActivationKey: '',
};
