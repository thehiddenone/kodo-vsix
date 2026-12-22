/**
 * "Kōdo: Create Project" command, both the has-workspace and no-workspace
 * halves, plus the disconnected-session reconnect-first variant (which spans a
 * window reload, resumed via a globalState marker) and the
 * `scaffold_new_project` tool's interactive folder-picker round trip.
 *
 * Creating a project never adds it to the window's workspace: it becomes the
 * session's working directory, shown in the session header with a button that
 * opens it here.
 */

import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { makeResponse } from '../envelope';
import type { Envelope } from '../envelope';
import type { SessionController } from '../session/controller';
import { ensureResumeTargetExists, fetchRememberedWorkspaceFor, reloadWindowIntoTarget } from './session-resume';
import { state } from './state';
import { findActiveSession, startBlankSession } from './window-sessions';
import { resumeTarget } from '../workspace-resume-policy';

/**
 * Show a native "open directory" dialog to pick the *parent* folder a new
 * project is created in — used both by `handleChooseProjectFolder` (the
 * `scaffold_new_project` tool's interactive bootstrap round trip) and by the
 * manual "Create Project" command's no-workspace path. No
 * overwrite check is needed: the server always reserves a fresh, not-yet-
 * existing, slug-named subdirectory under the picked folder for the actual
 * project — it never writes into the picked folder itself, so there is
 * nothing to overwrite.
 */
export async function pickWorkspaceHomeFolder(): Promise<string | null> {
  const picked = await vscode.window.showOpenDialog({
    canSelectFiles: false,
    canSelectFolders: true,
    canSelectMany: false,
    openLabel: 'Select workspace folder',
    title: 'Kōdo: Select a folder to create the new project in',
  });
  return picked && picked.length > 0 ? picked[0].fsPath : null;
}

/**
 * Poll `findActiveSession` until it finds a session that is in front, connected
 * and assigned a session id by the server's `hello.ack`, or `timeoutMs`
 * elapses. Used right after `startBlankSession()` to know when the freshly
 * started session is actually usable for `project.create`, since showing it
 * (in the docked view or a tab), connecting and the id assignment are all
 * async — and the docked view's controller is created asynchronously too, so
 * there is no controller to watch until then.
 */
async function waitForActiveSession(timeoutMs = 15_000): Promise<SessionController | undefined> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const active = findActiveSession();
    if (active) {
      return active;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return findActiveSession();
}

/**
 * Ask for a new project's name and create it — the end every "Create Project"
 * path converges on, and what the reconnect-first variant resumes into
 * post-reload (`resumePendingCreateProjectPrompt`). Without *parent* it sends
 * `project.create` with `{ name }` alone: the server reserves a fresh sibling
 * directory under the session's `physical_root` — the identical placement
 * `scaffold_new_project`'s has-workspace branch uses
 * (`EngineCore._create_project`, doc/WS_PROTOCOL.md). With *parent* (a window
 * with no workspace) it sends `{ name, parent }` and the directory is reserved
 * under the folder the user picked. The project is not added to the window.
 *
 * `project.create` needs an open, foreground, ready session to route the
 * request through. If none is, one is started here (rather than failing), in
 * the docked view or a tab like any user-started session (`startBlankSession`),
 * so "Create Project" works from a bare window with no session yet.
 */
