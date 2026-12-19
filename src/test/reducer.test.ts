import * as assert from 'assert';

import { reducer, initial } from '../webview/reducer';
import { groupSessionEntries } from '../webview/groupSubsessions';
import type { State } from '../webview/types';

// The mid-stream cyclic-thinking detector (doc/STUCK_DETECTION.md §2.7) --
// no VS Code window / WS / server needed, reducer.ts only ever imports types
// (erased at compile time), so this runs as pure state-transition logic.
suite('reducer — cyclic-thinking', () => {
  function streamingState(): State {
    return {
      ...initial,
      streamingThinking: 'the same three lines over and over',
      streamingTokens: '',
      thinkingActive: true,
      thinkingStartedAt: 1000,
      awaitingLlm: true,
      streaming: false,
      llmWaiting: null,
    };
  }

  suite('live: nudge, mid-stream source (strike 1)', () => {
    test('commits streamingThinking into a thinking_block and clears the buffers', () => {
      const state = streamingState();

      const next = reducer(state, {
        type: 'nudge',
        uiText: 'reconsidering',
        reasons: ['cyclic_thinking'],
        mode: 'auto',
        source: 'cyclic_thinking',
      });

      assert.strictEqual(next.streamingThinking, '');
      assert.strictEqual(next.streamingTokens, '');
      assert.strictEqual(next.thinkingActive, false);
      assert.strictEqual(next.thinkingStartedAt, null);

      const types = next.session.map((e) => e.type);
      assert.deepStrictEqual(types, ['thinking_block', 'nudge']);
      const notice = next.session[1];
      assert.ok(notice.type === 'nudge');
      assert.strictEqual(notice.uiText, 'reconsidering');
      assert.strictEqual(notice.source, 'cyclic_thinking');
      assert.strictEqual(notice.exclude_from_context, true);
    });

    test('also clears the toolgen buffer (think-in-tool-call/tool-call-cyclic sources)', () => {
      const state: State = {
        ...streamingState(),
        streamingToolgen: 'still generating',
        toolgenActive: true,
        toolgenToolName: 'run_subagent',
        toolgenStartedAt: 2000,
      };

      const next = reducer(state, {
        type: 'nudge',
        uiText: 'stopped a stray <think> tag',
        reasons: ['think_in_tool_call'],
        mode: 'auto',
        source: 'think_in_tool_call',
      });

      assert.strictEqual(next.streamingToolgen, '');
      assert.strictEqual(next.toolgenActive, false);
      assert.strictEqual(next.toolgenToolName, '');
      assert.strictEqual(next.toolgenStartedAt, null);
    });

    test('does NOT clear awaitingLlm/streaming/llmWaiting -- round 2 starts right after', () => {
      // The turn is not ending: _run_agent_turn immediately begins round 2,
      // whose own llm_turn_start will set these correctly. Clearing them
      // here too would just flicker the "awaiting response" indicator.
      const state = streamingState();

      const next = reducer(state, {
        type: 'nudge',
        uiText: 'reconsidering',
        reasons: ['cyclic_thinking'],
        mode: 'auto',
        source: 'cyclic_thinking',
      });

      assert.strictEqual(next.awaitingLlm, state.awaitingLlm);
      assert.strictEqual(next.streaming, state.streaming);
      assert.strictEqual(next.llmWaiting, state.llmWaiting);
    });
  });

  suite('live: nudge, non-mid-stream source (stall / missing_return_result)', () => {
    test('plain-appends without touching any streaming buffer', () => {
      const state = streamingState();

      const next = reducer(state, {
        type: 'nudge',
        uiText: 'continued automatically',
        reasons: ['empty_final_turn'],
        mode: 'auto',
        source: 'stall',
      });

      // Unlike the mid-stream case, streamingThinking is left exactly as-is
      // -- an ordinary stall nudge only ever fires after a round already
      // ended cleanly, so there is nothing live to commit.
      assert.strictEqual(next.streamingThinking, state.streamingThinking);
      assert.deepStrictEqual(
        next.session.map((e) => e.type),
        ['nudge'],
      );
    });
  });

  suite('live: agent_cyclic_thinking_critical (strike 2)', () => {
    test('commits streamingThinking and clears every waiting indicator -- the turn ends here', () => {
      const state: State = {
        ...streamingState(),
        streamingToolgen: 'still generating',
        toolgenActive: true,
        toolgenToolName: 'run_command',
        toolgenStartedAt: 2000,
      };

      const next = reducer(state, {
        type: 'agent_cyclic_thinking_critical',
        message: 'gave up after a second loop',
      });

      assert.strictEqual(next.streamingThinking, '');
      assert.strictEqual(next.streamingTokens, '');
      assert.strictEqual(next.thinkingActive, false);
      assert.strictEqual(next.thinkingStartedAt, null);
      assert.strictEqual(next.awaitingLlm, false);
      assert.strictEqual(next.streaming, false);
      assert.strictEqual(next.llmWaiting, null);
      assert.strictEqual(next.streamingToolgen, '');
      assert.strictEqual(next.toolgenActive, false);
      assert.strictEqual(next.toolgenToolName, '');
      assert.strictEqual(next.toolgenStartedAt, null);

      const types = next.session.map((e) => e.type);
      assert.deepStrictEqual(types, ['thinking_block', 'agent_cyclic_thinking_critical']);
      const critical = next.session[1];
      assert.ok(critical.type === 'agent_cyclic_thinking_critical');
      assert.strictEqual(critical.message, 'gave up after a second loop');
      assert.strictEqual(critical.exclude_from_context, true);
    });
  });

  suite('replay: session_history', () => {
    test('rebuilds both entry types from persisted wire entries', () => {
      const next = reducer(initial, {
        type: 'session_history',
        entries: [
          {
            type: 'nudge',
            uiText: 'reconsidering',
            reasons: ['cyclic_thinking'],
            mode: 'auto',
            source: 'cyclic_thinking',
          },
          { type: 'agent_cyclic_thinking_critical', message: 'gave up after a second loop' },
        ],
        subsessions: {},
      });

      assert.deepStrictEqual(next.session, [
        {
          type: 'nudge',
          uiText: 'reconsidering',
          reasons: ['cyclic_thinking'],
          mode: 'auto',
          source: 'cyclic_thinking',
          exclude_from_context: true,
        },
        {
          type: 'agent_cyclic_thinking_critical',
          message: 'gave up after a second loop',
          exclude_from_context: true,
        },
      ]);
    });
  });
});

