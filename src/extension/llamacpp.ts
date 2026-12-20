/**
 * llama.cpp install/update/uninstall/start lifecycle — progress notifications,
 * the window-global running-state mirror (`applyLlamaState`, fed by both the
 * control connection's explicit Start/Stop buttons and any session's
 * auto-started launch), and the info shape the Kōdo Settings panel's
 * "Llama.cpp" section renders.
 */

import * as vscode from 'vscode';
import { makeRequest } from '../envelope';
import type { Envelope } from '../envelope';
import { localEngineLabel } from '../llm-registry-types';
import { KodoSettingsPanel } from '../settings-panel/panel';
import type { LlamaCppInfo } from '../settings-panel/types';
import { sendControl, sendControlAwait } from './control-send';
import { confirmLocalLlamaLaunch } from './local-llm-registry';
import { state } from './state';

/** "DwarfStar" or "llama.cpp": the engine that serves local model *name*
 * (kodo/doc/DS4_BACKEND.md), for notifications about the managed server. */
function engineFor(name: string): string {
  return localEngineLabel(state.localRegistryState.find((e) => e.name === name));
}

/** Current llama.cpp info as the Kōdo Settings panel's "Llama.cpp" section
 * shape — derived from the same module state the sidebar's llama.cpp
 * controls use. */
export function llamaCppInfoForPanel(): LlamaCppInfo {
  return {
    installedVersion: state.llamaInstalledState && state.llamaVersionState ? state.llamaVersionState : null,
    latestVersion: state.llamaLatestVersionState,
    latestChecking: state.llamaLatestCheckingState,
    busy: state.llamaInstallingState,
  };
}

/**
 * Apply an `llama.state` event to the window-global sidebar mirror + progress
 * UI. Called both from the control connection (explicit Start/Stop buttons) and
 * — crucially — from any session connection, because llama.cpp is auto-started
 * inside an engine run, which emits this event on that *session's* socket, not
 * the control socket. Without the session-side forward the "starting…"
 * notification and the sidebar's running state are lost on a prompt-triggered
 * launch. The llama server is a window-wide singleton, so these updates are
 * idempotent no matter which connection delivers them.
 */
export function applyLlamaState(payload: Record<string, unknown>): void {
  if (Boolean(payload.starting)) {
    state.llamaStartingState = true;
    state.llamaRunningState = false;
    state.sidebarProvider?.update({ llamaStarting: true, llamaRunning: false });
    if (state.llamaStartProgressResolve === null) {
      vscode.window
        .withProgress(
          {
            location: vscode.ProgressLocation.Notification,
            title: `${engineFor(state.activeLocalModelState)} is starting…`,
            cancellable: false,
          },
          () => new Promise<void>((resolve) => { state.llamaStartProgressResolve = resolve; }),
        )
        .then(undefined, () => undefined);
    }
    return;
  }

  state.llamaRunningState = Boolean(payload.running);
  state.llamaRunningModelState =
    state.llamaRunningState && typeof payload.model === 'string' ? payload.model : '';
  state.llamaStartingState = false;
  state.llamaStoppingState = false;

  const errMsg = typeof payload.error === 'string' ? payload.error : '';
  if (errMsg) {
    const binary = engineFor(state.activeLocalModelState) === 'DwarfStar' ? 'ds4-server' : 'llama-server';
    vscode.window.showErrorMessage(`Kōdo: ${binary} — ${errMsg}`);
    state.llamaStartProgressResolve?.();
    state.llamaStartProgressResolve = null;
  } else if (state.llamaRunningState) {
    const port = Number(payload.port ?? 8080);
    state.llamaStartProgressResolve?.();
    state.llamaStartProgressResolve = null;
    vscode.window.showInformationMessage(
      `Kōdo: ${engineFor(state.llamaRunningModelState)} is running on localhost:${port}`,
    );
  }

  state.sidebarProvider?.update({
    llamaRunning: state.llamaRunningState,
    llamaRunningModel: state.llamaRunningModelState,
    llamaStarting: false,
    llamaStopping: false,
  });
}

