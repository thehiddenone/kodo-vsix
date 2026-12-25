/**
 * Command screening (kodo doc/COMMAND_SCREENING.md): the shapes the server
 * sends about confined runs and the security expert, their parsers, and every
 * sentence the UI builds from them. No `vscode` and no preact, so the
 * extension host, both webviews and the unit tests share this one copy.
 *
 * Paths, hosts and program names here were chosen by the command that ran, so
 * they are shown as plain text on one line and never rendered as Markdown.
 */

/** Where one screened command is right now. */
export type ScreeningStage = 'review' | 'confined_run' | 'rerun' | 'done';

/** The call being screened and its stage; `null` elsewhere when there is none. */
export interface ActiveScreening {
  toolCallId: string;
  stage: ScreeningStage;
}

/** Whether screening is in effect for a session, and why not when it isn't. */
export interface ScreeningInfo {
  available: boolean;
  reason: string;
}

/** One action the sandbox blocked. */
export interface BlockedAction {
  source: string;
  operation: string;
  target: string;
  program: string;
}

/** One permission for a rerun. */
export interface ScreeningGrant {
  kind: string;
  target: string;
}

/** The `screening` field of a `prompt.permission` request. */
export interface PermissionScreening {
  stage: 'before_run' | 'after_run' | 'run_limit';
  explanation: string;
  blocked: BlockedAction[];
  grants: ScreeningGrant[];
  /** The blocked list may be missing entries. */
  incomplete: boolean;
  /** How often the command already ran in the sandbox. */
  runs: number;
}

export interface ScreeningRuleOffer {
  executable: string;
  subcommand: string;
}

/** One decision of the security expert, live or replayed from history. */
export interface SecurityReview {
  toolCallId: string;
  command: string;
  stage: 'before_run' | 'after_run';
  verdict: 'allow' | 'ask' | 'deny';
  explanation: string;
  blocked: BlockedAction[];
  grants: ScreeningGrant[];
  /** The user's own words the expert relied on. */
  permission: { source: string; quote: string; path: string } | null;
  /** The security note the expert wrote. */
  note: { name: string; text: string } | null;
  parts: { reason: string; ruleOffer: ScreeningRuleOffer | null }[];
}

/** The `command_screening` setting, plus what this machine can do. */
export interface CommandScreeningSettings {
  enabled: boolean;
  available: boolean;
  reason: string;
}

export const DEFAULT_COMMAND_SCREENING: CommandScreeningSettings = { enabled: true, available: true, reason: '' };

// ---------------------------------------------------------------------------
// Parsing
// ---------------------------------------------------------------------------

function record(raw: unknown): Record<string, unknown> | null {
  return raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
}

function records(raw: unknown): Record<string, unknown>[] {
  return (Array.isArray(raw) ? raw : []).map(record).filter((r): r is Record<string, unknown> => r !== null);
}

function parseBlocked(raw: unknown): BlockedAction[] {
  return records(raw).map((b) => ({
    source: String(b.source ?? ''),
    operation: String(b.operation ?? ''),
    target: String(b.target ?? ''),
    program: String(b.program ?? ''),
  }));
}

function parseGrants(raw: unknown): ScreeningGrant[] {
  return records(raw).map((g) => ({ kind: String(g.kind ?? ''), target: String(g.target ?? '') }));
}

export function parseScreeningStage(raw: unknown): ScreeningStage | null {
  return raw === 'review' || raw === 'confined_run' || raw === 'rerun' || raw === 'done' ? raw : null;
}

/** `state.screening`; `null` from a server that doesn't send it. */
export function parseScreeningInfo(raw: unknown): ScreeningInfo | null {
  const info = record(raw);
  return info === null ? null : { available: info.available === true, reason: String(info.reason ?? '') };
}

/** `state.screening_active`, or this module's own {@link ActiveScreening}
 *  coming back over `postMessage`. A finished screening reads as `null`. */
export function parseActiveScreening(raw: unknown): ActiveScreening | null {
  const active = record(raw);
  const toolCallId = String(active?.tool_call_id ?? active?.toolCallId ?? '');
  const stage = parseScreeningStage(active?.stage);
  return toolCallId === '' || stage === null || stage === 'done' ? null : { toolCallId, stage };
}

/** The `screening` field of `prompt.permission`; `null` for an ordinary prompt. */
export function parsePermissionScreening(raw: unknown): PermissionScreening | null {
  const screening = record(raw);
  const stage = screening?.stage;
  if (screening === null || (stage !== 'before_run' && stage !== 'after_run' && stage !== 'run_limit')) {
    return null;
  }
  return {
    stage,
    explanation: String(screening.explanation ?? ''),
    blocked: parseBlocked(screening.blocked),
    grants: parseGrants(screening.grants),
    incomplete: screening.incomplete === true,
    runs: typeof screening.runs === 'number' ? screening.runs : 0,
  };
}