// Stopping the agent while a subsession is running must close out the
// collapsible block instead of leaving it open forever: the server now sends
// a subsession_ended event (marked failed) before the state event that
// produces the 'interrupted' action (see kodo's stop()/_abort_active_subsession
// in _subagents.py) -- this only exercises the client's existing reducer/
// grouping logic against that same live-event order, no reducer.ts changes
// were needed for this half of the fix.
suite('reducer + groupSessionEntries -- Stop mid-subsession', () => {
  test('subsession_ended(failed) then interrupted closes the block and places the callout outside it', () => {
    let state = initial;
    state = reducer(state, { type: 'subsession_started', displayName: 'Investigator', task: 'look into it' });
    state = reducer(state, { type: 'token', text: 'partial findings so far' });
    state = reducer(state, {
      type: 'subsession_ended',
      displayName: 'Investigator',
      parentDisplayName: 'Guide',
      failed: true,
    });
    state = reducer(state, { type: 'interrupted' });

    const blocks = groupSessionEntries(state.session);
    assert.strictEqual(blocks.length, 2);

    const [group, callout] = blocks;
    assert.strictEqual(group.kind, 'subsession_group');
    assert.ok(group.kind === 'subsession_group');
    assert.notStrictEqual(group.endEntry, null);
    assert.strictEqual(group.endEntry?.failed, true);
    // The in-flight assistant text streamed inside the subsession stays part
    // of its collapsible block...
    assert.deepStrictEqual(
      group.inner.map((e) => e.type),
      ['assistant_response'],
    );

    // ...while the interrupted callout lands as its own top-level block,
    // outside the (now closed) subsession group.
    assert.strictEqual(callout.kind, 'entry');
    assert.ok(callout.kind === 'entry');
    assert.strictEqual(callout.entry.type, 'interrupted');
  });

  test('a message sent after Stop is a new top-level block, not swallowed into the closed group', () => {
    let state = initial;
    state = reducer(state, { type: 'subsession_started', displayName: 'Investigator', task: 'look into it' });
    state = reducer(state, {
      type: 'subsession_ended',
      displayName: 'Investigator',
      parentDisplayName: 'Guide',
      failed: true,
    });
    state = reducer(state, { type: 'interrupted' });
    state = reducer(state, {
      type: 'prompt_sent',
      text: 'continue',
    });

    const blocks = groupSessionEntries(state.session);
    const last = blocks[blocks.length - 1];
    assert.strictEqual(last.kind, 'entry');
    assert.ok(last.kind === 'entry');
    assert.strictEqual(last.entry.type, 'user_message');
  });
});

