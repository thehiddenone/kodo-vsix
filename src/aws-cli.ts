/**
 * The AWS CLI, as the Bedrock tab sees it: whether it is installed on the
 * machine the Kōdo server runs on, and how to install it there.
 *
 * Kōdo itself never runs the CLI. The server reaches AWS through botocore
 * (kodo/doc/LLM_REGISTRY.md §3b), but the CLI is how a user signs in
 * (`aws sso login`) and writes the profiles botocore reads (`aws configure`),
 * so the tab offers to install it when it is missing.
 *
 * Pure on purpose: no `vscode` import, and the filesystem is injected, so the
 * rules can be tested without depending on what this machine has installed.
 * `extension/aws-setup.ts` owns the terminal and the panel push.
 */

import { findOnPath } from './prerequisites';

/** AWS's own install guide, which covers every OS. Opened instead of running
 *  anything when this OS or CPU has no installer below. */
export const AWS_CLI_INSTALL_GUIDE_URL =
  'https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html';

/**
 * Where AWS's installers put `aws`, tried after PATH.
 *
 * The extension host's PATH is fixed when VS Code starts, so a CLI installed
 * from the tab is not on it until VS Code restarts (on Windows the MSI only
 * changes the system PATH). Looking where the installers write lets
 * "Check again" find it right away.
 */
export function awsCliKnownLocations(platform: NodeJS.Platform, env: Record<string, string | undefined>): string[] {
  if (platform === 'win32') {
    const roots = [env['ProgramFiles'], env['ProgramW6432'], 'C:\\Program Files'];
    const unique = [...new Set(roots.filter((r): r is string => !!r))];
    return unique.map((root) => `${root.replace(/\\+$/, '')}\\Amazon\\AWSCLIV2\\aws.exe`);
  }
  if (platform === 'darwin') {
    return ['/usr/local/bin/aws', '/opt/homebrew/bin/aws'];
  }
  return ['/usr/local/bin/aws'];
}

/** Absolute path of the AWS CLI, or `null` when it is not installed: PATH
 *  first (`shutil.which` semantics), then {@link awsCliKnownLocations}. */
export function findAwsCli(
  env: Record<string, string | undefined>,
  platform: NodeJS.Platform,
  isExecutable: (file: string) => boolean,
): string | null {
  const onPath = findOnPath(
    'aws',
    env['PATH'] ?? env['Path'] ?? '',
    platform,
    env['PATHEXT'] ?? '.COM;.EXE;.BAT;.CMD',
    isExecutable,
  );
  if (onPath !== null) {
    return onPath;
  }
  return awsCliKnownLocations(platform, env).find(isExecutable) ?? null;
}

/** A program for a VS Code terminal to run in place of the user's shell. */
export interface TerminalCommand {
  shellPath: string;
  shellArgs: string[];
}

/** *script* as PowerShell's `-EncodedCommand` takes it. */
export function powershellEncoded(script: string): string {
  return Buffer.from(script, 'utf16le').toString('base64');
}

/** AWS's Linux installer is one zip per CPU; Node's arch → its name. */
const LINUX_ZIP_ARCH: Partial<Record<string, string>> = { x64: 'x86_64', arm64: 'aarch64' };

/** `sudo` unless already root, where it may not even be installed. Ends with a
 *  space so it can prefix a command. */
const POSIX_SUDO = 'SUDO=sudo; [ "$(id -u)" -eq 0 ] && SUDO=; ';

function posixNeeds(tool: string, hint: string): string {
  return `command -v ${tool} >/dev/null 2>&1 || { echo "${hint}"; exit 1; }; `;
}

/**
 * The commands, from AWS's install guide, that install the AWS CLI on this
 * OS, or `null` when there is no installer for it (then the tab opens
 * {@link AWS_CLI_INSTALL_GUIDE_URL}).
 *
 * Each runs in its own shell rather than the user's, which may be fish or
 * PowerShell, and in a terminal, because each needs administrator rights:
 * `sudo` on macOS and Linux, Windows' UAC prompt for the MSI. It ends by
 * printing `aws --version` so success is visible, and exits with the
 * installer's status.
 *
 * @param platform `process.platform` of the machine the server runs on.
 * @param arch `process.arch` of that machine; only Linux needs it.
 */
