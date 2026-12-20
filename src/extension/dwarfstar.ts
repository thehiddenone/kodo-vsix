/**
 * DwarfStar (ds4) install/uninstall from the Kōdo Settings panel's "DwarfStar"
 * section (kodo/doc/DS4_BACKEND.md §4, kodo/doc/WS_PROTOCOL.md §7.6p).
 *
 * DwarfStar has no releases: the server builds one pinned commit from a
 * tarball whose SHA-256 is pinned too, so the panel shows commit hashes where
 * the llama.cpp section shows build numbers. Installing a DwarfStar model
 * (DeepSeek V4.1) still builds DwarfStar on its own, so this section is the
 * explicit way in, not the only one.
 *
 * Mirrors `llamacpp.ts`: `ds4.install` streams `ds4.install.progress` on the
 * control connection until a terminal frame (100 or -1), `ds4.status` and
 * `ds4.uninstall` are plain request/response.
 */

import * as vscode from 'vscode';
import { makeRequest } from '../envelope';
import { KodoSettingsPanel } from '../settings-panel/panel';
import type { DwarfStarInfo } from '../settings-panel/types';
import { sendControl, sendControlAwait } from './control-send';

let installedCommit: string | null = null;
let pinnedCommit: string | null = null;
let upToDate = false;
let problem = '';
let checking = false;
let busy = false;

let progressReporter: vscode.Progress<{ message?: string; increment?: number }> | null = null;
let progressResolve: (() => void) | null = null;
let progressReject: ((reason: Error) => void) | null = null;
let lastPct = 0;
let statusInFlight: Promise<void> | null = null;

/** The panel's "DwarfStar" section shape. */
export function dwarfStarInfoForPanel(): DwarfStarInfo {
  return { installedCommit, pinnedCommit, upToDate, problem, checking, busy };
}

function pushPanel(): void {
  KodoSettingsPanel.instance?.update({ dwarfStar: dwarfStarInfoForPanel() });
}

/** Ask the server what is built (`ds4.status`) and push it to an open panel.
 * Cheap (a meta-file read), but still never awaited on a panel-opening path:
 * `checking` renders as "checking…" meanwhile. Overlapping calls share one
 * request. */
export function refreshDwarfStarStatus(): Promise<void> {
  if (statusInFlight) { return statusInFlight; }
  checking = true;
  pushPanel();
  statusInFlight = (async () => {
    try {
      const resp = await sendControlAwait('ds4.status');
      installedCommit = typeof resp.installed_commit === 'string' ? resp.installed_commit : null;
      pinnedCommit = typeof resp.pinned_commit === 'string' ? resp.pinned_commit : null;
      upToDate = resp.up_to_date === true;
      problem = typeof resp.problem === 'string' ? resp.problem : '';
    } catch {
      // An older server has no ds4.* handlers, or the connection is down:
      // leave the last known state; the section then reads "unknown".
    } finally {
      checking = false;
      statusInFlight = null;
      pushPanel();
    }
  })();
  return statusInFlight;
}

/** "Install DwarfStar" / "Update DwarfStar": build the pinned commit. */
export function installDwarfStar(): void {
  if (busy) { return; }
  busy = true;
  pushPanel();
  sendControl(makeRequest('ds4.install'));
  void vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: installedCommit ? 'Updating DwarfStar' : 'Installing DwarfStar',
      cancellable: false,
    },
    (progress) =>
      new Promise<void>((resolve, reject) => {
        progressReporter = progress;
        progressResolve = resolve;
        progressReject = reject;
        lastPct = 0;
      }),
  ).then(undefined, () => undefined);
}

function settleProgress(error?: Error): void {
  if (error) { progressReject?.(error); } else { progressResolve?.(); }
  progressReporter = null;
  progressResolve = null;
  progressReject = null;
}

/** One `ds4.install.progress` frame (`{percent, message, up_to_date?}`). */
export function onDwarfStarProgress(pct: number, msg: string, alreadyInstalled: boolean): void {
  if (progressReporter) {
    progressReporter.report({ message: `${pct}%  ${msg}`, increment: Math.max(0, pct - lastPct) });
    lastPct = Math.max(lastPct, pct);
  }
  if (pct === 100) {
    busy = false;
    if (alreadyInstalled) {
      void vscode.window.showInformationMessage(`Kōdo: ${msg}`);
    }
    void refreshDwarfStarStatus();
    setTimeout(() => settleProgress(), 1000);
  } else if (pct < 0) {
    busy = false;
    pushPanel();
    void vscode.window.showErrorMessage(`Kōdo: DwarfStar installation failed: ${msg}`);
    settleProgress(new Error(msg));
  }
}

/** The control connection dropped mid-install: its terminal frame can't
 * arrive any more, so release the busy flag and the notification (see
 * `abortLlamaCppInstallOp` for the same backstop). */
export function abortDwarfStarInstall(reason: string): void {
  if (!busy) { return; }
  busy = false;
  pushPanel();
  void vscode.window.showErrorMessage(`Kōdo: DwarfStar installation interrupted — ${reason}`);
  settleProgress(new Error(reason));
}

/** "Uninstall DwarfStar": deletes every build; models built for it stay. */
export async function uninstallDwarfStar(): Promise<void> {
  if (busy) { return; }
  busy = true;
  pushPanel();
  try {
    // The server first stops a running ds4-server, which can take seconds.
    const resp = await sendControlAwait('ds4.uninstall', {}, 30_000);
    // Trust the ack: a failed delete reports what is still on disk (the
    // `ds4_uninstall_failed` error event raises its own toast).
    installedCommit = typeof resp.installed_commit === 'string' ? resp.installed_commit : null;
    upToDate = false;
  } catch {
    void vscode.window.showErrorMessage('Kōdo: could not reach the server to uninstall DwarfStar.');
  } finally {
    busy = false;
    void refreshDwarfStarStatus();
  }
}