// The user-only findings table (kodo doc/GUIDED_DEV_MODE.md) -- the live event
// and the replayed history entry must produce the identical session entry, or
// a reload would render a different table from the one the round produced.
suite('reducer — review findings table', () => {
  const finding = {
    id: 'proj_architect_architecture_md_12',
    kind: 'gap',
    description: 'no requirement covers logout',
    state: 'outstanding',
    reportedBy: 'architect_critic',
    locations: [
      { path: 'proj/specs/architecture.md', firstLine: 12, lastLine: null, excerpt: '## Auth' },
      { path: 'proj/specs/design/AUTH.md', firstLine: 3, lastLine: null, excerpt: '' },
    ],
  };

  const payload = {
    workProductId: 'proj/architect',
    agent: 'architect',
    reviewerName: 'architect_critic',
    iteration: 2,
    maxRounds: 5,
    paths: ['proj/specs/architecture.md'],
    findings: [finding],
  };

  test('a live table is appended with its counter and locations intact', () => {
    const next = reducer(initial, { type: 'review_findings', ...payload });

    assert.strictEqual(next.session.length, 1);
    const entry = next.session[0];
    assert.ok(entry.type === 'review_findings');
    assert.strictEqual(entry.iteration, 2);
    assert.strictEqual(entry.maxRounds, 5);
    assert.strictEqual(entry.workProductId, 'proj/architect');
    // One row per finding: a two-location defect stays a single item.
    assert.strictEqual(entry.findings.length, 1);
    assert.strictEqual(entry.findings[0].locations.length, 2);
    assert.strictEqual(entry.findings[0].locations[0].firstLine, 12);
    // Never fed back to a model.
    assert.strictEqual(entry.exclude_from_context, true);
  });

  test('a replayed table is identical to the live one', () => {
    const live = reducer(initial, { type: 'review_findings', ...payload }).session[0];
    const replayed = reducer(initial, {
      type: 'session_history',
      entries: [{ type: 'review_findings', ...payload }],
      subsessions: {},
    }).session[0];

    assert.deepStrictEqual(replayed, live);
  });

  test('each round leaves its own table, so the backlog can be read as progress', () => {
    const first = reducer(initial, { type: 'review_findings', ...payload });
    const next = reducer(first, {
      type: 'review_findings',
      ...payload,
      iteration: 3,
      findings: [{ ...finding, state: 'fixed' }],
    });

    const tables = next.session.filter((e) => e.type === 'review_findings');
    assert.strictEqual(tables.length, 2);
    assert.ok(tables[1].type === 'review_findings');
    assert.strictEqual(tables[1].iteration, 3);
    assert.strictEqual(tables[1].findings[0].state, 'fixed');
  });

  test('a table groups as a plain feed block, never inside a subsession', () => {
    const state = reducer(initial, { type: 'review_findings', ...payload });
    const blocks = groupSessionEntries(state.session);

    assert.strictEqual(blocks.length, 1);
    assert.strictEqual(blocks[0].kind, 'entry');
  });
});

