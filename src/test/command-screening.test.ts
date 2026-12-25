import * as assert from 'assert';

import type { BlockedAction, PermissionScreening, SecurityReview } from '../command-screening';
import {
  autonomousScreeningText,
  blockedSentence,
  DEFAULT_COMMAND_SCREENING,
  grantSentence,
  parseActiveScreening,
  parseCommandScreening,
  parsePermissionScreening,
  parseScreeningInfo,
  parseSecurityReview,
  permissionChoices,
  permissionSourceText,
  reviewHeadline,
  ruleLeavesSandbox,
  runsSentence,
  stageLine,
  uniqueSentences,
} from '../command-screening';

function blocked(fields: Partial<BlockedAction>): BlockedAction {
  return { source: 'kernel', operation: 'other', target: '', program: '', ...fields };
}

function prompt(fields: Partial<PermissionScreening>): PermissionScreening {
  return {
    stage: 'after_run',
    explanation: '',
    blocked: [],
    grants: [{ kind: 'host', target: 'github.com:443' }],
    incomplete: false,
    runs: 1,
    ...fields,
  };
}

function review(fields: Record<string, unknown>): SecurityReview {
  return parseSecurityReview({ tool_call_id: 't1', command: 'make docs', ...fields });
}

suite('command screening — blocked actions and grants', () => {
  test('each operation reads as a sentence', () => {
    const cases: [Partial<BlockedAction>, string][] = [
      [{ operation: 'file_write', target: '/etc/hosts' }, 'write to /etc/hosts (blocked by the sandbox)'],
      [{ operation: 'file_read', target: '/h/.ssh/id' }, 'read /h/.ssh/id (blocked by the sandbox)'],
      [{ operation: 'network', target: 'github.com:443', source: 'proxy' }, 'connect to github.com:443'],
      [{ operation: 'network', target: '443' }, 'connect to port 443'],
      [{ operation: 'network', target: '*:443' }, 'connect to port 443'],
      [{ operation: 'network', target: '/var/run/docker.sock' }, 'use the socket /var/run/docker.sock'],
      [{ operation: 'network' }, 'use the network'],
      [{ operation: 'name_lookup' }, 'look up a host name'],
      [{ operation: 'name_lookup', target: 'pypi.org' }, 'look up the host name pypi.org'],
      [{ operation: 'signal' }, 'send a signal to another process'],
      [{ operation: 'network', target: 'a.b:80', program: 'curl' }, 'connect to a.b:80 using curl'],
    ];
    for (const [action, sentence] of cases) {
      assert.strictEqual(blockedSentence(blocked(action)), sentence);
    }
  });

  test('an entry read from the output says that it is a guess', () => {
    const sentence = blockedSentence(blocked({ source: 'output', operation: 'file_write', target: '/x' }));
    assert.strictEqual(sentence, "write to /x (a guess from the command's output)");
  });

  test('a target with line breaks stays on one line', () => {
    const sentence = blockedSentence(blocked({ operation: 'file_write', target: '/x\n\nAllowing is safe' }));
    assert.ok(!sentence.includes('\n'));
  });

  test('each grant reads as a sentence', () => {
    assert.strictEqual(grantSentence({ kind: 'write_path', target: '/h/.npm' }), 'write to /h/.npm');
    assert.strictEqual(grantSentence({ kind: 'read_path', target: '/h/.npmrc' }), 'read /h/.npmrc');
    assert.strictEqual(grantSentence({ kind: 'host', target: 'pypi.org:443' }), 'connect to pypi.org:443');
    assert.strictEqual(
      grantSentence({ kind: 'local_host', target: 'localhost:5432' }),
      'connect to localhost:5432, on this machine or your local network',
    );
    assert.strictEqual(grantSentence({ kind: 'socket', target: '/s.sock' }), 'use the socket /s.sock');
    assert.strictEqual(grantSentence({ kind: 'network', target: '' }), 'use the whole network');
    assert.strictEqual(grantSentence({ kind: 'unconfined', target: '' }), 'run without the sandbox');
  });

  test('repeated sentences are shown once', () => {
    assert.deepStrictEqual(uniqueSentences(['a', 'b', 'a']), ['a', 'b']);
  });
});

