import * as assert from 'assert';

import { parseDwarfStarBuilds } from '../extension/dwarfstar-builds';
import { reducer, initial } from '../settings-webview/reducer';
import type {
  AgentCopyResult, AgentCopyScanResult, AgentInstallResult, AgentReportResult, AgentScanResult,
  AgentsState, DwarfStarInfo, HarborOptionsResult, HfSearchResult,
} from '../settings-webview/types';

// The Kōdo Settings panel is seeded and refreshed through one merge-patch
// reducer; a field the reducer does not copy is silently stuck at its initial
// value, which is how the Agents section came to show "No agents installed"
// over a server that was listing them.
suite('settings reducer — agents', () => {
  const agents: AgentsState = {
    root: '/home/u/.kodo/agents',
    agents: [{
      name: 'researcher', kind: 'agent', version: '0.1.0', label: 'Researcher',
      description: 'Read-only research.', path: '/home/u/.kodo/agents/researcher', error: '',
      warnings: 2, selectable: true,
    }],
    builtins: [{ name: 'kodo_guide', kind: 'agent', label: 'Guide' }],
    topBuiltins: [{ name: 'kodo_guide', label: 'Guide', description: 'Coordinates specialists.' }],
  };

  test('a patch carrying the agent listing reaches the state', () => {
    const next = reducer(initial, { type: 'patch', data: { agents } });
    assert.deepStrictEqual(next.agents, agents);
  });

  test('a patch without the listing keeps the previous one', () => {
    const seeded = reducer(initial, { type: 'patch', data: { agents } });
    const next = reducer(seeded, { type: 'patch', data: { rules: [] } });
    assert.deepStrictEqual(next.agents, agents);
  });

  test('scan and install results reach the state, and null clears them', () => {
    const scan: AgentScanResult = {
      source: '/src', ok: true, candidates: [], conflicts: '', error: '',
    };
    const install: AgentInstallResult = {
      source: '/src', ok: true, installed: ['researcher'], kept: [], skipped: [], missing: [], error: '',
    };
    const filled = reducer(initial, { type: 'patch', data: { agentScan: scan, agentInstall: install } });
    assert.deepStrictEqual(filled.agentScan, scan);
    assert.deepStrictEqual(filled.agentInstall, install);

    const cleared = reducer(filled, { type: 'patch', data: { agentScan: null, agentInstall: null } });
    assert.strictEqual(cleared.agentScan, null);
    assert.strictEqual(cleared.agentInstall, null);
  });
});

suite('settings reducer — agent copy and validation', () => {
  const copyScan: AgentCopyScanResult = {
    name: 'kodo_coder', prefix: 'acme_', ok: true, conflicts: '', error: '',
    members: [{ source: 'kodo_coder', name: 'acme_coder', kind: 'subagent', installedVersion: '' }],
  };
  const copy: AgentCopyResult = {
    name: 'kodo_coder', prefix: 'acme_', ok: true, copied: ['acme_coder'], kept: [], failed: [],
    error: '',
  };
  const report: AgentReportResult = {
    name: 'acme_coder', ok: true, error: '',
    report: {
      name: 'acme_coder', kind: 'subagent', load: 'ok', error: '', path: '/p.md',
      findings: [{ rule: 'L6 vague-qualifier', severity: 'warning', line: 12, message: 'm' }],
    },
  };

  test('copy and report replies reach the state and survive unrelated patches', () => {
    const filled = reducer(initial, {
      type: 'patch', data: { agentCopyScan: copyScan, agentCopy: copy, agentReport: report },
    });
    const next = reducer(filled, { type: 'patch', data: { rules: [] } });
    assert.deepStrictEqual(next.agentCopyScan, copyScan);
    assert.deepStrictEqual(next.agentCopy, copy);
    assert.deepStrictEqual(next.agentReport, report);
  });

  test('null clears each of them', () => {
    const filled = reducer(initial, {
      type: 'patch', data: { agentCopyScan: copyScan, agentCopy: copy, agentReport: report },
    });
    const cleared = reducer(filled, {
      type: 'patch', data: { agentCopyScan: null, agentCopy: null, agentReport: null },
    });
    assert.strictEqual(cleared.agentCopyScan, null);
    assert.strictEqual(cleared.agentCopy, null);
    assert.strictEqual(cleared.agentReport, null);
  });
});

suite('settings reducer — Hugging Face repo search', () => {
  const search: HfSearchResult = {
    query: 'qwen',
    results: [{
      repo_id: 'Qwen/Qwen3-8B-GGUF', author: 'Qwen', publisher_tier: 'top', downloads: 10, likes: 1,
      gated: false, last_modified: '', base_model: 'Qwen/Qwen3-8B', license: 'apache-2.0', in_catalog: false,
    }],
    error: '',
  };

  test('a search reply reaches the state, survives unrelated patches, and null clears it', () => {
    const filled = reducer(initial, { type: 'patch', data: { hfSearch: search } });
    assert.deepStrictEqual(filled.hfSearch, search);
    assert.deepStrictEqual(reducer(filled, { type: 'patch', data: { rules: [] } }).hfSearch, search);
    assert.strictEqual(reducer(filled, { type: 'patch', data: { hfSearch: null } }).hfSearch, null);
  });
});