/**
 * Start (or restart) llama.cpp for the active local model — gated behind
 * `confirmLocalLlamaLaunch` when that model has outstanding memory/llama.cpp-
 * version warnings. `openSettings` is forwarded straight through to the gate
 * (see its doc comment in local-llm-registry.ts for why it's injected).
 */
export async function startLlamaCpp(openSettings: () => void): Promise<void> {
  if (state.llamaStartingState) { return; }
  if (!(await confirmLocalLlamaLaunch(openSettings))) { return; }
  // Switching between a llama.cpp model and a DwarfStar one starts the other
  // engine; only the same engine on another model is a restart.
  const engine = engineFor(state.activeLocalModelState);
  const isRestart = state.llamaRunningState && engineFor(state.llamaRunningModelState) === engine;
  const notifTitle = isRestart ? `${engine} is restarting…` : `${engine} is starting…`;

  state.llamaStartingState = true;
  state.llamaRunningState = false;
  state.sidebarProvider?.update({ llamaRunning: false, llamaStarting: true });
  sendControl(makeRequest('llama.start'));

  vscode.window
    .withProgress(
      { location: vscode.ProgressLocation.Notification, title: notifTitle, cancellable: false },
      () => new Promise<void>((resolve) => { state.llamaStartProgressResolve = resolve; }),
    )
    .then(undefined, () => undefined);
}

/** Shared by `installLlamaCpp`/`updateLlamaCppToLatest`/
 * `installLlamaCppVersion` — sends *request* and drives the same progress
 * notification + `llamaProgress*` state that `onLlamaProgress` (fed by the
 * `llamacpp.install.progress` event, shared by both `llamacpp.install` and
 * `llamacpp.update`) reports into, regardless of which of the three
 * triggered it. */
function runLlamaCppInstallOp(request: Envelope, title: string): void {
  if (state.llamaInstallingState) { return; }
  state.llamaInstallingState = true;
  state.sidebarProvider?.update({ llamaInstalling: true });
  KodoSettingsPanel.instance?.update({ llamaCpp: llamaCppInfoForPanel() });
  sendControl(request);

  vscode.window
    .withProgress(
      { location: vscode.ProgressLocation.Notification, title, cancellable: false },
      (progress) =>
        new Promise<void>((resolve, reject) => {
          state.llamaProgressReporter = progress;
          state.llamaProgressResolve = resolve;
          state.llamaProgressReject = reject;
          state.llamaLastPct = 0;
        }),
    )
    .then(undefined, () => undefined);
}

/**
 * Tear down an in-flight install/update op's progress notification and busy
 * state — the client-side backstop for "the terminal progress frame never
 * arrives". The server now guarantees it sends one (`_stream_llamacpp_progress`
 * in kodo `server/_app.py` synthesizes a `percent: -1` frame when the work
 * raises before reporting anything itself), but a dropped control connection
 * mid-install can still swallow it, and there is no other way out:
 * `onLlamaProgress` dismisses the notification only on `100`/`< 0`, and
 * `runLlamaCppInstallOp`'s own re-entrancy guard turns every retry into a
 * silent no-op while `llamaInstallingState` stays `true`. Without this, one
 * lost frame wedges llama.cpp management until the window is reloaded.
 */
export function abortLlamaCppInstallOp(reason: string): void {
  if (!state.llamaInstallingState) { return; }
  state.llamaInstallingState = false;
  state.sidebarProvider?.update({ llamaInstalling: false });
  KodoSettingsPanel.instance?.update({ llamaCpp: llamaCppInfoForPanel() });
  vscode.window.showErrorMessage(`Kōdo: llama.cpp installation interrupted — ${reason}`);
  state.llamaProgressReject?.(new Error(reason));
  state.llamaProgressReporter = null;
  state.llamaProgressResolve = null;
  state.llamaProgressReject = null;
}

export function installLlamaCpp(): void {
  runLlamaCppInstallOp(makeRequest('llamacpp.install'), 'Installing llama.cpp');
}

