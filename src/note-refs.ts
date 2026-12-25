/**
 * The notes Kōdo attached to a user's prompt (the "Kōdo attaches matching
 * notes to each prompt" choice in Kōdo Settings → Notes, kodo/doc/NOTES.md
 * §6.2). The live `user.notes` event and the `notes` field of a replayed
 * `user_message` carry the same list, so the host and the webview share this
 * parser. No `vscode` import: the webview bundle uses it too.
 */

/** One attached note, shown as a chip on the user's message bubble. */
export interface NoteRef {
  name: string;
  category: string;
  scope: 'global' | 'project';
  /** Absolute path of the note file. */
  path: string;
}

/** Parse a wire list of attached notes. An entry without a path is left out,
 *  because its chip would have nothing to open. */
export function parseNoteRefs(raw: unknown): NoteRef[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const notes: NoteRef[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') {
      continue;
    }
    const rec = item as Record<string, unknown>;
    const path = typeof rec.path === 'string' ? rec.path : '';
    if (!path) {
      continue;
    }
    notes.push({
      name: typeof rec.name === 'string' && rec.name ? rec.name : path,
      category: typeof rec.category === 'string' ? rec.category : '',
      scope: rec.scope === 'global' ? 'global' : 'project',
      path,
    });
  }
  return notes;
}

/** Tooltip of a note's chip. */
export function noteChipTitle(note: NoteRef): string {
  const lines = [note.scope === 'global' ? 'Note for all projects' : 'Note for this project'];
  if (note.category) {
    lines.push(`Category: ${note.category}`);
  }
  lines.push(`Open ${note.path}`);
  return lines.join('\n');
}
