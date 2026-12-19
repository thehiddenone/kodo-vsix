/** What the Bedrock tab says about the AWS setup on the server's machine.
 *  Kept apart from the component so the rules can be tested without a DOM. */

import type { AwsSetupStatus } from './types';

/**
 * - `cliMissing`: the CLI was looked for and is not there.
 * - `noProfiles`: the server listed the profiles and there are none, so there
 *   is no ~/.aws/config or ~/.aws/credentials to pick one from.
 * - `ready`: the CLI is there and at least one profile exists.
 * Nothing is said until something was checked: a list not fetched yet is not
 * an empty one.
 */
export interface AwsSetupNotices {
  cliMissing: boolean;
  noProfiles: boolean;
  ready: boolean;
}

export function awsSetupNotices(status: AwsSetupStatus, profiles: string[]): AwsSetupNotices {
  const cliMissing = status.cliChecked && !status.cliPath;
  const noProfiles = status.profilesListed && profiles.length === 0;
  const ready = status.cliChecked && !!status.cliPath && status.profilesListed && profiles.length > 0;
  return { cliMissing, noProfiles, ready };
}

/** "this machine", or the machine's name under Remote-SSH and the like. */
export function awsSetupMachine(status: AwsSetupStatus): string {
  return status.remoteHost ? status.remoteHost : 'this machine';
}