async function promptCreateProjectName(parent?: string): Promise<string | null> {
  let active = findActiveSession();
  if (!active) {
    startBlankSession();
    active = await waitForActiveSession();
    if (!active) {
      vscode.window.showErrorMessage(
        'Kōdo: could not start a new session to create the project in — try again.',
      );
      return null;
    }
  }

  const name = await vscode.window.showInputBox({
    title: 'Kōdo: New project name',
    prompt: parent
      ? `Creates a new project folder inside ${parent}.`
      : 'Creates a new project folder next to the current workspace folder.',
    placeHolder: 'my-project',
    ignoreFocusOut: true,
    validateInput: (value) => (value.trim() ? null : 'Enter a project name.'),
  });
  if (!name || !name.trim()) {
    return null;
  }

  try {
    const resp = await active.createProject(
      parent ? { name: name.trim(), parent } : { name: name.trim() },
    );
    if (resp.type === 'project.create.error' || resp.type === 'error') {
      const message = String(resp.message ?? 'unknown error');
      vscode.window.showErrorMessage(`Kōdo: Create Project failed — ${message}`);
      return null;
    }

    const root = String(resp.path ?? '');
    const kodoMd = path.join(root, '.kodo', 'kodo.md');
    if (root && fs.existsSync(kodoMd)) {
      const doc = await vscode.workspace.openTextDocument(kodoMd);
      await vscode.window.showTextDocument(doc);
    }
    vscode.window.showInformationMessage(
      `Kōdo project initialised at ${root}. Open it in the workspace from the session header.`,
    );
    return root || null;
  } catch (err) {
    vscode.window.showErrorMessage(`Kōdo: Create Project failed — ${String(err)}`);
    return null;
  }
}

// `globalState` (not `workspaceState`): opening a new workspace folder or
// `.code-workspace` file always reloads the window, and for a currently
// folder-less window that reload abandons `workspaceState` entirely (a new
// workspace identity). This flag is deliberately a plain timestamp rather
// than window-id-scoped: it resumes a UI prompt (ask for a project name),
// not session ownership, so a coarse recency bound is enough and it's kept
// simple on purpose — a resuming window only honors it within
// `PENDING_CREATE_PROJECT_TTL_MS`, long enough to cover this window's own
// reload, short enough that an unrelated window's *own* first `hello.ack`
// (e.g. every open window's control connection reconnecting together after a
// server restart) essentially never lands inside someone else's window.
// (Session continuity itself — a *different* concern — is handled precisely,
// not by recency bound, via `armWindowIdContinuity`.)
const PENDING_CREATE_PROJECT_KEY = 'kodo.pendingCreateProjectArmedAt';
const PENDING_CREATE_PROJECT_TTL_MS = 30_000;

async function armPendingCreateProjectPrompt(): Promise<void> {
  await state.extensionContext?.globalState.update(PENDING_CREATE_PROJECT_KEY, Date.now());
}

/**
 * Called once per activation, after the control connection's `hello.ack`
 * (so `hasWorkspace` and any sticky-tab-restored session are both settled).
 * Consumes the flag `armPendingCreateProjectPrompt` set right before the
 * reconnect-first variant's reload (`promptReconnectForCreateProject`), and
 * resumes exactly where the has-workspace path picks up: ask for a name,
 * create it.
 */
export async function resumePendingCreateProjectPrompt(): Promise<void> {
  const armedAt = state.extensionContext?.globalState.get<number>(PENDING_CREATE_PROJECT_KEY);
  if (armedAt === undefined) {
    return;
  }
  await state.extensionContext?.globalState.update(PENDING_CREATE_PROJECT_KEY, undefined);
  if (Date.now() - armedAt > PENDING_CREATE_PROJECT_TTL_MS) {
    return;
  }
  if (state.hasWorkspace) {
    await promptCreateProjectName();
  }
  // No workspace even now (the reconnect reload did not bring one back) —
  // nothing to resume into; the flag is already consumed, so re-running the
  // command starts fresh.
}

/**
 * Resolve the key `stableWindowId` will derive its id from once *fileUri* (a
 * `.code-workspace` file) is open: its first declared folder's path if any,
 * resolved relative to the workspace file's own directory (per the
 * `.code-workspace` schema — a bare `path` is relative to the file), else the
 * workspace file's own path (mirroring `stableWindowId`'s `workspaceFile`
 * fallback for a folder-less-but-has-a-workspace-file window). Lets
 * `armWindowIdContinuity` cover this reload too — previously an accepted
 * gap (doc/WS_PROTOCOL.md's old §7.1a), since predicting the post-reload id
 * needed parsing the file and nothing did.
 *
 * Returns `undefined` if the file can't be read or isn't valid JSON — the
 * caller just skips arming continuity for it, same as the old gap.
 */
