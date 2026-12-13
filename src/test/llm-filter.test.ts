import * as assert from 'assert';

import { llmFilterNeedle, matchesLlmFilter, splitLlmCards } from '../settings-webview/localLlmUtils';
import type { LocalRegistryEntry } from '../settings-webview/types';

// The Kōdo Settings panel's "Installed" and "Modern LLM quants" filter boxes,
// and the split of the cards into "Modern LLM quants" and "Historical LLM
// quants". Pure logic — no VS Code window, no webview, no server.
function entry(overrides: Partial<LocalRegistryEntry>): LocalRegistryEntry {
  return {
    name: 'bartowski-ling-3-0-flash-q4-k-m',
    kind: 'hardcoded_hf',
    description: 'Ling 3.0 Flash Q4_K_M by bartowski',
    repo_id: 'bartowski/Ling-3.0-flash-GGUF',
    installed: false,
    knobs: [],
    knob_selections: {},
    default_profile_args: {},
    profiles: [],
    ...overrides,
  };
}

suite('llmFilterNeedle', () => {
  test('stays inactive below three characters', () => {
    assert.strictEqual(llmFilterNeedle(''), null);
    assert.strictEqual(llmFilterNeedle('q4'), null);
    assert.strictEqual(llmFilterNeedle('  q4  '), null);
  });

  test('activates at three characters, trimmed and lower-cased', () => {
    assert.strictEqual(llmFilterNeedle(' Q4_ '), 'q4_');
  });
});

suite('matchesLlmFilter', () => {
  test('an inactive filter matches everything', () => {
    assert.strictEqual(matchesLlmFilter(entry({}), null), true);
  });

  test('matches the displayed quant name, case-insensitively', () => {
    assert.strictEqual(matchesLlmFilter(entry({}), llmFilterNeedle('flash q4_k')), true);
  });

  test('matches the Hugging Face repo id', () => {
    const e = entry({ description: 'Something else' });
    assert.strictEqual(matchesLlmFilter(e, llmFilterNeedle('bartowski/ling')), true);
  });

  test('falls back to the name when there is no description', () => {
    const e = entry({ kind: 'custom_file', name: 'my-local-model', description: undefined, repo_id: undefined });
    assert.strictEqual(matchesLlmFilter(e, llmFilterNeedle('local')), true);
  });

  test('matches the base LLM name, so every quant of a matching family survives', () => {
    const needle = llmFilterNeedle('gemma4');
    const quants = ['Q4_K_M', 'Q8_0'].map((q) => entry({
      base_llm: 'Gemma4-26B-A4B', description: `Gemma 4 26B ${q} by unsloth`, repo_id: 'unsloth/gemma-4-26b-GGUF',
    }));
    const other = entry({ base_llm: 'Ling-3.0-Flash' });
    assert.deepStrictEqual(quants.map((e) => matchesLlmFilter(e, needle)), [true, true]);
    assert.strictEqual(matchesLlmFilter(other, needle), false);
  });

  test('rejects an entry no field matches', () => {
    assert.strictEqual(matchesLlmFilter(entry({}), llmFilterNeedle('gemma')), false);
  });
});

suite('splitLlmCards', () => {
  const nanbeige42 = entry({ name: 'nanbeige42-q4', base_llm: 'Nanbeige4.2-3B', historical: true });
  const nanbeige42q8 = entry({ name: 'nanbeige42-q8', base_llm: 'Nanbeige4.2-3B', historical: true, description: 'Q8_0' });
  const nanbeige43 = entry({ name: 'nanbeige43-q4', base_llm: 'Nanbeige4.3-3B', historical: false });
  const legacy = entry({ name: 'from-an-older-server', base_llm: 'Ling-3.0-Flash' });
  const custom = entry({ kind: 'custom_file', name: 'my-local-model', description: undefined, repo_id: undefined });

  function keys(groups: Map<string, unknown>): string[] {
    return [...groups.keys()];
  }

  test('lists historical families apart from modern ones, grouped by family', () => {
    const { modern, historical } = splitLlmCards([nanbeige42, nanbeige43, nanbeige42q8], null);
    assert.deepStrictEqual(keys(modern.groups), ['Nanbeige4.3-3B']);
    assert.deepStrictEqual(historical.groups.get('Nanbeige4.2-3B'), [nanbeige42, nanbeige42q8]);
    assert.deepStrictEqual(keys(historical.groups), ['Nanbeige4.2-3B']);
  });

  test('treats an entry without the flag (an older server) as modern', () => {
    const { modern, historical } = splitLlmCards([legacy], null);
    assert.deepStrictEqual(keys(modern.groups), ['Ling-3.0-Flash']);
    assert.strictEqual(historical.groups.size, 0);
  });

  test('groups a custom entry under its own name', () => {
    const { modern } = splitLlmCards([custom], null);
    assert.deepStrictEqual(modern.groups.get('my-local-model'), [custom]);
  });

  test('one filter applies to both lists and drops groups with no match', () => {
    const { modern, historical } = splitLlmCards([nanbeige42, nanbeige43, legacy], llmFilterNeedle('nanbeige'));
    assert.deepStrictEqual(keys(modern.groups), ['Nanbeige4.3-3B']);
    assert.deepStrictEqual(keys(historical.groups), ['Nanbeige4.2-3B']);
  });

  test('counts each group total before the text filter', () => {
    const { historical } = splitLlmCards([nanbeige42, nanbeige42q8], llmFilterNeedle('q8_0'));
    assert.deepStrictEqual(historical.groups.get('Nanbeige4.2-3B'), [nanbeige42q8]);
    assert.strictEqual(historical.totals.get('Nanbeige4.2-3B'), 2);
  });
});