// The session's work-plan widget (kodo doc/PLANNING.md) -- same live-vs-replayed
// contract as the findings table above: a reload must render the plan exactly as
// each step produced it, not restamped with the plan's state today.
suite('reducer — plan widget', () => {
  const payload = {
    reason: 'step',
    issue: '',
    createdBy: 'planner',
    context: 'the parser lives in src/parse.py',
    tasks: [
      { id: 1, title: 'Extract the parser', status: 'done' },
      { id: 2, title: 'Rewire the CLI', status: 'in_progress' },
      { id: 3, title: 'Migrate the config loader', status: 'not_started' },
    ],
    currentTask: 2,
    complete: false,
    abandoned: false,
    abandonReason: '',
  };

  test('a live plan is appended with its derived statuses intact', () => {
    const next = reducer(initial, { type: 'plan_state', ...payload });

    assert.strictEqual(next.session.length, 1);
    const entry = next.session[0];
    assert.ok(entry.type === 'plan_state');
    assert.deepStrictEqual(
      entry.tasks.map((t) => t.status),
      ['done', 'in_progress', 'not_started'],
    );
    assert.strictEqual(entry.currentTask, 2);
    assert.strictEqual(entry.complete, false);
    assert.strictEqual(entry.createdBy, 'planner');
    // The widget is user-only: the model got the same state from its own tool
    // result, so this must never be fed back as context.
    assert.strictEqual(entry.exclude_from_context, true);
  });

  test('a replayed plan is identical to the live one', () => {
    const live = reducer(initial, { type: 'plan_state', ...payload }).session[0];
    const replayed = reducer(initial, {
      type: 'session_history',
      entries: [{ type: 'plan_state', ...payload }],
      subsessions: {},
    }).session[0];

    assert.deepStrictEqual(replayed, live);
  });

  test('each call leaves its own snapshot, so the plan reads as progress', () => {
    const first = reducer(initial, { type: 'plan_state', ...payload });
    const next = reducer(first, {
      type: 'plan_state',
      ...payload,
      tasks: payload.tasks.map((t) => ({ ...t, status: 'done' })),
      currentTask: null,
      complete: true,
    });

    const widgets = next.session.filter((e) => e.type === 'plan_state');
    assert.strictEqual(widgets.length, 2);
    assert.ok(widgets[1].type === 'plan_state');
    assert.strictEqual(widgets[1].complete, true);
    assert.strictEqual(widgets[1].currentTask, null);
  });

  test('a plan before its first step has nothing in progress and is not complete', () => {
    // The two "no current task" states are distinct: not begun vs. finished.
    // Only `complete` tells them apart, so a reader must never infer one.
    const next = reducer(initial, {
      type: 'plan_state',
      ...payload,
      reason: 'created',
      tasks: payload.tasks.map((t) => ({ ...t, status: 'not_started' })),
      currentTask: null,
      complete: false,
    });

    const entry = next.session[0];
    assert.ok(entry.type === 'plan_state');
    assert.strictEqual(entry.currentTask, null);
    assert.strictEqual(entry.complete, false);
  });

  test('a plan widget groups as a plain feed block, never inside a subsession', () => {
    const state = reducer(initial, { type: 'plan_state', ...payload });
    const blocks = groupSessionEntries(state.session);

    assert.strictEqual(blocks.length, 1);
    assert.strictEqual(blocks[0].kind, 'entry');
  });

  test('an abandoned plan keeps its unfinished statuses and is not complete', () => {
    // Abandoning CLOSES a plan; it never rewrites a status. The widget must show
    // how far the work actually got, so the leftovers stay as they were.
    const next = reducer(initial, {
      type: 'plan_state',
      ...payload,
      reason: 'abandoned',
      abandoned: true,
      abandonReason: 'user redirected to the import bug',
    });

    const entry = next.session[0];
    assert.ok(entry.type === 'plan_state');
    assert.strictEqual(entry.abandoned, true);
    assert.strictEqual(entry.complete, false);
    assert.strictEqual(entry.abandonReason, 'user redirected to the import bug');
    assert.deepStrictEqual(
      entry.tasks.map((t) => t.status),
      ['done', 'in_progress', 'not_started'],
    );
  });

  test('a creation carries the issue when the planner reported unusable tasks', () => {
    const next = reducer(initial, {
      type: 'plan_state',
      ...payload,
      reason: 'created',
      issue: 'planner reported 5 task(s) but only 2 were usable',
    });

    const entry = next.session[0];
    assert.ok(entry.type === 'plan_state');
    assert.strictEqual(entry.issue, 'planner reported 5 task(s) but only 2 were usable');
  });

  test('abandon and issue survive a replay identically', () => {
    const action = {
      type: 'plan_state' as const,
      ...payload,
      reason: 'abandoned',
      issue: 'a shortfall worth remembering',
      abandoned: true,
      abandonReason: 'the design changed',
    };
    const live = reducer(initial, action).session[0];
    const replayed = reducer(initial, {
      type: 'session_history',
      entries: [{ ...action }],
      subsessions: {},
    }).session[0];

    assert.deepStrictEqual(replayed, live);
  });

  test('a plan conflict is appended as a critical notice and replays the same', () => {
    const action = { type: 'plan_conflict_critical' as const, message: 'planner re-planned' };
    const live = reducer(initial, action).session[0];
    assert.ok(live.type === 'plan_conflict_critical');
    assert.strictEqual(live.message, 'planner re-planned');
    assert.strictEqual(live.exclude_from_context, true);

    const replayed = reducer(initial, {
      type: 'session_history',
      entries: [{ type: 'plan_conflict_critical', message: 'planner re-planned' }],
      subsessions: {},
    }).session[0];
    assert.deepStrictEqual(replayed, live);
  });
});