export function awsCliInstallCommand(platform: NodeJS.Platform, arch: string): TerminalCommand | null {
  if (platform === 'win32') {
    // msiexec takes the URL directly. /passive shows progress and Windows'
    // own administrator prompt, but no wizard pages. 3010 is "installed,
    // restart needed".
    const script = [
      "Write-Host 'Installing the AWS CLI. Windows will ask for administrator rights.'",
      "$p = Start-Process msiexec.exe -ArgumentList '/i','https://awscli.amazonaws.com/AWSCLIV2.msi','/passive' -Wait -PassThru",
      // One element: joined by "; ", a separate else would be a syntax error.
      'if ($p.ExitCode -eq 0 -or $p.ExitCode -eq 3010) { & "$env:ProgramFiles\\Amazon\\AWSCLIV2\\aws.exe" --version } ' +
        'else { Write-Host "The installer exited with code $($p.ExitCode)." }',
      'exit $p.ExitCode',
    ].join('; ');
    // -EncodedCommand (base64 of UTF-16LE) because Windows hands a terminal's
    // arguments over as one command line, where the script's quotes would
    // need escaping of their own.
    return {
      shellPath: 'powershell.exe',
      shellArgs: ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', powershellEncoded(script)],
    };
  }
  if (platform === 'darwin') {
    // One .pkg for Intel and Apple silicon.
    const script =
      posixNeeds('curl', 'curl is needed to download the AWS CLI installer.') +
      POSIX_SUDO +
      'tmp="$(mktemp -d)" && ' +
      'curl -fL --progress-bar "https://awscli.amazonaws.com/AWSCLIV2.pkg" -o "$tmp/AWSCLIV2.pkg" && ' +
      'echo "Installing the AWS CLI needs administrator rights." && ' +
      '$SUDO installer -pkg "$tmp/AWSCLIV2.pkg" -target /; ' +
      'status=$?; rm -rf "$tmp"; [ $status -eq 0 ] && /usr/local/bin/aws --version; exit $status';
    return { shellPath: '/bin/sh', shellArgs: ['-c', script] };
  }
  if (platform === 'linux') {
    const zipArch = LINUX_ZIP_ARCH[arch];
    if (!zipArch) {
      return null;
    }
    const script =
      posixNeeds('curl', 'curl is needed to download the AWS CLI installer. Install curl, then click Install AWS CLI again.') +
      posixNeeds('unzip', "The AWS CLI installer is a zip. Install unzip with your distribution's package manager (for example sudo apt install unzip or sudo dnf install unzip), then click Install AWS CLI again.") +
      POSIX_SUDO +
      'tmp="$(mktemp -d)" && ' +
      `curl -fL --progress-bar "https://awscli.amazonaws.com/awscli-exe-linux-${zipArch}.zip" -o "$tmp/awscliv2.zip" && ` +
      'unzip -q "$tmp/awscliv2.zip" -d "$tmp" && ' +
      'echo "Installing the AWS CLI needs administrator rights." && ' +
      // --update: also right when an older v2 sits where PATH doesn't reach.
      '$SUDO "$tmp/aws/install" --update; ' +
      'status=$?; rm -rf "$tmp"; [ $status -eq 0 ] && /usr/local/bin/aws --version; exit $status';
    return { shellPath: '/bin/sh', shellArgs: ['-c', script] };
  }
  return null;
}

/** Which `aws configure` the tab runs to make a first profile. */
export type AwsConfigureMode = 'sso' | 'keys';

/**
 * Runs `aws configure sso` (IAM Identity Center) or `aws configure` (an IAM
 * user's access key) by its absolute path, since a CLI the tab just installed
 * may not be on the terminal's PATH yet. Both are interactive, so they run in
 * a terminal the user types into, with the CLI itself as the terminal's
 * program, which works the same on every OS.
 */
export function awsConfigureCommand(cliPath: string, mode: AwsConfigureMode): TerminalCommand {
  return { shellPath: cliPath, shellArgs: mode === 'sso' ? ['configure', 'sso'] : ['configure'] };
}
