/**
 * Development-only: export the active cloud API key per vendor to a local
 * file, so tooling outside VS Code (Claude Code agents probing vendor model
 * APIs while working on kodo) can use the keys the user already stored in
 * SecretStorage.
 *
 * Registered only when the extension runs in the Extension Development Host
 * (`vscode.ExtensionMode.Development`); a packaged install never has these
 * commands. The file is `~/.kodo/dev/cloud-keys.json`, mode 0600 inside a
 * 0700 directory, shaped `{ "<vendor>": "<secret>" }`. "Delete exported cloud
 * API keys" removes it again.
 */

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';

import { getActiveKey } from './cloud-credentials';

/** Context key that shows the dev commands in the Command Palette. */
const DEV_MODE_CONTEXT = 'kodo.devMode';

function _exportDir(): string {
  return path.join(os.homedir(), '.kodo', 'dev');
}

function _exportPath(): string {
  return path.join(_exportDir(), 'cloud-keys.json');
}

function _configuredVendors(): string[] {
  try {
    const raw = JSON.parse(
      fs.readFileSync(path.join(os.homedir(), '.kodo', 'etc', 'cloud_settings.json'), 'utf8'),
    ) as Record<string, unknown>;
    return Object.keys(raw);
  } catch {
    return [];
  }
}

async function _exportKeys(context: vscode.ExtensionContext): Promise<void> {
  const keys: Record<string, string> = {};
  for (const vendor of _configuredVendors()) {
    const secret = await getActiveKey(context, vendor);
    if (secret) {
      keys[vendor] = secret;
    }
  }
  fs.mkdirSync(_exportDir(), { recursive: true, mode: 0o700 });
  fs.chmodSync(_exportDir(), 0o700);
  fs.writeFileSync(_exportPath(), JSON.stringify(keys, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.chmodSync(_exportPath(), 0o600);
  void vscode.window.showInformationMessage(
    `Exported ${Object.keys(keys).length} cloud API key(s) (${Object.keys(keys).join(', ')}) to ${_exportPath()}.`,
  );
}

function _deleteKeys(): void {
  fs.rmSync(_exportPath(), { force: true });
  void vscode.window.showInformationMessage(`Deleted ${_exportPath()}.`);
}

/**
 * Register the dev-only key export commands, if this is a development host.
 *
 * @param context Extension context owning the SecretStorage namespace.
 */
export function registerDevKeyExport(context: vscode.ExtensionContext): void {
  if (context.extensionMode !== vscode.ExtensionMode.Development) {
    return;
  }
  void vscode.commands.executeCommand('setContext', DEV_MODE_CONTEXT, true);
  context.subscriptions.push(
    vscode.commands.registerCommand('kodo.dev.exportCloudKeys', () => _exportKeys(context)),
    vscode.commands.registerCommand('kodo.dev.deleteCloudKeys', () => _deleteKeys()),
  );
}