export function updateLlamaCppToLatest(): void {
  runLlamaCppInstallOp(makeRequest('llamacpp.update'), 'Updating llama.cpp to the latest version');
}

export function installLlamaCppVersion(version: string): void {
  runLlamaCppInstallOp(makeRequest('llamacpp.update', { version }), `Installing llama.cpp ${version}`);
}

/** Prompt for a build number (Kōdo Settings panel's "Install specific
 * version" button) and kick off the pinned install. Accepts "b12345" or a
 * bare "12345", normalizing to the "bN" form the wire protocol expects
 * (kodo/doc/WS_PROTOCOL.md §7.6). */
export async function promptInstallLlamaCppVersion(): Promise<void> {
  const raw = await vscode.window.showInputBox({
    title: 'Install a specific llama.cpp version',
    prompt: 'Enter the GitHub release build number (e.g. "b12345" or "12345")',
    placeHolder: 'b12345',
    validateInput: (value) =>
      /^b?\d+$/i.test(value.trim()) ? null : 'Enter a build number, e.g. "b12345" or "12345".',
  });
  if (!raw) {
    return;
  }
  const trimmed = raw.trim();
  const version = /^b/i.test(trimmed) ? trimmed : `b${trimmed}`;
  installLlamaCppVersion(version);
}

/** Uninstall llama.cpp (Kōdo Settings panel's "Uninstall llama.cpp" button).
 * Quick request/response, not a progress stream (`llamacpp.uninstall`,
 * kodo/doc/WS_PROTOCOL.md §7.6) — reuses `llamaInstallingState` as a general
 * "an install-affecting op is in flight" busy flag so the panel's buttons
 * disable the same way they do during an install/update. */
export async function uninstallLlamaCpp(): Promise<void> {
  if (state.llamaInstallingState) { return; }
  state.llamaInstallingState = true;
  state.sidebarProvider?.update({ llamaInstalling: true });
  KodoSettingsPanel.instance?.update({ llamaCpp: llamaCppInfoForPanel() });
  try {
    // 30s, not the 5s default: the server stops both llama-server processes
    // and then retries the directory delete with backoff (Windows releases a
    // stopped process's image handles asynchronously), so the ack can take
    // several seconds to arrive on a slow machine.
    const resp = await sendControlAwait('llamacpp.uninstall', {}, 30_000);
    // Trust the ack over the request: it reports what is actually on disk,
    // which is not necessarily "gone" — the delete can fail (a matching
    // `llamacpp_uninstall_failed` error event raises the toast), and claiming
    // success here would leave the panel out of step with reality.
    state.llamaInstalledState = resp.llama_installed === true;
    state.llamaVersionState =
      typeof resp.llama_version === 'string' ? resp.llama_version : '';
  } catch {
    vscode.window.showErrorMessage('Kōdo: could not reach the server to uninstall llama.cpp.');
  } finally {
    state.llamaInstallingState = false;
    state.sidebarProvider?.update({
      llamaInstalling: false,
      llamaInstalled: state.llamaInstalledState,
      llamaVersion: state.llamaVersionState,
      llamaRunning: false,
    });
    KodoSettingsPanel.instance?.update({ llamaCpp: llamaCppInfoForPanel() });
  }
}

/** The in-flight `refreshLlamaCppVersionInfo` round-trip, if any — so two
 * overlapping triggers (opening the panel twice, or an install finishing
 * while an open panel is still checking) share one server request instead of
 * queueing a second multi-second GitHub scan. */
let versionInfoInFlight: Promise<LlamaCppInfo> | null = null;