export function resolveFutureWindowKeyForCodeWorkspace(fileUri: string): string | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(fileUri, 'utf8'));
  } catch {
    return undefined;
  }
  const folders = (parsed as { folders?: unknown } | null)?.folders;
  if (Array.isArray(folders) && folders.length > 0) {
    const first = folders[0] as { path?: unknown } | null;
    if (first && typeof first.path === 'string' && first.path) {
      return path.resolve(path.dirname(fileUri), first.path);
    }
  }
  return fileUri;
}

/**
 * No-workspace half of "Create Project": pick the folder to create the project
 * in, then ask for its name. The window is left as it is — no workspace is
 * opened and nothing reloads; the new project becomes the session's working
 * directory, which the user can open from the session header.
 */
async function promptCreateProjectInFolder(): Promise<string | null> {
  const parent = await pickWorkspaceHomeFolder();
  if (!parent) {
    return null;
  }
  return promptCreateProjectName(parent);
}

/**
 * Disconnected-session half of "Create Project" (added 2026-07-23): the
 * active session tab is locked but isolated from this window's live
 * workspace (`SessionController.workspaceConnected === false`) — a name-only
 * project would land next to this window's folders, which are not the
 * session's, so this offers to reconnect first rather than either silently
 * creating it in the wrong place or routing into the unrelated no-workspace
 * flow. On confirmation, arms `armPendingCreateProjectPrompt` alongside the
 * reconnect reload,
 * so the name prompt resumes automatically once the window comes back —
 * see the `hello.ack` handler's sequencing note for why session-resume must
 * finish first.
 */
async function promptReconnectForCreateProject(active: SessionController): Promise<null> {
  const sessionId = active.sessionId;
  if (!sessionId) {
    return null;
  }
  const choice = await vscode.window.showWarningMessage(
    'Load the workspace associated with the current Kōdo session?',
    {
      modal: true,
      detail: 'This session is disconnected from its workspace. Creating a project requires reconnecting it first.',
    },
    'Load Workspace',
  );
  if (choice !== 'Load Workspace') {
    return null;
  }
  const remembered = await fetchRememberedWorkspaceFor(sessionId);
  if (!remembered) {
    return null;
  }
  const codeWorkspaceFileExists = Boolean(
    remembered.codeWorkspaceFile && fs.existsSync(remembered.codeWorkspaceFile),
  );
  const target = resumeTarget(remembered, codeWorkspaceFileExists);
  // Check before arming, not after: `reloadWindowIntoTarget` refuses a
  // workspace whose folders are gone from disk, and a marker armed for a
  // reload that never happens would fire the project-name prompt on the
  // next activation instead (it's recency-bound, not reload-bound).
  if (!ensureResumeTargetExists(target)) {
    return null;
  }
  await armPendingCreateProjectPrompt();
  await reloadWindowIntoTarget(sessionId, target, active.placement);
  return null;
}

/**
 * "Kōdo: Create Project" command. The active session (if any) is locked and
 * disconnected → `promptReconnectForCreateProject` first. Otherwise: a
 * workspace already open → ask only for a project name and create it there.
 * No workspace → `promptCreateProjectInFolder` (pick the folder to create it
 * in; no reload). All paths converge on `promptCreateProjectName`, which opens
 * a session of its own if none is open yet. None adds the project to the
 * window's workspace.
 */
export async function createProject(): Promise<string | null> {
  const active = findActiveSession();
  if (active && active.workspaceConnected === false) {
    return promptReconnectForCreateProject(active);
  }
  if (state.hasWorkspace) {
    return promptCreateProjectName();
  }
  return promptCreateProjectInFolder();
}

// ---------------------------------------------------------------------------
// prompt.choose_project_folder: the `scaffold_new_project` tool's interactive
// bootstrap path (no project/workspace bound yet, session not autonomous).
// Host-native dialog only, no webview UI involved — same shape as
// `handleApiKeyRequest` in cloud-ai-settings.ts.
// ---------------------------------------------------------------------------

export async function handleChooseProjectFolder(
  requestId: string,
  send: (env: Envelope) => void,
): Promise<void> {
  const picked = await pickWorkspaceHomeFolder();
  if (!picked) {
    send(makeResponse(requestId, { error: 'cancelled' }));
    return;
  }
  send(makeResponse(requestId, { path: picked }));
}
