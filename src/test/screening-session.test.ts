import * as assert from 'assert';

import type { Envelope } from '../envelope';
import { PromptGateManager } from '../session/prompt-gate-manager';
import { ScreeningController } from '../session/screening-controller';
import { initial, reducer } from '../webview/reducer';
import type { Action, SessionEntry, State } from '../webview/types';

type Message = Record<string, unknown>;

function event(type: string, payload: Message): Envelope {
  return { kind: 'event', id: 'e', payload: { type, ...payload } };
}

// ---------------------------------------------------------------------------
// Host side
// ---------------------------------------------------------------------------

suite('ScreeningController', () => {
  function harness(): { screening: ScreeningController; posted: Message[]; sent: Envelope[] } {
    const posted: Message[] = [];
    const sent: Envelope[] = [];
    const screening = new ScreeningController((m) => posted.push(m), (e) => sent.push(e));
    screening.setConnected(true);
    return { screening, posted, sent };
  }

  function deliver(screening: ScreeningController, env: Envelope): boolean {
    return screening.handleEnvelope(env, String(env.payload.type ?? ''));
  }

  function rehydrated(screening: ScreeningController, posted: Message[]): Message {
    screening.rehydrate();
    return posted[posted.length - 1];
  }

  test('a reloaded webview gets the availability and the running stage', () => {
    const { screening, posted } = harness();
    screening.applyState({
      screening: { available: true, reason: '' },
      screening_active: { tool_call_id: 't1', stage: 'confined_run' },
    });
    deliver(screening, event('security.screening', { tool_call_id: 't1', stage: 'review' }));
    assert.deepStrictEqual(rehydrated(screening, posted), {
      type: 'screening_state',
      info: { available: true, reason: '' },
      active: { toolCallId: 't1', stage: 'review' },
    });
  });

  test('done clears the stage of its own call only', () => {
    const { screening, posted } = harness();
    deliver(screening, event('security.screening', { tool_call_id: 't2', stage: 'rerun' }));
    deliver(screening, event('security.screening', { tool_call_id: 't1', stage: 'done' }));
    assert.deepStrictEqual(rehydrated(screening, posted).active, { toolCallId: 't2', stage: 'rerun' });
    deliver(screening, event('security.screening', { tool_call_id: 't2', stage: 'done' }));
    assert.strictEqual(rehydrated(screening, posted).active, null);
  });

  test('a state event without the screening fields changes nothing', () => {
    const { screening, posted } = harness();
    screening.applyState({ screening: { available: false, reason: 'No bwrap.' }, screening_active: null });
    screening.applyState({ phase: 'running' });
    assert.deepStrictEqual(rehydrated(screening, posted).info, { available: false, reason: 'No bwrap.' });
  });

  test('a rule choice names the call and the part, and success is reported', () => {
    const { screening, posted, sent } = harness();
    screening.addRule({ toolCallId: 't1', part: 1, scope: 'global' });
    assert.deepStrictEqual(sent[0].payload, {
      type: 'security.add_rule',
      tool_call_id: 't1',
      part: 1,
      scope: 'global',
    });
    const handled = deliver(screening, {
      kind: 'response',
      id: 'r',
      correlation_id: sent[0].id,
      payload: { type: 'security.add_rule.ack', ok: true },
    });
    assert.ok(handled);
    assert.deepStrictEqual(posted, [
      { type: 'security_rule_result', toolCallId: 't1', part: 1, scope: 'global', error: '' },
    ]);
  });

  test('a refused rule carries the reason of the server', () => {
    const { screening, posted, sent } = harness();
    screening.addRule({ toolCallId: 't1', part: 0, scope: 'session' });
    deliver(screening, {
      kind: 'response',
      id: 'r',
      correlation_id: sent[0].id,
      payload: { type: 'security.add_rule.ack', ok: false, error: 'No such review.' },
    });
    assert.strictEqual(posted[0].error, 'No such review.');
  });

  test('a lost connection answers every open rule request', () => {
    const { screening, posted, sent } = harness();
    screening.addRule({ toolCallId: 't1', part: 0, scope: 'session' });
    screening.setConnected(false);
    assert.notStrictEqual(posted[0].error, '');
    screening.addRule({ toolCallId: 't1', part: 0, scope: 'session' });
    assert.strictEqual(sent.length, 1);
    assert.strictEqual(posted.length, 2);
  });

  test('other envelopes are left to the caller', () => {
    const { screening } = harness();
    assert.strictEqual(deliver(screening, event('security.rule_added', {})), false);
    const stray: Envelope = { kind: 'response', id: 'r', correlation_id: 'x', payload: { type: 'pong' } };
    assert.strictEqual(deliver(screening, stray), false);
  });
});

