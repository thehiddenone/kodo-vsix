/**
 * The Bedrock tab's AWS setup checks and the terminals that fix them: is the
 * AWS CLI installed, and does the machine have any AWS profiles.
 *
 * Both are looked at on the machine the Kōdo server runs on. The extension
 * host is that machine (the server is spawned from it with its environment,
 * Remote-SSH included), so the CLI is looked for here, the way the launcher's
 * git check is (`prerequisites.ts`). The profiles come from the server's
 * `bedrock.profiles.list` (cloud-ai-settings.ts), since botocore is what
 * reads ~/.aws/config and ~/.aws/credentials: an empty list once it has
 * answered means there is no AWS config to pick a profile from.
 *
 * Neither is required to call Bedrock (environment variables or an instance
 * role serve the default credential chain without either), so the tab warns
 * and offers a fix; nothing is blocked. The rules for the commands are in
 * `aws-cli.ts`.
 */

import * as os from 'os';
import * as vscode from 'vscode';
import {
  AWS_CLI_INSTALL_GUIDE_URL,
  awsCliInstallCommand,
  awsConfigureCommand,
  findAwsCli,
  type AwsConfigureMode,
  type TerminalCommand,
} from '../aws-cli';
import { kodoDiagnostics } from '../diagnostics';
import { isExecutableFile } from '../prerequisites';
import { pushCloudAiSettingsState, refreshBedrockProfiles } from './cloud-ai-settings';
import { state } from './state';

const INSTALL_TERMINAL_NAME = 'Install AWS CLI';
const CONFIGURE_TERMINAL_NAME = 'AWS configure';

/** The terminal each action last opened, so a second click shows it rather
 *  than starting a second installer next to the first. */
const openTerminals = new Map<string, vscode.Terminal>();

/** Look for the AWS CLI again and push the result to the panel. */
export function checkAwsCli(): void {
  const cliPath = findAwsCli(process.env, process.platform, isExecutableFile) ?? '';
  state.awsSetupState = {
    ...state.awsSetupState,
    cliChecked: true,
    cliPath,
    remoteHost: vscode.env.remoteName ? os.hostname() : '',
  };
  pushCloudAiSettingsState();
}

/** Look for the CLI and re-list the profiles: what the tab does on opening,
 *  on "Check again", and when one of its terminals closes. */
export async function recheckAwsSetup(): Promise<void> {
  checkAwsCli();
  try {
    await refreshBedrockProfiles();
  } catch {
    // The server is unreachable: the profile notice stays as it was, and the
    // dropdown keeps what it has.
  }
}

/**
 * Run *command* in a terminal named *name*, then re-check once it closes.
 * An open terminal of that name that is still running is shown instead.
 */
function runInTerminal(name: string, command: TerminalCommand): void {
  const existing = openTerminals.get(name);
  if (existing && existing.exitStatus === undefined) {
    existing.show();
    return;
  }
  const terminal = vscode.window.createTerminal({ name, shellPath: command.shellPath, shellArgs: command.shellArgs });
  openTerminals.set(name, terminal);
  const listener = vscode.window.onDidCloseTerminal((closed) => {
    if (closed !== terminal) {
      return;
    }
    listener.dispose();
    if (openTerminals.get(name) === terminal) {
      openTerminals.delete(name);
    }
    void recheckAwsSetup();
  });
  state.extensionContext?.subscriptions.push(listener);
  terminal.show();
}

/**
 * Install the AWS CLI with AWS's own installer for this OS, in a terminal so
 * the user sees and answers its administrator prompt. Where there is no
 * installer (an unusual CPU on Linux, another OS), AWS's install guide opens
 * in the browser instead.
 */
export async function installAwsCli(): Promise<void> {
  const command = awsCliInstallCommand(process.platform, process.arch);
  if (command === null) {
    kodoDiagnostics().appendLine(
      `[kodo] No AWS CLI installer for ${process.platform}/${process.arch}; opening the install guide.`,
    );
    await vscode.env.openExternal(vscode.Uri.parse(AWS_CLI_INSTALL_GUIDE_URL));
    return;
  }
  runInTerminal(INSTALL_TERMINAL_NAME, command);
}

/** Make a first AWS profile with `aws configure sso` or `aws configure`, in a
 *  terminal since both ask questions. */
export function runAwsConfigure(mode: AwsConfigureMode): void {
  checkAwsCli();
  const cliPath = state.awsSetupState.cliPath;
  if (!cliPath) {
    void vscode.window.showWarningMessage('Kōdo: install the AWS CLI first, then set up a profile.');
    return;
  }
  runInTerminal(CONFIGURE_TERMINAL_NAME, awsConfigureCommand(cliPath, mode));
}
