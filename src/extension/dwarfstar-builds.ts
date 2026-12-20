/**
 * Reads the per-build part of a `ds4.status` / `ds4.uninstall` reply
 * (kodo/doc/WS_PROTOCOL.md §7.6p, kodo/doc/DS4_BACKEND.md D33) into the panel's
 * shape. No `vscode` import, so the unit tests load it directly.
 */

import type { DwarfStarBuild } from '../settings-panel/types';

/** The main build's branch name: its row is the top-level fields, not an extra build. */
const MAIN_BRANCH = 'main';

function str(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null;
}

/** The extra builds the panel lists — every non-main `builds` row an installed
 * model needs or that is on disk — and whether every wanted build is current.
 * A server older than D33 sends no `builds` and no `all_up_to_date`: then
 * there are no extra builds, and the main build's `up_to_date` decides. */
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
    const installedCommit = str(r.installed_commit);
    const neededBy = Array.isArray(r.needed_by)
      ? r.needed_by.filter((n): n is string => typeof n === 'string')
      : [];
    if (!installedCommit && neededBy.length === 0) { continue; }
    extraBuilds.push({ branch, pinnedCommit, installedCommit, upToDate: r.up_to_date === true, neededBy });
  }
  const allUpToDate = typeof resp.all_up_to_date === 'boolean' ? resp.all_up_to_date : mainUpToDate;
  return { extraBuilds, allUpToDate };
}
