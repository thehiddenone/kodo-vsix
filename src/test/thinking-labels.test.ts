import * as assert from 'assert';

import { coerceThinkingFamily } from '../llm-registry-types';
import { THINKING_GLYPH, tierDesc, tierLabel, tierName } from '../webview/sessionParamLabels';

// Inkling 2 Mini's thinking family (kodo/doc/LLM_REGISTRY.md §4.5): the tiers
// the server sends for it, lowest first, and the names the popup shows.
const INKLING_TIERS: Array<[string, string]> = [
  ['low', 'Low'],
  ['medium', 'Medium'],
  ['high', 'High'],
  ['max', 'Max'],
];

suite('thinking labels — inkling_reasoning_effort', () => {
  test('the family survives the webview message boundary', () => {
    assert.strictEqual(coerceThinkingFamily('inkling_reasoning_effort'), 'inkling_reasoning_effort');
  });

  test('every tier has its own name, a glyph and a description', () => {
    for (const [tier, name] of INKLING_TIERS) {
      assert.strictEqual(tierName('inkling_reasoning_effort', tier), name, tier);
      assert.strictEqual(tierLabel('inkling_reasoning_effort', tier), `Thinking: ${name}`, tier);
      assert.ok(THINKING_GLYPH[name], `no glyph for ${name}`);
      assert.notStrictEqual(tierDesc('inkling_reasoning_effort', tier), '', tier);
    }
  });

  test('the top tier reuses the existing Max glyph', () => {
    assert.strictEqual(THINKING_GLYPH[tierName('inkling_reasoning_effort', 'max')], THINKING_GLYPH.Max);
  });
});