// Per-finding resolution at the approval gate: the gate carries the work
// product's outstanding findings so a rejection can settle the earlier
// objections it does not repeat.
suite('reducer — approval gate findings', () => {
  const findings = [
    {
      id: 'proj_narrative_author_narrative_md_4',
      kind: 'user_feedback',
      description: 'the North Star is too vague',
      reportedBy: 'user',
      locations: ['proj/specs/narrative.md:4'],
    },
  ];

  test('the gate carries the findings the user may tick off', () => {
    const next = reducer(initial, {
      type: 'approval_request',
      gateId: 'g1',
      gateType: 'document_review',
      summary: 'Review 2 files',
      paths: ['proj/specs/narrative.md', 'proj/specs/tech_stack.md'],
      findings,
    });

    assert.ok(next.pendingGate);
    assert.strictEqual(next.pendingGate.findings.length, 1);
    assert.strictEqual(next.pendingGate.findings[0].id, findings[0].id);
    assert.deepStrictEqual(next.pendingGate.paths.length, 2);
  });

  test('a gate with an empty backlog offers nothing to resolve', () => {
    const next = reducer(initial, {
      type: 'approval_request',
      gateId: 'g2',
      gateType: 'document_review',
      summary: 'Review 1 file',
      paths: ['proj/specs/architecture.md'],
      findings: [],
    });

    assert.ok(next.pendingGate);
    assert.deepStrictEqual(next.pendingGate.findings, []);
  });
});

suite('reducer — agent.run sessions', () => {
  function modeState(interactive: boolean) {
    return {
      type: 'mode_state' as const,
      autonomous: true,
      effectiveAutonomous: true,
      topAgent: 'kodo_model_importer',
      effectiveTopAgent: 'kodo_model_importer',
      agents: [],
      editControl: 'allow_all' as const,
      commandControl: 'permissive' as const,
      editCommandLocked: true,
      thinkingLevel: '',
      thinkingFamily: null,
      thinkingTiers: [],
      running: true,
      workspaceConnected: true,
      interactive,
    };
  }

  test('a session takes input until the host says otherwise', () => {
    assert.strictEqual(initial.interactive, true);
  });

  test('mode_state carries the lock into the state the composer renders from', () => {
    const locked = reducer(initial, modeState(false));
    assert.strictEqual(locked.interactive, false);
    assert.strictEqual(reducer(locked, modeState(true)).interactive, true);
  });
});

// Agent Review's findings and its "open Agent Builder?" question
// (kodo/doc/AGENT_BUILDER.md §5.3): the review is one engine-posted entry, and
// the answered question replays as an ordinary ask_user panel.
suite('reducer — agent review', () => {
  const review = '<kodo_warn>**L4 purpose**</kodo_warn>\n\n<kodo_info>`acme_x`: 1 concern.</kodo_info>';

  test('the live review is appended as its own entry', () => {
    const next = reducer(initial, { type: 'agent_review', text: review });
    assert.deepStrictEqual(next.session, [{ type: 'agent_review', text: review, exclude_from_context: true }]);
  });

  test('a reload replays the review and the answered question', () => {
    const questions = [{ question: 'Open Agent Builder?', kind: 'single_choice', options: ['No'] }];
    const answers = [{ selected: ['No'], free_text: null }];
    const next = reducer(initial, {
      type: 'session_history',
      entries: [
        { type: 'agent_review', text: review },
        { type: 'ask_user', toolCallId: 'agent-handoff-1', questions, answers },
      ],
      subsessions: {},
    });
    assert.deepStrictEqual(next.session[0], { type: 'agent_review', text: review, exclude_from_context: true });
    const panel = next.session[1];
    assert.strictEqual(panel.type, 'ask_user');
    assert.ok(panel.type === 'ask_user');
    assert.strictEqual(panel.toolCallId, 'agent-handoff-1');
    assert.deepStrictEqual(panel.answers, answers);
  });

  test('the engine-fired question opens a panel of its own in the feed', () => {
    const next = reducer(initial, {
      type: 'question_request',
      requestId: 'req-1',
      toolCallId: 'agent-handoff-1',
      questions: [{ question: 'Open Agent Builder?', kind: 'single_choice', options: ['Yes, open Agent Builder', 'No'] }],
    });
    assert.strictEqual(next.pendingQuestion?.toolCallId, 'agent-handoff-1');
    assert.strictEqual(next.session[0].type, 'ask_user');
  });
});

