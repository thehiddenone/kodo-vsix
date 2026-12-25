/** The `notes` settings block (kodo/doc/NOTES.md §7) backing the Kōdo
 * Settings panel's "Notes" section: default, wire-payload parsing, and the
 * fetch. */

import * as vscode from 'vscode';
import type { NotesSettings } from '../settings-panel/types';
import { sendControlAwait } from './control-send';

/** Same default as `kodo/server/_config.py`'s
 * `_DEFAULT_USER_SETTINGS["notes"]`. */
export const DEFAULT_NOTES_SETTINGS: NotesSettings = { delivery: 'on_demand' };

/** Parse a `notes_settings.get.ack`/`.set.ack` payload. An unknown or missing
 * value reads as the default, as it does on the server. */
export function parseNotesSettings(raw: Record<string, unknown>): NotesSettings {
  const delivery = raw.delivery;
  return {
    delivery: delivery === 'on_demand' || delivery === 'match_prompt' || delivery === 'list_all'
      ? delivery : DEFAULT_NOTES_SETTINGS.delivery,
  };
}

/** Fetch the current `notes` settings from the server. Returns the default
 * (and shows a toast) if the server is unreachable; the caller opens the
 * panel either way. */
export async function fetchNotesSettings(): Promise<NotesSettings> {
  try {
    return parseNotesSettings(await sendControlAwait('notes_settings.get'));
  } catch {
    vscode.window.showErrorMessage('Kōdo: could not reach the server to load the notes setting.');
    return DEFAULT_NOTES_SETTINGS;
  }
}