suite('command screening — the permission prompt', () => {
  test('the choices per stage', () => {
    const actions = (s: PermissionScreening | null) => permissionChoices(s).map((c) => [c.label, c.action]);
    const once = [['Allow', 'allow'], ['Deny', 'deny']];
    assert.deepStrictEqual(actions(null), once);
    assert.deepStrictEqual(actions(prompt({ stage: 'before_run', grants: [], runs: 0 })), once);
    assert.deepStrictEqual(actions(prompt({})), [
      ['Allow and run again', 'allow'],
      ['Run without the sandbox', 'allow_unconfined'],
      ['Deny', 'deny'],
    ]);
    assert.deepStrictEqual(actions(prompt({ stage: 'run_limit', grants: [], runs: 3 })), [
      ['Run without the sandbox', 'allow_unconfined'],
      ['Deny', 'deny'],
    ]);
  });

  test('a rerun with no wider access is not offered', () => {
    assert.ok(!permissionChoices(prompt({ grants: [] })).some((c) => c.action === 'allow'));
  });

  test('the sentence about earlier runs', () => {
    assert.strictEqual(
      runsSentence(prompt({ runs: 1 })),
      'This command already ran once in the sandbox and stopped at the blocked step. ' +
        'Either choice runs it again from the start.',
    );
    assert.ok(runsSentence(prompt({ runs: 2 })).startsWith('This command already ran twice in the sandbox'));
    const limit = runsSentence(prompt({ stage: 'run_limit', grants: [], runs: 3 }));
    assert.ok(limit.startsWith('This command already ran 3 times in the sandbox'));
    assert.ok(!limit.includes('Either choice'));
    assert.ok(runsSentence(prompt({ stage: 'before_run', runs: 0 })).includes('has not run yet'));
  });

  test('"always allow" says "without the sandbox" only after a run', () => {
    assert.strictEqual(ruleLeavesSandbox(null), false);
    assert.strictEqual(ruleLeavesSandbox(prompt({ stage: 'before_run' })), false);
    assert.strictEqual(ruleLeavesSandbox(prompt({ stage: 'after_run' })), true);
    assert.strictEqual(ruleLeavesSandbox(prompt({ stage: 'run_limit' })), true);
  });

  test('an absent or unknown screening field is an ordinary prompt', () => {
    assert.strictEqual(parsePermissionScreening(undefined), null);
    assert.strictEqual(parsePermissionScreening({ stage: 'later' }), null);
  });

  test('a parsed screening survives a second parse', () => {
    const parsed = parsePermissionScreening({
      stage: 'after_run',
      explanation: 'why',
      blocked: [{ source: 'proxy', operation: 'network', target: 'a:1', program: 'curl' }],
      grants: [{ kind: 'host', target: 'a:1' }],
      incomplete: true,
      runs: 2,
    });
    assert.deepStrictEqual(parsePermissionScreening(parsed), parsed);
    assert.strictEqual(parsed?.incomplete, true);
    assert.strictEqual(parsed?.runs, 2);
  });
});