// The DiffPanel overlay (DiffPanel.tsx): which diff it shows, and that
// closing it never answers a pending edit review.
suite('reducer — diff view', () => {
  const reviewRequest = {
    type: 'file_review_request' as const,
    requestId: 'req-1',
    toolCallId: 'tc-1',
    toolName: 'edit_file',
    path: 'src/a.ts',
    mode: 'modification' as const,
    oldContent: 'a\n',
    newContent: 'b\n',
  };

  test('an edit review opens its diff by itself', () => {
    const next = reducer(initial, reviewRequest);
    assert.deepStrictEqual(next.diffView, { kind: 'review' });
  });

  test('closing the diff hides it but leaves the review pending', () => {
    const reviewing = reducer(initial, reviewRequest);
    const next = reducer(reviewing, { type: 'diff_view_close' });
    assert.strictEqual(next.diffView, null);
    assert.strictEqual(next.pendingFileReview?.requestId, 'req-1');
  });

  test('closing the diff drops the selection it held', () => {
    let state = reducer(initial, reviewRequest);
    state = reducer(state, { type: 'file_review_selection', hasSelection: true, lineFrom: 1, lineTo: 1, targetedCode: 'b' });
    state = reducer(state, { type: 'diff_view_close' });
    assert.strictEqual(state.fileReviewSelection, null);
  });

  test('"Show diff" re-opens the review diff', () => {
    let state = reducer(initial, reviewRequest);
    state = reducer(state, { type: 'diff_view_close' });
    state = reducer(state, { type: 'diff_view_show_review' });
    assert.deepStrictEqual(state.diffView, { kind: 'review' });
  });

  test('"Show diff" does nothing with no review pending', () => {
    const next = reducer(initial, { type: 'diff_view_show_review' });
    assert.strictEqual(next.diffView, null);
  });

  test('deciding the review closes its diff', () => {
    const reviewing = reducer(initial, reviewRequest);
    const next = reducer(reviewing, { type: 'file_review_cleared' });
    assert.strictEqual(next.diffView, null);
  });

  test('deciding the review leaves an open diff-link view alone', () => {
    let state = reducer(initial, reviewRequest);
    state = reducer(state, { type: 'diff_view_open', label: 'x.ts', oldText: 'o', newText: 'n' });
    state = reducer(state, { type: 'file_review_cleared' });
    assert.deepStrictEqual(state.diffView, { kind: 'link', label: 'x.ts', oldText: 'o', newText: 'n' });
  });

  test('a diff link opens with the text the host read', () => {
    const next = reducer(initial, { type: 'diff_view_open', label: 'x.ts', oldText: 'o', newText: 'n' });
    assert.deepStrictEqual(next.diffView, { kind: 'link', label: 'x.ts', oldText: 'o', newText: 'n' });
  });

  test('a review selection anchors the next feedback draft', () => {
    let state = reducer(initial, reviewRequest);
    state = reducer(state, { type: 'file_review_selection', hasSelection: true, lineFrom: 2, lineTo: 4, targetedCode: 'x' });
    state = reducer(state, { type: 'file_review_open_composer' });
    assert.deepStrictEqual(state.fileReviewComposer, {
      editingIndex: null,
      generalFeedback: false,
      lineFrom: 2,
      lineTo: 4,
      targetedCode: 'x',
      initialText: '',
    });
  });
});
