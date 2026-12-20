/**
 * Inbound dispatcher for the session-less control WebSocket: `hello.ack`
 * (window-global LLM/registry state), `config.reload.ack` (the cloud registry
 * under the reloaded settings), llama.cpp events, local-LLM registry
 * events, and HuggingFace-token requests/revokes. The outbound half
 * (`sendControl`/`sendControlAwait`) lives in `control-send.ts`, imported
 * from here rather than the other way around.
 */

import * as vscode from 'vscode';
import { makeResponse } from '../envelope';
import type { Envelope } from '../envelope';
import * as hfTokens from '../hf-tokens';
import { KodoSettingsPanel } from '../settings-panel/panel';
import type { BedrockModelInfo, CloudRegistry, OpenRouterModelInfo } from '../llm-registry-types';
import { parseTierDefaults } from '../cloud-catalog-policy';
import { maybeRefreshBedrockCatalog, pruneMissingCloudKeys, pushCloudAiSettingsState } from './cloud-ai-settings';
import { applyReloadedCloudRegistry, refreshStaleCloudCatalogs } from './cloud-catalog';
import { sendControl } from './control-send';
import { resumePendingCreateProjectPrompt } from './create-project';
import { onDwarfStarProgress, refreshDwarfStarStatus } from './dwarfstar';
import { applyLlamaState, onLlamaProgress } from './llamacpp';
import { mergeLocalRegistry, onLocalLlmRegistryState, onLocalLlmUpdatesAvailable, pushLocalInferenceState } from './local-llm-registry';
import { flushCaptureAfterRegistry } from './session-llm-capture';
import { onRegistriesLoaded } from './session-llm-sync';
import { resumePendingResumeSession } from './session-resume';
import { state } from './state';
import {
  broadcastSamplingContext,
  parseKnobDefs,
  parseLlamaArgCatalog,
  parseSamplingSpecs,
} from './sampling-context';
import { broadcastThinkingContext, parseThinkingFamilies } from './thinking-context';
import { applySessionPlacement, reconcileOpenSessions } from './window-sessions';

