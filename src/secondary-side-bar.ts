import type { SessionPlacement } from './session/session-host';

/**
 * Whether this VS Code can host the docked session view: the
 * `viewsContainers.secondarySidebar` contribution point arrived in VS Code
 * 1.106. On anything older the `kodo-session` container does not exist, and
 * VS Code moves the views of a missing container into the Explorer — so the
 * view and its commands show only where `dockEnabled` (below) holds.
 */
export function supportsSecondarySideBar(vscodeVersion: string): boolean {
  const [major, minor] = vscodeVersion.split('.').map((part) => Number.parseInt(part, 10));
  if (!Number.isFinite(major) || !Number.isFinite(minor)) {
    return false;
  }
  return major > 1 || (major === 1 && minor >= 106);
}

/**
 * Whether this window uses the docked session view at all: the user cleared
 * Kōdo Settings › General › "Open Kōdo sessions in editor tabs instead of the
 * Secondary Side Bar" (`UiSettings.sessionsInTabs`, on by default), and this
 * VS Code can host the view. Activation and every change of the option set
 * the positive context key `kodo.dockEnabled` from this, which shows the view
 * and its commands (package.json `when` clauses). The key is unset before
 * activation, so VS Code never resolves the view (and with it a session)
 * before the extension knows whether the dock is wanted.
 */
export function dockEnabled(vscodeVersion: string, sessionsInTabs: boolean): boolean {
  return !sessionsInTabs && supportsSecondarySideBar(vscodeVersion);
}

/**
 * Where a session asked to open in *requested* actually opens: the dock only
 * while the dock is enabled, an editor tab otherwise — e.g. the dock's
 * reconnect-workspace reload, or a pending resume armed for the dock before
 * the user turned docked sessions off.
 */
export function routePlacement(requested: SessionPlacement, isDockEnabled: boolean): SessionPlacement {
  return requested === 'dock' && isDockEnabled ? 'dock' : 'tab';
}