/** Fetch `llamacpp.version_info` (kodo/doc/WS_PROTOCOL.md §7.6) and fold its
 * `installed_version`/`latest_version` into module state — this is the only
 * place `llamaLatestVersionState` is ever set, and it re-confirms
 * `llamaInstalledState`/`llamaVersionState` more freshly than `hello.ack`
 * did. Returns the documented "unknown" shape (and shows a toast) only on a
 * true WS-unreachable failure — a GitHub-fetch failure is instead reported
 * server-side via the response's own `error` field, which just leaves
 * `latestVersion` `null` here without erroring.
 *
 * NEVER await this on a UI-opening path: resolving "latest" makes the server
 * page through GitHub Releases looking for the newest build that has this
 * platform's assets (kodo `llamacpp/_install.py`'s `fetch_latest_build_number`),
 * which takes seconds. Callers fire it off and let the two panel pushes below
 * — one when the check starts, one when it lands — drive the UI: while
 * `latestChecking` is set the "Llama.cpp" section shows "checking…" and
 * disables its install/update button, then both settle from the answer. The
 * sidebar's installed-version line is refreshed here too, since this call is
 * also the authoritative post-install read of what is actually on disk. */
export function refreshLlamaCppVersionInfo(): Promise<LlamaCppInfo> {
  if (versionInfoInFlight) {
    return versionInfoInFlight;
  }
  state.llamaLatestCheckingState = true;
  KodoSettingsPanel.instance?.update({ llamaCpp: llamaCppInfoForPanel() });
  versionInfoInFlight = (async () => {
    try {
      const resp = await sendControlAwait('llamacpp.version_info');
      state.llamaInstalledState = typeof resp.installed_version === 'string';
      state.llamaVersionState = typeof resp.installed_version === 'string' ? resp.installed_version : '';
      state.llamaLatestVersionState = typeof resp.latest_version === 'string' ? resp.latest_version : null;
    } catch {
      vscode.window.showErrorMessage('Kōdo: could not reach the server to check llama.cpp versions.');
    } finally {
      state.llamaLatestCheckingState = false;
      versionInfoInFlight = null;
    }
    const llamaCpp = llamaCppInfoForPanel();
    state.sidebarProvider?.update({
      llamaInstalled: state.llamaInstalledState,
      llamaVersion: state.llamaVersionState,
    });
    KodoSettingsPanel.instance?.update({ llamaCpp });
    return llamaCpp;
  })();
  return versionInfoInFlight;
}

export function onLlamaProgress(pct: number, msg: string, upToDate: boolean): void {
  if (state.llamaProgressReporter) {
    const increment = Math.max(0, pct - state.llamaLastPct);
    state.llamaLastPct = pct;
    state.llamaProgressReporter.report({ message: `${pct}%  ${msg}`, increment });
  }

  if (pct === 100) {
    state.llamaInstallingState = false;
    state.llamaInstalledState = true;
    state.sidebarProvider?.update({ llamaInstalling: false, llamaInstalled: true });
    KodoSettingsPanel.instance?.update({ llamaCpp: llamaCppInfoForPanel() });
    if (upToDate) {
      // Server short-circuited before touching the install (or the titler) —
      // nothing was actually reinstalled, just surface why.
      vscode.window.showInformationMessage(`Kōdo: ${msg}`);
    }
    // Re-query for the authoritative build number (install/update only know
    // it completed, not which build "latest" resolved to) and refresh the
    // panel's "latest available" line at the same time. Fire-and-forget: the
    // refresh pushes both the sidebar and the panel itself once it lands, and
    // marks the panel "checking…" meanwhile.
    void refreshLlamaCppVersionInfo();
    setTimeout(() => {
      state.llamaProgressResolve?.();
      state.llamaProgressReporter = null;
      state.llamaProgressResolve = null;
      state.llamaProgressReject = null;
    }, 1000);
  } else if (pct < 0) {
    state.llamaInstallingState = false;
    state.sidebarProvider?.update({ llamaInstalling: false });
    KodoSettingsPanel.instance?.update({ llamaCpp: llamaCppInfoForPanel() });
    vscode.window.showErrorMessage(`llama.cpp installation failed: ${msg}`);
    state.llamaProgressReject?.(new Error(msg));
    state.llamaProgressReporter = null;
    state.llamaProgressResolve = null;
    state.llamaProgressReject = null;
  }
}