export async function handleControlEnvelope(env: Envelope): Promise<void> {
  if (env.kind === 'response' && env.correlation_id) {
    const resolver = state.pendingControl.get(env.correlation_id);
    if (resolver) {
      state.pendingControl.delete(env.correlation_id);
      resolver(env.payload);
      return;
    }
  }

  const evtType = String(env.payload.type ?? '');

  // Server-initiated HF token request on the control connection.
  // The extension resolves the active HF token and responds; empty string
  // is returned when no token is configured (public repos don't need one).
  if (env.kind === 'request' && evtType === 'hf_token.request') {
    if (!state.extensionContext) {
      return;
    }
    const token = await hfTokens.getActiveToken(state.extensionContext);
    sendControl(makeResponse(env.id, { hf_token: token ?? '' }));
    return;
  }

  // Server-initiated HF token revoke — the active token was rejected
  // (e.g. 401 on a gated repo). Forget it so the next download re-prompts.
  if (env.kind === 'event' && evtType === 'hf_token.revoke') {
    if (!state.extensionContext) {
      return;
    }
    await hfTokens.revokeActiveToken(state.extensionContext);
    KodoSettingsPanel.instance?.update({ hfTokens: hfTokens.listTokens() });
    vscode.window.showWarningMessage(
      'Kōdo: HuggingFace access token was rejected. ' +
        'Add a valid token in Kōdo Settings → HuggingFace to download gated models.',
    );
    return;
  }

  if (env.kind === 'response' && evtType === 'hello.ack') {
    if (env.payload.cloud_registry && typeof env.payload.cloud_registry === 'object') {
      state.cloudRegistryState = env.payload.cloud_registry as CloudRegistry;
    }
    if (Array.isArray(env.payload.openrouter_catalog)) {
      state.openRouterCatalogState = env.payload.openrouter_catalog as OpenRouterModelInfo[];
    }
    if (Array.isArray(env.payload.bedrock_catalog)) {
      state.bedrockCatalogState = env.payload.bedrock_catalog as BedrockModelInfo[];
    }
    state.bedrockTierDefaultsState = parseTierDefaults(env.payload.bedrock_tier_defaults) ?? {};
    if (typeof env.payload.active_cloud_vendor === 'string') {
      state.activeCloudVendorState = env.payload.active_cloud_vendor;
    }
    state.localRegistryState = mergeLocalRegistry(env.payload.local_registry);
    state.llamaServerOverridePathState =
      typeof env.payload.llama_server_override_path === 'string' ? env.payload.llama_server_override_path : null;
    state.llamaInstalledState = Boolean(env.payload.llama_installed);
    state.llamaVersionState = typeof env.payload.llama_version === 'string' ? env.payload.llama_version : '';
    state.llamaRunningState = Boolean(env.payload.llama_running);
    state.llamaRunningModelState =
      state.llamaRunningState && typeof env.payload.llama_model === 'string' ? env.payload.llama_model : '';
    state.detectedVramGbState =
      typeof env.payload.detected_vram_gb === 'number' ? env.payload.detected_vram_gb : null;
    state.detectedRamGbState =
      typeof env.payload.detected_ram_gb === 'number' ? env.payload.detected_ram_gb : null;
    state.thinkingFamiliesState = parseThinkingFamilies(env.payload.thinking_families);
    state.samplingSpecsState = parseSamplingSpecs(env.payload.sampling_specs);
    state.knobDefsState = parseKnobDefs(env.payload.knob_defs);
    state.llamaArgCatalogState = parseLlamaArgCatalog(env.payload.llama_arg_catalog);
    state.sidebarProvider?.update({
      cloudRegistry: state.cloudRegistryState,
      activeCloudVendor: state.activeCloudVendorState,
      localRegistry: state.localRegistryState,
      effectiveLocalModel: state.effectiveLocalModelState,
      llamaInstalled: state.llamaInstalledState,
      llamaVersion: state.llamaVersionState,
      llamaRunning: state.llamaRunningState,
      llamaRunningModel: state.llamaRunningModelState,
      detectedVramGb: state.detectedVramGbState,
      detectedRamGb: state.detectedRamGbState,
    });
    pushLocalInferenceState();
    pushCloudAiSettingsState();
    // Bedrock's catalog has no server-side background refresh loop to fall
    // back on (the fetch needs AWS credentials the server doesn't hold), so
    // an empty list here — cold cache, or a cache holding a different
    // region's catalog — is the extension's cue to fetch it now, using the
    // credentials it already has. Fire-and-forget and silent: a window with
    // no Bedrock key configured must not be nagged for one.
    void maybeRefreshBedrockCatalog();
    // The seven direct vendors' catalogs are fetched with the user's own key
    // too (kodo/doc/CLOUD_CATALOG.md §8 trigger 1): every one still on the
    // shipped snapshot or older than 12 h, for a vendor with an active key,
    // one at a time and silently.
    void refreshStaleCloudCatalogs();
    // Catch keys whose secret has gone missing now, while the window is idle,
    // rather than at the worst possible moment — mid-turn, when the server
    // pulls the key and the only remaining move is to prompt for it.
    void pruneMissingCloudKeys();
    broadcastThinkingContext();
    broadcastSamplingContext();
    // A bound tab activated before the registries arrived can be checked and
    // put into the sidebar now (kodo/doc/SESSION_LLM_BINDING.md §5).
    onRegistriesLoaded();
    // The server is provably reachable now — reopen any of this window's
    // sessions that the panel serializer could not restore (see
    // window-sessions.ts's open-session-memory block).
    void reconcileOpenSessions();
    // With docked sessions off (the default), a session this window last
    // docked — before a reload, or before the "Where sessions open" option
    // existed — is not in the open-tab list above: open it in a tab now.
    void applySessionPlacement();
    // Resume a `pickSession()`/reconnect-workspace flow that reloaded this
    // window into a session's remembered workspace — see
    // `resumeSessionIntoWorkspace`/`reconnectSessionWorkspace` in
    // session-resume.ts. Awaited (not fire-and-forget) and sequenced BEFORE
    // the create-project resume below: `promptReconnectForCreateProject`'s
    // reconnect-then-create-project flow arms both markers for the same
    // reload, and `resumePendingCreateProjectPrompt` (via
    // `promptCreateProjectName`) finds its target session through a generic
    // "active session" lookup — if it ran first, it would find no active tab
    // yet and spawn a spurious new session instead of using the one this
    // reload just reconnected.
    await resumePendingResumeSession();
    // Resume a "Create Project" flow that reloaded this window to open its
    // first workspace folder/file, or to reconnect a disconnected session's
    // workspace — see create-project.ts's `promptOpenWorkspaceForNewProject`/
    // `promptReconnectForCreateProject`.
    void resumePendingCreateProjectPrompt();
    return;
  }

  // `config.reload` is sent fire-and-forget after every settings write; its
  // ack carries the cloud registry recomputed under the reloaded settings
  // (WS_PROTOCOL.md §7.5) — an older server sends none.
  if (env.kind === 'response' && evtType === 'config.reload.ack') {
    // A bedrock_region change moves Bedrock's tier defaults; set them before
    // the registry push below re-renders every picker.
    const bedrockDefaults = parseTierDefaults(env.payload.bedrock_tier_defaults);
    if (bedrockDefaults !== null) {
      state.bedrockTierDefaultsState = bedrockDefaults;
    }
    if (env.payload.cloud_registry && typeof env.payload.cloud_registry === 'object') {
      applyReloadedCloudRegistry(env.payload.cloud_registry as CloudRegistry);
    } else if (bedrockDefaults !== null) {
      pushCloudAiSettingsState();
    }
    return;
  }

  if (env.kind === 'event' && evtType === 'llama.state') {
    applyLlamaState(env.payload);
    return;
  }

  if (env.kind === 'event' && evtType === 'local_llm.registry_state') {
    onLocalLlmRegistryState(env.payload);
    // Installing a DwarfStar model builds DwarfStar on the way; an open
    // panel's DwarfStar section catches up when the install settles.
    if (KodoSettingsPanel.instance) { void refreshDwarfStarStatus(); }
    // A profile/knob edit is stored now: capture it into the active session.
    flushCaptureAfterRegistry();
    onRegistriesLoaded();
    return;
  }

  if (env.kind === 'event' && evtType === 'local_llm.updates_available') {
    onLocalLlmUpdatesAvailable(env.payload);
    return;
  }

  if (env.kind === 'event' && evtType === 'llamacpp.install.progress') {
    onLlamaProgress(
      Number(env.payload.percent ?? 0),
      String(env.payload.message ?? ''),
      Boolean(env.payload.up_to_date),
    );
    return;
  }

  if (env.kind === 'event' && evtType === 'ds4.install.progress') {
    onDwarfStarProgress(
      Number(env.payload.percent ?? 0),
      String(env.payload.message ?? ''),
      Boolean(env.payload.up_to_date),
    );
    return;
  }

  if (env.kind === 'event' && evtType === 'error') {
    const message = typeof env.payload.message === 'string' ? env.payload.message : 'Unknown error';
    if (
      env.payload.code === 'local_llm_error' ||
      env.payload.code === 'llamacpp_uninstall_failed' ||
      env.payload.code === 'ds4_uninstall_failed'
    ) {
      vscode.window.showErrorMessage(`Kōdo: ${message}`);
    }
    return;
  }
}
