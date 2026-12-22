/**
 * Adding a folder to this window's workspace — the one place that does it: the
 * session header's and footer's "open the working directory" buttons
 * (`SessionController`'s `open_working_dir` message, through
 * `addWorkspaceFolder`). Kōdo never adds a folder on its own: a
 * scaffolded project (`scaffold_new_project`, `project.create`) only becomes
 * the session's working directory, shown in its header, and the user decides
 * whether to open it here.
 *
 * Adding a window's *first* folder, or turning a single-folder window
 * multi-root, makes `updateWorkspaceFolders` restart the extension host
 * (`reloadWipesSerializerState`). The reload is VS Code's and cannot be
 * avoided once the user asks for the folder; what this module guarantees is
 * that the window comes back to its sessions.
 */

import * as vscode from 'vscode';

import { kodoDiagnostics } from '../diagnostics';
import { reloadWipesSerializerState } from '../reconcile-policy';
import { armSerializerDead } from './window-sessions';
import { armWindowIdContinuity, canonicalWindowKey } from './window-id';
import { state } from './state';

/** Whether `folderPath` is already one of this window's workspace folders. */
export function isWorkspaceFolderOpen(folderPath: string): boolean {
  const target = vscode.Uri.file(folderPath).fsPath;
  return vscode.workspace.workspaceFolders?.some((f) => f.uri.fsPath === target) ?? false;
}

/**
 * Register `folderPath` as a workspace folder, arming everything the
 * resulting transition needs to survive.
 *
 * The arming below is load-bearing:
 *
 * - Adding a window's FIRST folder restarts the extension host with a new
 *   workspace identity, so `armWindowIdContinuity` (awaited, before the
 *   update) preserves this window's id across it — without which the
 *   post-reload reconcile cannot find this window's remembered sessions.
 * - Both reload-inducing transitions (`reloadWipesSerializerState`) land in a
 *   fresh workspace storage whose webview-panel serializer state is empty, so
 *   `armSerializerDead` marks leftover `kodoPanel` tabs as ghosts to close
 *   rather than placeholders to defer on forever.
 *
 * Caller must have already established that the folder is not open.
 */
export async function addFolderToWorkspace(
  folderPath: string,
  name: string,
): Promise<{ accepted: boolean; willReload: boolean }> {
  // Hand VS Code — and log — the same spelling `armWindowIdContinuity` arms
  // under, so the diagnostics line shows what the reloaded window will see.
  folderPath = canonicalWindowKey(folderPath);
  const insertAt = vscode.workspace.workspaceFolders?.length ?? 0;
  const willReload = reloadWipesSerializerState(insertAt);
  if (insertAt === 0 && state.extensionContext) {
    await armWindowIdContinuity(state.extensionContext, folderPath);
  }
  if (willReload) {
    await armSerializerDead();
  }
  kodoDiagnostics().appendLine(
    `[kodo] adding workspace folder ${folderPath} at index ${insertAt} (willReload=${willReload})`,
  );
  const accepted = vscode.workspace.updateWorkspaceFolders(
    insertAt,
    0,
    name ? { uri: vscode.Uri.file(folderPath), name } : { uri: vscode.Uri.file(folderPath) },
  );
  return { accepted, willReload };
}
