/**
 * What the footer's 📂 slot (below Send) does, if it shows at all.
 *
 * Two reasons share the one slot, and the working directory wins:
 *
 * - `open_working_dir` — the session's working directory (`state.working_dir`,
 *   usually the project it just scaffolded) is not one of this window's
 *   workspace folders. Kōdo never adds a scaffolded project to the window by
 *   itself; this, and the small button beside the path in the header, are how
 *   the user does.
 * - `reconnect` — the session's locked directories are missing from this
 *   window (`state.workspace_connected === false`) while its working directory
 *   is open or unset: reload the window into the session's remembered
 *   workspace, as before.
 */
export type WorkspaceButtonAction = 'open_working_dir' | 'reconnect';

export function workspaceButtonAction(view: {
  workspaceConnected: boolean;
  workingDir: string;
  workingDirOpen: boolean;
}): WorkspaceButtonAction | null {
  if (view.workingDir !== '' && !view.workingDirOpen) {
    return 'open_working_dir';
  }
  return view.workspaceConnected ? null : 'reconnect';
}
