/** The `command_screening` setting (kodo/doc/COMMAND_SCREENING.md) in the Kōdo
 * Settings panel's "General" section: the fetch and the switch. */

import * as vscode from 'vscode';
import type { CommandScreeningSettings } from '../command-screening';
import { DEFAULT_COMMAND_SCREENING, parseCommandScreening } from '../command-screening';
import { sendControlAwait } from './control-send';

/** The server's last answer: what the panel goes back to when a switch fails. */
let lastKnown: CommandScreeningSettings = DEFAULT_COMMAND_SCREENING;

async function request(type: string, payload: Record<string, unknown> = {}): Promise<CommandScreeningSettings> {
  const resp = await sendControlAwait(type, payload);
  if (typeof resp.enabled !== 'boolean') {
    throw new Error(`Unexpected answer to ${type}`);
  }
  lastKnown = parseCommandScreening(resp);
  return lastKnown;
}

/** Read the setting. On failure: a toast and the last known value. */
export async function fetchCommandScreening(): Promise<CommandScreeningSettings> {
  try {
    return await request('command_screening.get');
  } catch {
    vscode.window.showErrorMessage('Kōdo: could not reach the server to load the command screening setting.');
    return lastKnown;
  }
}

/** Switch screening on or off. On failure: a toast and the value still in
 * effect, so the panel never shows a switch the server did not make. */
export async function setCommandScreening(enabled: boolean): Promise<CommandScreeningSettings> {
  try {
    return await request('command_screening.set', { enabled });
  } catch {
    vscode.window.showErrorMessage('Kōdo: could not reach the server to update the command screening setting.');
    return lastKnown;
  }
}