suite('settings reducer — harbor options', () => {
  const options: HarborOptionsResult = {
    ok: true, error: '', models: [], suites: [{ name: 'agent-basics', description: 'Seven tasks.' }],
    basicsSuite: 'agent-basics', controls: ['terminus-2'], llamaRunning: false, llamaModel: '',
  };

  test('a harbor.options reply reaches the state, and null clears it', () => {
    const seeded = reducer(initial, { type: 'patch', data: { harborOptions: options } });
    assert.deepStrictEqual(seeded.harborOptions, options);
    assert.strictEqual(reducer(seeded, { type: 'patch', data: { harborOptions: null } }).harborOptions, null);
  });
});

suite('settings reducer — DwarfStar', () => {
  const MAIN = 'dd23541a2df726dae82fbba1cbb4fb233a6e5f02';
  const ERGO = 'c980180a044d720ca3188ed25d21c7306e40553d';
  const dwarfStar: DwarfStarInfo = {
    installedCommit: MAIN,
    pinnedCommit: MAIN,
    upToDate: true,
    extraBuilds: [
      { branch: 'ergo', pinnedCommit: ERGO, installedCommit: null, upToDate: false },
    ],
    allUpToDate: false,
    problem: '',
    checking: false,
    busy: false,
  };

  test('starts with nothing known', () => {
    assert.strictEqual(initial.dwarfStar.installedCommit, null);
    assert.strictEqual(initial.dwarfStar.pinnedCommit, null);
    assert.deepStrictEqual(initial.dwarfStar.extraBuilds, []);
    assert.strictEqual(initial.dwarfStar.allUpToDate, false);
  });

  test('an extra build reaches the state', () => {
    const next = reducer(initial, { type: 'patch', data: { dwarfStar } });
    assert.deepStrictEqual(next.dwarfStar.extraBuilds, dwarfStar.extraBuilds);
    assert.strictEqual(next.dwarfStar.allUpToDate, false);
    assert.strictEqual(next.dwarfStar.upToDate, true, 'the main build stays current on its own');
  });

  test('a status patch reaches the state and survives unrelated patches', () => {
    const next = reducer(initial, { type: 'patch', data: { dwarfStar } });
    assert.deepStrictEqual(next.dwarfStar, dwarfStar);
    const after = reducer(next, { type: 'patch', data: { sessions: [] } });
    assert.deepStrictEqual(after.dwarfStar, dwarfStar);
  });
});

// `ds4.status` since kodo's per-entry DwarfStar builds (kodo/doc/WS_PROTOCOL.md
// §7.6p): the top-level fields stay the main build's, `builds` lists every
// pinned build, `all_up_to_date` covers all of them (D43: installing DwarfStar
// installs every pinned build).
suite('DwarfStar status — extra builds', () => {
  const MAIN = 'dd23541a2df726dae82fbba1cbb4fb233a6e5f02';
  const ERGO = 'c980180a044d720ca3188ed25d21c7306e40553d';
  const row = (branch: string, pinned: string, installed: string | null, neededBy: string[] = []) => ({
    branch, pinned_commit: pinned, installed_commit: installed, up_to_date: installed === pinned, needed_by: neededBy,
  });

  test('lists every non-main build, installed or not, and never main', () => {
    const parsed = parseDwarfStarBuilds({
      builds: [row('main', MAIN, MAIN), row('ergo', ERGO, null)],
      all_up_to_date: false,
    }, true);
    assert.deepStrictEqual(parsed.extraBuilds, [
      { branch: 'ergo', pinnedCommit: ERGO, installedCommit: null, upToDate: false },
    ]);
    assert.strictEqual(parsed.allUpToDate, false);
  });

  test('an installed build at its pin is up to date', () => {
    const parsed = parseDwarfStarBuilds({ builds: [row('main', MAIN, MAIN), row('ergo', ERGO, ERGO)], all_up_to_date: true }, true);
    assert.deepStrictEqual(parsed.extraBuilds, [
      { branch: 'ergo', pinnedCommit: ERGO, installedCommit: ERGO, upToDate: true },
    ]);
    assert.strictEqual(parsed.allUpToDate, true);
  });

  test('a server from before per-entry builds: no extra builds, main decides', () => {
    assert.deepStrictEqual(parseDwarfStarBuilds({ up_to_date: true }, true), { extraBuilds: [], allUpToDate: true });
    assert.deepStrictEqual(parseDwarfStarBuilds({}, false), { extraBuilds: [], allUpToDate: false });
  });

  test('malformed rows are skipped', () => {
    const parsed = parseDwarfStarBuilds({ builds: [null, 'x', { branch: 'ergo' }, row('ergo', ERGO, ERGO)] }, true);
    assert.deepStrictEqual(parsed.extraBuilds.map((b) => b.branch), ['ergo']);
  });
});

suite('settings reducer — notes', () => {
  test('agents look notes up on demand until the host says otherwise', () => {
    assert.deepStrictEqual(initial.notes, { delivery: 'on_demand' });
  });

  test('a patch carrying the notes setting reaches the state, and one without it keeps it', () => {
    const next = reducer(initial, { type: 'patch', data: { notes: { delivery: 'list_all' } } });
    assert.deepStrictEqual(next.notes, { delivery: 'list_all' });
    assert.deepStrictEqual(reducer(next, { type: 'patch', data: { rules: [] } }).notes, { delivery: 'list_all' });
  });
});

suite('settings reducer — command screening', () => {
  test('a patch carrying the setting reaches the state, and others leave it alone', () => {
    const commandScreening = { enabled: false, available: false, reason: 'No bwrap.' };
    const next = reducer(initial, { type: 'patch', data: { commandScreening } });
    assert.deepStrictEqual(next.commandScreening, commandScreening);
    assert.deepStrictEqual(reducer(next, { type: 'patch', data: { rules: [] } }).commandScreening, commandScreening);
  });
});