suite('PromptGateManager — command screening', () => {
  function requested(screening: unknown): { gates: PromptGateManager; posted: Message[] } {
    const posted: Message[] = [];
    const gates = new PromptGateManager((m) => posted.push(m));
    gates.handlePermission({
      kind: 'request',
      id: 'q1',
      payload: { type: 'prompt.permission', tool_call_id: 't1', parts: [{ reason: 'r', rule_offer: null }], screening },
    });
    return { gates, posted };
  }

  test('the screening field reaches the webview, also after a reload', () => {
    const { gates, posted } = requested({ stage: 'run_limit', runs: 3 });
    gates.rehydrate();
    assert.strictEqual(posted.length, 2);
    for (const msg of posted) {
      assert.deepStrictEqual(msg.screening, {
        stage: 'run_limit', explanation: '', blocked: [], grants: [], incomplete: false, runs: 3,
      });
    }
  });

  test('an ordinary prompt has none', () => {
    assert.strictEqual(requested(undefined).posted[0].screening, null);
  });

  test('every action goes out as given, together with the remembered scopes', () => {
    for (const action of ['allow', 'allow_unconfined', 'deny']) {
      const { gates } = requested({ stage: 'after_run' });
      const sent: Envelope[] = [];
      gates.respondPermission({ requestId: 'q1', action, feedback: '', remember: ['global'] }, (e) => sent.push(e));
      assert.strictEqual(sent[0].correlation_id, 'q1');
      assert.strictEqual(sent[0].payload.action, action);
      assert.deepStrictEqual(sent[0].payload.remember, ['global']);
    }
  });
});

// ---------------------------------------------------------------------------
// Webview side
// ---------------------------------------------------------------------------