/** A `security.review` event, a `security_review` history entry, or a
 *  {@link SecurityReview} coming back over `postMessage`. */
export function parseSecurityReview(raw: Record<string, unknown>): SecurityReview {
  const permission = record(raw.permission);
  const note = record(raw.note);
  return {
    toolCallId: String(raw.tool_call_id ?? raw.toolCallId ?? ''),
    command: String(raw.command ?? ''),
    stage: raw.stage === 'after_run' ? 'after_run' : 'before_run',
    verdict: raw.verdict === 'allow' || raw.verdict === 'deny' ? raw.verdict : 'ask',
    explanation: String(raw.explanation ?? ''),
    blocked: parseBlocked(raw.blocked),
    grants: parseGrants(raw.grants),
    permission:
      permission === null
        ? null
        : {
            source: String(permission.source ?? ''),
            quote: String(permission.quote ?? ''),
            path: String(permission.path ?? ''),
          },
    note: note === null ? null : { name: String(note.name ?? ''), text: String(note.text ?? '') },
    // Mapped one to one, never filtered: `security.add_rule` names a part by
    // its index.
    parts: (Array.isArray(raw.parts) ? raw.parts : []).map((rawPart) => {
      const part = record(rawPart);
      const offer = record(part?.rule_offer ?? part?.ruleOffer);
      return {
        reason: String(part?.reason ?? ''),
        ruleOffer:
          offer === null
            ? null
            : { executable: String(offer.executable ?? ''), subcommand: String(offer.subcommand ?? '') },
      };
    }),
  };
}

/** A `command_screening.get.ack` / `.set.ack` payload. */
export function parseCommandScreening(raw: Record<string, unknown>): CommandScreeningSettings {
  return {
    enabled: raw.enabled !== false,
    available: raw.available !== false,
    reason: typeof raw.reason === 'string' ? raw.reason : '',
  };
}

// ---------------------------------------------------------------------------
// Sentences
// ---------------------------------------------------------------------------

/** A target as one line, so that it cannot fake a second list entry. */
function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function connectTo(target: string): string {
  if (target === '') {
    return 'use the network';
  }
  const port = /^(?:\*?:)?(\d+)$/.exec(target);
  if (port !== null) {
    return `connect to port ${port[1]}`;
  }
  return target.startsWith('/') ? `use the socket ${target}` : `connect to ${target}`;
}

/** What the command tried, as the end of "This command tried to: …". */
export function blockedSentence(action: BlockedAction): string {
  const target = oneLine(action.target);
  const program = oneLine(action.program);
  const using = program === '' ? '' : ` using ${program}`;
  // The `output` source is a guess from text the command itself printed.
  const guessed = action.source === 'output';
  const guess = guessed ? " (a guess from the command's output)" : '';
  const file = guessed ? guess : ' (blocked by the sandbox)';
  switch (action.operation) {
    case 'file_write':
      return `write to ${target || 'a file'}${using}${file}`;
    case 'file_read':
      return `read ${target || 'a file'}${using}${file}`;
    case 'network':
      return `${connectTo(target)}${using}${guess}`;
    case 'name_lookup':
      return `look up ${target === '' ? 'a host name' : `the host name ${target}`}${using}${guess}`;
    case 'signal':
      return `send a signal to another process${target === '' ? '' : ` (${target})`}${using}${guess}`;
    default:
      return `do something else the sandbox blocks${target === '' ? '' : `: ${target}`}${using}${guess}`;
  }
}

/** What a grant permits, as the end of "Allowing lets it: …". */
export function grantSentence(grant: ScreeningGrant): string {
  const target = oneLine(grant.target);
  switch (grant.kind) {
    case 'write_path':
      return `write to ${target}`;
    case 'read_path':
      return `read ${target}`;
    case 'host':
      return `connect to ${target}`;
    case 'local_host':
      return `connect to ${target}, on this machine or your local network`;
    case 'socket':
      return `use the socket ${target}`;
    case 'network':
      return 'use the whole network';
    case 'unconfined':
      return 'run without the sandbox';
    default:
      return oneLine(`${grant.kind} ${target}`);
  }
}

/** The sentences without repeats: two programs of one command often ask for
 *  the same thing. */
