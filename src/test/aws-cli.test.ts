import * as assert from 'assert';

import { awsCliInstallCommand, awsCliKnownLocations, awsConfigureCommand, findAwsCli } from '../aws-cli';

function decodePowershell(encoded: string): string {
  return Buffer.from(encoded, 'base64').toString('utf16le');
}
import { awsSetupMachine, awsSetupNotices } from '../settings-webview/awsSetup';
import { initial, reducer } from '../settings-webview/reducer';
import type { AwsSetupStatus } from '../settings-webview/types';

// The Bedrock tab's AWS CLI and profile checks. The filesystem is injected, so
// these don't depend on what this machine has installed.
suite('aws-cli', () => {
  const only = (...files: string[]) => (f: string): boolean => files.includes(f);

  suite('findAwsCli', () => {
    test('PATH wins over the installer locations', () => {
      assert.strictEqual(
        findAwsCli({ PATH: '/home/u/bin:/usr/bin' }, 'linux', only('/home/u/bin/aws', '/usr/local/bin/aws')),
        '/home/u/bin/aws',
      );
    });

    test('falls back to where the installer writes, for a PATH fixed before the install', () => {
      assert.strictEqual(findAwsCli({ PATH: '/usr/bin' }, 'darwin', only('/usr/local/bin/aws')), '/usr/local/bin/aws');
    });

    test('Windows: finds aws.exe under Program Files when PATH has not caught up', () => {
      const exe = 'C:\\Program Files\\Amazon\\AWSCLIV2\\aws.exe';
      assert.strictEqual(
        findAwsCli({ Path: 'C:\\Windows', PATHEXT: '.EXE', ProgramFiles: 'C:\\Program Files' }, 'win32', only(exe)),
        exe,
      );
    });

    test('Windows: finds aws.exe on PATH through PATHEXT', () => {
      const exe = 'C:\\tools\\aws.EXE';
      assert.strictEqual(findAwsCli({ PATH: 'C:\\tools', PATHEXT: '.EXE' }, 'win32', only(exe)), exe);
    });

    test('missing everywhere is null', () => {
      assert.strictEqual(findAwsCli({ PATH: '/usr/bin' }, 'linux', only()), null);
    });
  });

  suite('awsCliKnownLocations', () => {
    test('Windows: one entry per distinct Program Files root, trailing slash dropped', () => {
      assert.deepStrictEqual(
        awsCliKnownLocations('win32', { ProgramFiles: 'D:\\Apps\\', ProgramW6432: 'C:\\Program Files' }),
        ['D:\\Apps\\Amazon\\AWSCLIV2\\aws.exe', 'C:\\Program Files\\Amazon\\AWSCLIV2\\aws.exe'],
      );
    });
  });

  suite('awsCliInstallCommand', () => {
    test('macOS: AWS\'s .pkg through installer, in /bin/sh', () => {
      const cmd = awsCliInstallCommand('darwin', 'arm64');
      assert.ok(cmd);
      assert.strictEqual(cmd.shellPath, '/bin/sh');
      assert.match(cmd.shellArgs[1], /https:\/\/awscli\.amazonaws\.com\/AWSCLIV2\.pkg/);
      assert.match(cmd.shellArgs[1], /\$SUDO installer -pkg/);
    });

    test('Linux: the zip for the CPU, then its install script', () => {
      const x64 = awsCliInstallCommand('linux', 'x64');
      const arm = awsCliInstallCommand('linux', 'arm64');
      assert.ok(x64 && arm);
      assert.match(x64.shellArgs[1], /awscli-exe-linux-x86_64\.zip/);
      assert.match(arm.shellArgs[1], /awscli-exe-linux-aarch64\.zip/);
      assert.match(x64.shellArgs[1], /\/aws\/install" --update/);
      assert.match(x64.shellArgs[1], /command -v unzip/);
    });

    test('Linux on a CPU AWS ships no installer for has none', () => {
      assert.strictEqual(awsCliInstallCommand('linux', 'ia32'), null);
    });

    test('Windows: the MSI through msiexec, in PowerShell', () => {
      const cmd = awsCliInstallCommand('win32', 'x64');
      assert.ok(cmd);
      assert.strictEqual(cmd.shellPath, 'powershell.exe');
      assert.strictEqual(cmd.shellArgs[cmd.shellArgs.length - 2], '-EncodedCommand');
      assert.doesNotMatch(decodePowershell(cmd.shellArgs[cmd.shellArgs.length - 1]), /;\s*else/);
      assert.match(decodePowershell(cmd.shellArgs[cmd.shellArgs.length - 1]), /msiexec\.exe -ArgumentList '\/i','https:\/\/awscli\.amazonaws\.com\/AWSCLIV2\.msi'/);
    });

    test('another OS has none', () => {
      assert.strictEqual(awsCliInstallCommand('freebsd', 'x64'), null);
    });
  });

  suite('awsConfigureCommand', () => {
    test('runs the CLI by its path, as the terminal\'s program', () => {
      assert.deepStrictEqual(awsConfigureCommand('/usr/local/bin/aws', 'sso'), {
        shellPath: '/usr/local/bin/aws',
        shellArgs: ['configure', 'sso'],
      });
      assert.deepStrictEqual(awsConfigureCommand('/usr/local/bin/aws', 'keys').shellArgs, ['configure']);
    });
  });
});

suite('Bedrock tab — AWS setup notices', () => {
  const status = (patch: Partial<AwsSetupStatus>): AwsSetupStatus => ({
    cliChecked: true, cliPath: '/usr/local/bin/aws', profilesListed: true, remoteHost: '', ...patch,
  });

  test('says nothing before anything was checked', () => {
    assert.deepStrictEqual(awsSetupNotices(initial.awsSetup, []), { cliMissing: false, noProfiles: false, ready: false });
  });

  test('a profile list not fetched yet is not an empty one', () => {
    assert.strictEqual(awsSetupNotices(status({ profilesListed: false }), []).noProfiles, false);
  });

  test('a missing CLI and no profiles are both reported', () => {
    assert.deepStrictEqual(awsSetupNotices(status({ cliPath: '' }), []), { cliMissing: true, noProfiles: true, ready: false });
  });

  test('ready with the CLI and a profile', () => {
    assert.deepStrictEqual(awsSetupNotices(status({}), ['default']), { cliMissing: false, noProfiles: false, ready: true });
  });

  test('names the machine only under a remote window', () => {
    assert.strictEqual(awsSetupMachine(status({})), 'this machine');
    assert.strictEqual(awsSetupMachine(status({ remoteHost: 'build-box' })), 'build-box');
  });

  test('a patch carrying awsSetup reaches the state', () => {
    const awsSetup = status({ remoteHost: 'h' });
    assert.deepStrictEqual(reducer(initial, { type: 'patch', data: { awsSetup } }).awsSetup, awsSetup);
  });
});