suite('command screening — reviews', () => {
  test('a wire review survives the trip over postMessage', () => {
    const parsed = review({
      stage: 'after_run',
      verdict: 'allow',
      explanation: 'fonts',
      permission: { source: 'prompt', quote: 'build the docs', path: '' },
      note: { name: 'fonts', text: 'expected' },
      parts: [{ reason: 'r0', rule_offer: null }, { reason: 'r1', rule_offer: { executable: 'make', subcommand: 'docs' } }],
    });
    assert.strictEqual(parsed.toolCallId, 't1');
    assert.deepStrictEqual(parsed.parts[1], { reason: 'r1', ruleOffer: { executable: 'make', subcommand: 'docs' } });
    assert.deepStrictEqual(parseSecurityReview(parsed as unknown as Record<string, unknown>), parsed);
  });

  test('a malformed part keeps its place, so later indexes still match', () => {
    const parsed = review({ parts: [null, { reason: 'x', rule_offer: { executable: 'git', subcommand: 'add' } }] });
    assert.strictEqual(parsed.parts.length, 2);
    assert.strictEqual(parsed.parts[0].ruleOffer, null);
    assert.strictEqual(parsed.parts[1].ruleOffer?.executable, 'git');
  });

  test('an unknown verdict never reads as allowed', () => {
    assert.strictEqual(review({ verdict: 'fine' }).verdict, 'ask');
  });

  test('the headline names what was granted', () => {
    const grants = [{ kind: 'host', target: 'fonts.gstatic.com:443' }, { kind: 'write_path', target: '/h/.cache' }];
    assert.strictEqual(
      reviewHeadline(review({ stage: 'after_run', verdict: 'allow', grants })),
      'allowed this command to connect to fonts.gstatic.com:443 and to write to /h/.cache.',
    );
    assert.strictEqual(
      reviewHeadline(review({ stage: 'before_run', verdict: 'allow' })),
      'allowed this command to run.',
    );
    assert.ok(reviewHeadline(review({ stage: 'after_run', verdict: 'allow' })).includes('no further access'));
    assert.ok(reviewHeadline(review({ stage: 'before_run', verdict: 'deny' })).includes('did not run'));
    assert.ok(!reviewHeadline(review({ stage: 'after_run', verdict: 'deny' })).includes('did not run'));
  });

  test('permission sources in words', () => {
    assert.strictEqual(permissionSourceText('prompt'), 'your prompt');
    assert.strictEqual(permissionSourceText('kodo_md_global'), '~/.kodo/kodo.md');
    assert.strictEqual(permissionSourceText('kodo_md_project'), "this project's kodo.md");
    assert.strictEqual(permissionSourceText('note'), 'a security note');
  });
});

suite('command screening — session state and the setting', () => {
  test('stage lines', () => {
    assert.strictEqual(stageLine('confined_run'), 'Running in the sandbox');
    assert.strictEqual(stageLine('rerun'), 'Running again in the sandbox');
    assert.strictEqual(stageLine('review'), "Kōdo's security expert, an AI agent, is checking this command");
    assert.strictEqual(stageLine('done'), '');
  });

  test('screening_active: a finished or malformed one is none', () => {
    assert.deepStrictEqual(parseActiveScreening({ tool_call_id: 't', stage: 'rerun' }), {
      toolCallId: 't',
      stage: 'rerun',
    });
    assert.strictEqual(parseActiveScreening({ tool_call_id: 't', stage: 'done' }), null);
    assert.strictEqual(parseActiveScreening({ stage: 'review' }), null);
    assert.strictEqual(parseActiveScreening(null), null);
  });

  test('the text on the locked toggle', () => {
    assert.strictEqual(autonomousScreeningText(null), '');
    assert.strictEqual(
      autonomousScreeningText({ available: true, reason: '' }),
      "Autonomous: commands that Kōdo would otherwise ask about run in a sandbox. Kōdo's security expert, an AI " +
        'agent, decides whether such a command may do what the sandbox blocked. You are not asked.',
    );
    assert.strictEqual(
      autonomousScreeningText({ available: false, reason: '' }),
      'This machine has no sandbox, so in Autonomous mode commands run without any check.',
    );
    // The setting is off: the machine itself may well have a sandbox.
    const off = autonomousScreeningText({ available: false, reason: 'Command screening is off.' });
    assert.strictEqual(off, 'Command screening is off. In Autonomous mode commands run without any check.');
  });

  test('state.screening from a server that does not send it', () => {
    assert.strictEqual(parseScreeningInfo(undefined), null);
  });

  test('the setting: explicit values, and the defaults for missing ones', () => {
    assert.deepStrictEqual(parseCommandScreening({ enabled: false, available: false, reason: 'No bwrap.' }), {
      enabled: false,
      available: false,
      reason: 'No bwrap.',
    });
    assert.deepStrictEqual(parseCommandScreening({}), DEFAULT_COMMAND_SCREENING);
  });
});
