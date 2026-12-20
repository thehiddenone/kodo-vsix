/**
 * Reads the per-build part of a `ds4.status` / `ds4.uninstall` reply
 * (kodo/doc/WS_PROTOCOL.md §7.6p, kodo/doc/DS4_BACKEND.md D33, D43) into the
 * panel's shape. No `vscode` import, so the unit tests load it directly.
 */

import type { DwarfStarBuild } from '../settings-panel/types';

/** The main build's branch name: its row is the top-level fields, not an extra build. */
const MAIN_BRANCH = 'main';

function str(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null;
}

/** Every pinned build besides the main one, in the server's order, and
 * whether every pinned build is current. Installing DwarfStar installs every
 * pinned build (D43), so each one is listed whether or not an installed model
 * runs on it or it is on disk yet. A server older than D33 sends no `builds`
 * and no `all_up_to_date`: then there are no extra builds, and the main
 * build's `up_to_date` decides. */
export function parseDwarfStarBuilds(
  resp: Record<string, unknown>,
  mainUpToDate: boolean,
): { extraBuilds: DwarfStarBuild[]; allUpToDate: boolean } {
  const rows = Array.isArray(resp.builds) ? resp.builds : [];
  const extraBuilds: DwarfStarBuild[] = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') { continue; }
    const r = row as Record<string, unknown>;
    const branch = str(r.branch);
    const pinnedCommit = str(r.pinned_commit);
    if (!branch || !pinnedCommit || branch === MAIN_BRANCH) { continue; }
    extraBuilds.push({ branch, pinnedCommit, installedCommit: str(r.installed_commit), upToDate: r.up_to_date === true });
  }
  const allUpToDate = typeof resp.all_up_to_date === 'boolean' ? resp.all_up_to_date : mainUpToDate;
  return { extraBuilds, allUpToDate };
}
