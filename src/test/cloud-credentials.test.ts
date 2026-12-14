import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';

import { listKeys, pruneMissingKeys } from '../cloud-credentials';

const UUID = '00000000-0000-4000-8000-000000000001';

/** A context whose SecretStorage holds nothing — every configured key's secret is missing. */
function contextIn(mode: vscode.ExtensionMode): vscode.ExtensionContext {
  const secrets = { get: () => Promise.resolve(undefined) };
  return { extensionMode: mode, secrets } as unknown as vscode.ExtensionContext;
}

suite('pruneMissingKeys', () => {
  const savedEnv = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };
  let home = '';

  // cloud_settings.json lives under os.homedir(): point it at a scratch home
  // holding one Anthropic key, so the user's real file is never touched.
  setup(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), 'kodo-cloud-credentials-'));
    process.env.HOME = home;
    process.env.USERPROFILE = home;
    const etc = path.join(home, '.kodo', 'etc');
    fs.mkdirSync(etc, { recursive: true });
    fs.writeFileSync(
      path.join(etc, 'cloud_settings.json'),
      JSON.stringify({ anthropic: { keys: { Work: UUID }, active: UUID } }),
    );
  });

  teardown(() => {
    for (const [name, value] of Object.entries(savedEnv)) {
      if (value === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = value;
      }
    }
    fs.rmSync(home, { recursive: true, force: true });
  });

  // A vscode-test profile has an empty SecretStorage but shares the user's
  // real ~/.kodo/etc/cloud_settings.json — pruning there would wipe every key.
  test('keeps every key in Test mode even when its secret is missing', async () => {
    const dropped = await pruneMissingKeys(contextIn(vscode.ExtensionMode.Test));

    assert.deepStrictEqual(dropped, []);
    assert.deepStrictEqual(listKeys('anthropic'), [{ name: 'Work', uuid: UUID, active: true }]);
  });

  test('drops a key whose secret is missing outside Test mode', async () => {
    const dropped = await pruneMissingKeys(contextIn(vscode.ExtensionMode.Development));

    assert.deepStrictEqual(dropped, [{ vendor: 'anthropic', name: 'Work', uuid: UUID }]);
    assert.deepStrictEqual(listKeys('anthropic'), []);
  });
});