suite('reducer — command screening', () => {
  function run(actions: Action[], from: State = initial): State {
    return actions.reduce(reducer, from);
  }

  const call: Action = {
    type: 'tool_call', toolName: 'run_command', description: '', toolCallId: 't1', timeoutSeconds: 60,
  };
  const started: Action = { type: 'tool_call_in_progress', toolCallId: 't1' };
  const request: Action = {
    type: 'permission_request', requestId: 'q', toolCallId: 't1', toolName: 'run_command', externalName: '',
    risk: '', intent: '', reason: '', params: [], recovered: false, parts: [], screening: null,
  };

  function startedAt(state: State): number | null {
    const entry = state.session.find((e) => e.type === 'tool_call');
    assert.ok(entry?.type === 'tool_call');
    return entry.startedAt;
  }

  function reviewWire(fields: Message = {}): Message {
    return {
      type: 'security_review', tool_call_id: 't1', command: 'git add a && git commit', stage: 'before_run',
      verdict: 'allow', explanation: '', blocked: [], grants: [], permission: null, note: null,
      parts: [
        { reason: 'r0', rule_offer: { executable: 'git', subcommand: 'add' } },
        { reason: 'r1', rule_offer: { executable: 'git', subcommand: 'commit' } },
      ],
      ...fields,
    };
  }

  function rules(state: State): (string | null)[][] {
    return state.session
      .filter((e): e is Extract<SessionEntry, { type: 'security_review' }> => e.type === 'security_review')
      .map((e) => e.rules.map((r) => (r.status === 'added' ? r.scope : r.error || r.status)));
  }

  function replay(entries: Message[]): State {
    return run([{ type: 'session_history', entries, subsessions: {} }]);
  }

  test('the timeout bar runs during a confined run and stops for a review', () => {
    const running = run([call, { type: 'security_screening', toolCallId: 't1', stage: 'confined_run' }, started]);
    assert.notStrictEqual(startedAt(running), null);
    assert.deepStrictEqual(running.activeScreening, { toolCallId: 't1', stage: 'confined_run' });

    const reviewing = run([{ type: 'security_screening', toolCallId: 't1', stage: 'review' }], running);
    assert.strictEqual(startedAt(reviewing), null);

    const again = run([{ type: 'security_screening', toolCallId: 't1', stage: 'rerun' }, started], reviewing);
    assert.notStrictEqual(startedAt(again), null);

    const done = run([{ type: 'security_screening', toolCallId: 't1', stage: 'done' }], again);
    assert.strictEqual(startedAt(done), null);
    assert.strictEqual(done.activeScreening, null);
  });

  test('a prompt for the call stops the bar and the stage line, one for another call does not', () => {
    const running = run([call, { type: 'security_screening', toolCallId: 't1', stage: 'confined_run' }, started]);
    const asked = run([request], running);
    assert.strictEqual(startedAt(asked), null);
    assert.strictEqual(asked.activeScreening, null);

    const other = run([{ ...request, toolCallId: 't9' } as Action], running);
    assert.notStrictEqual(startedAt(other), null);
    assert.notStrictEqual(other.activeScreening, null);
  });

  test('a state snapshot does not bring the stage line back over an open prompt', () => {
    const active = { toolCallId: 't1', stage: 'review' } as const;
    const info = { available: true, reason: '' };
    const asked = run([call, request, { type: 'screening_state', info, active }]);
    assert.strictEqual(asked.activeScreening, null);
    assert.deepStrictEqual(asked.screening, info);
    const reloaded = run([{ type: 'screening_state', info, active }]);
    assert.deepStrictEqual(reloaded.activeScreening, active);
  });

  test('the result of the call and a Stop both end the stage', () => {
    const running = run([call, { type: 'security_screening', toolCallId: 't1', stage: 'rerun' }]);
    const detail: Action = {
      type: 'tool_call_detail', toolCallId: 't1', rows: [], detailFile: null, schemaCompliance: null,
      success: true, diff: null, checkpoint: null,
    };
    assert.strictEqual(run([detail], running).activeScreening, null);
    assert.strictEqual(run([{ type: 'interrupted' }], running).activeScreening, null);
  });

  test('history replays a review with its choices on offer', () => {
    const state = replay([reviewWire({ grants: [{ kind: 'host', target: 'a:1' }] })]);
    const entry = state.session[0];
    assert.ok(entry.type === 'security_review');
    assert.strictEqual(entry.review.toolCallId, 't1');
    assert.deepStrictEqual(entry.review.grants, [{ kind: 'host', target: 'a:1' }]);
    assert.deepStrictEqual(rules(state), [['offered', 'offered']]);
  });

  test('a rule goes from offered to pending to added, and a failure offers it again', () => {
    const offered = replay([reviewWire()]);
    const target = { toolCallId: 't1', part: 1, scope: 'session' } as const;
    const pending = run([{ type: 'security_rule_requested', ...target }], offered);
    assert.deepStrictEqual(rules(pending), [['offered', 'pending']]);
    const failed = run([{ type: 'security_rule_result', ...target, error: 'nope' }], pending);
    assert.deepStrictEqual(rules(failed), [['offered', 'nope']]);
    const added = run([{ type: 'security_rule_result', ...target, error: '' }], pending);
    assert.deepStrictEqual(rules(added), [['offered', 'session']]);
    const again = run([{ type: 'security_rule_requested', ...target }], added);
    assert.deepStrictEqual(rules(again), [['offered', 'session']]);
  });

  test('a rule added in the feed closes the same choice above it, live and replayed', () => {
    const added = { type: 'security_rule_added', scope: 'global', executable: 'git', subcommand: 'add' };
    const live = run(
      [{ type: 'security_rule_added', scope: 'global', offer: { executable: 'git', subcommand: 'add' } }],
      replay([reviewWire()]),
    );
    assert.deepStrictEqual(rules(live), [['global', 'offered']]);
    // A later review that offers it again means the rule is gone.
    const replayed = replay([reviewWire(), added, reviewWire({ tool_call_id: 't2' })]);
    assert.deepStrictEqual(rules(replayed), [['global', 'offered'], ['offered', 'offered']]);
    assert.strictEqual(replayed.session.length, 3);
  });
});