export function uniqueSentences(sentences: string[]): string[] {
  return [...new Set(sentences)];
}

/** The tool card's line for a stage; `''` when there is nothing to show. */
export function stageLine(stage: ScreeningStage): string {
  switch (stage) {
    case 'confined_run':
      return 'Running in the sandbox';
    case 'rerun':
      return 'Running again in the sandbox';
    case 'review':
      return "Kōdo's security expert, an AI agent, is checking this command";
    case 'done':
      return '';
  }
}

/** What the permission panel says about the runs so far; `''` when the
 *  command has not run. */
export function runsSentence(screening: PermissionScreening): string {
  const { stage, runs } = screening;
  if (stage === 'before_run') {
    return 'This command has not run yet. If you allow it, it runs without the sandbox.';
  }
  const already =
    runs > 1
      ? `This command already ran ${runs === 2 ? 'twice' : `${runs} times`} in the sandbox and stopped at a blocked step each time.`
      : 'This command already ran once in the sandbox and stopped at the blocked step.';
  if (offersConfinedRerun(screening)) {
    return `${already} Either choice runs it again from the start.`;
  }
  return stage === 'run_limit'
    ? `${already} Kōdo does not try it in the sandbox again. Running it without the sandbox starts it again from the beginning.`
    : `${already} Running it without the sandbox starts it again from the beginning.`;
}

/** Whether "Allow and run again" can do anything: a rerun with no wider access
 *  would stop at the same blocked step. */
function offersConfinedRerun(screening: PermissionScreening): boolean {
  return screening.stage === 'after_run' && screening.grants.length > 0;
}

export type PermissionAction = 'allow' | 'allow_unconfined' | 'deny';

export interface PermissionChoice {
  action: PermissionAction;
  label: string;
}

/** The buttons of the permission panel, in order. */
export function permissionChoices(screening: PermissionScreening | null): PermissionChoice[] {
  const deny: PermissionChoice = { action: 'deny', label: 'Deny' };
  if (screening === null || screening.stage === 'before_run') {
    return [{ action: 'allow', label: 'Allow' }, deny];
  }
  const unconfined: PermissionChoice = { action: 'allow_unconfined', label: 'Run without the sandbox' };
  return offersConfinedRerun(screening)
    ? [{ action: 'allow', label: 'Allow and run again' }, unconfined, deny]
    : [unconfined, deny];
}

/** Whether the panel's "always allow" choices say "without the sandbox": after
 *  a confined run they permit more than this prompt's Allow does. */
export function ruleLeavesSandbox(screening: PermissionScreening | null): boolean {
  return screening !== null && screening.stage !== 'before_run';
}

/** What the expert decided, as the text after "Security expert:". */
export function reviewHeadline(review: SecurityReview): string {
  switch (review.verdict) {
    case 'allow': {
      const grants = uniqueSentences(review.grants.map(grantSentence));
      if (grants.length > 2) {
        return `allowed this command to do ${grants.length} things outside the sandbox's limits.`;
      }
      if (grants.length > 0) {
        return `allowed this command to ${grants.join(' and to ')}.`;
      }
      return review.stage === 'before_run'
        ? 'allowed this command to run.'
        : 'accepted the result of this command and gave it no further access.';
    }
    case 'ask':
      return 'left this command for you to decide.';
    case 'deny':
      return review.stage === 'before_run'
        ? 'denied this command. It did not run.'
        : 'denied this command after its run in the sandbox.';
  }
}

const PERMISSION_SOURCE: Record<string, string> = {
  prompt: 'your prompt',
  kodo_md_global: '~/.kodo/kodo.md',
  kodo_md_project: "this project's kodo.md",
  note: 'a security note',
};

/** Where a quoted permission comes from, in words. */
export function permissionSourceText(source: string): string {
  return PERMISSION_SOURCE[source] ?? source;
}

/** What is in effect for commands while Autonomous locks Tool Control; `''`
 *  while the server has not said. */
export function autonomousScreeningText(info: ScreeningInfo | null): string {
  if (info === null) {
    return '';
  }
  if (info.available) {
    return (
      'Autonomous: commands that Kōdo would otherwise ask about run in a sandbox. ' +
      "Kōdo's security expert, an AI agent, decides whether such a command may do what the sandbox blocked. " +
      'You are not asked.'
    );
  }
  // The machine is not the only possible cause: the setting can be off, or the
  // workspace can be the home folder. So the server's reason comes first.
  return info.reason === ''
    ? 'This machine has no sandbox, so in Autonomous mode commands run without any check.'
    : `${info.reason} In Autonomous mode commands run without any check.`;
}
