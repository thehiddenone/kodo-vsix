import * as assert from 'assert';

import { coerceThinkingFamily } from '../llm-registry-types';
import type { ThinkingFamily } from '../llm-registry-types';
import { THINKING_CAVEAT, THINKING_GLYPH, tierDesc, tierLabel, tierName } from '../webview/sessionParamLabels';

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

// DeepSeek V4.1 on DwarfStar (kodo/doc/DS4_BACKEND.md): off/low/high/max,
// sent as the request's top-level reasoning_effort.
const DS4_TIERS: Array<[string, string]> = [
  ['off', 'Off'],
  ['low', 'Low'],
  ['high', 'High'],
  ['max', 'Max'],
];

suite('thinking labels — ds4_reasoning_effort', () => {
  test('the family survives the webview message boundary', () => {
    assert.strictEqual(coerceThinkingFamily('ds4_reasoning_effort'), 'ds4_reasoning_effort');
  });

  test('every tier has its own name, a glyph and a description', () => {
    for (const [tier, name] of DS4_TIERS) {
      assert.strictEqual(tierName('ds4_reasoning_effort', tier), name, tier);
      assert.ok(THINKING_GLYPH[name], `no glyph for ${name}`);
      assert.notStrictEqual(tierDesc('ds4_reasoning_effort', tier), '', tier);
    }
  });

  // DwarfStar exempts DeepSeek V4.1 from the 384K Max threshold it applies to GLM.
  test('Max names no context threshold', () => {
    assert.doesNotMatch(tierDesc('ds4_reasoning_effort', 'max'), /384K|context/i);
  });
});

// Qwen3.8-Flash-Next on DwarfStar (kodo/doc/DS4_BACKEND.md): off/low/medium/xhigh,
// sent as the request's top-level reasoning_effort. xhigh is the top of
// Qwen3.8's three-level ladder and reads High, like qwen4exp_reasoning_effort.
const DS4_QWEN38_TIERS: Array<[string, string]> = [
  ['off', 'Off'],
  ['low', 'Low'],
  ['medium', 'Medium'],
  ['xhigh', 'High'],
];

suite('thinking labels — ds4_qwen38_reasoning_effort', () => {
  test('the family survives the webview message boundary', () => {
    assert.strictEqual(coerceThinkingFamily('ds4_qwen38_reasoning_effort'), 'ds4_qwen38_reasoning_effort');
  });

  test('every tier has its own name, a glyph and a description', () => {
    for (const [tier, name] of DS4_QWEN38_TIERS) {
      assert.strictEqual(tierName('ds4_qwen38_reasoning_effort', tier), name, tier);
      assert.strictEqual(tierLabel('ds4_qwen38_reasoning_effort', tier), `Thinking: ${name}`, tier);
      assert.ok(THINKING_GLYPH[name], `no glyph for ${name}`);
      assert.notStrictEqual(tierDesc('ds4_qwen38_reasoning_effort', tier), '', tier);
    }
  });

  test('the top tier reads like the llama.cpp Qwen3.8 family', () => {
    assert.strictEqual(
      tierName('ds4_qwen38_reasoning_effort', 'xhigh'),
      tierName('qwen4exp_reasoning_effort', 'xhigh'),
    );
  });
});

// GLM-5.3-Flash on DwarfStar (kodo/doc/DS4_BACKEND.md): off/high/max, sent as
// the request's top-level reasoning_effort. ds4 renders GLM's low and medium
// as high, so there are only two thinking levels.
const DS4_GLM_TIERS: Array<[string, string]> = [
  ['off', 'Off'],
  ['high', 'High'],
  ['max', 'Max'],
];

suite('thinking labels — ds4_glm_reasoning_effort', () => {
  test('the family survives the webview message boundary', () => {
    assert.strictEqual(coerceThinkingFamily('ds4_glm_reasoning_effort'), 'ds4_glm_reasoning_effort');
  });

  test('every tier has its own name, a glyph and a description', () => {
    for (const [tier, name] of DS4_GLM_TIERS) {
      assert.strictEqual(tierName('ds4_glm_reasoning_effort', tier), name, tier);
      assert.strictEqual(tierLabel('ds4_glm_reasoning_effort', tier), `Thinking: ${name}`, tier);
      assert.ok(THINKING_GLYPH[name], `no glyph for ${name}`);
      assert.notStrictEqual(tierDesc('ds4_glm_reasoning_effort', tier), '', tier);
    }
  });

  test('the Max tier says the context it needs', () => {
    assert.match(tierDesc('ds4_glm_reasoning_effort', 'max'), /384K/);
  });
});

// Mistral 5 Flash Preview on DwarfStar (kodo/doc/DS4_BACKEND.md): off/low/
// high/max, sent as the request's top-level reasoning_effort. ds4 exempts
// Mistral 5 from the 384K Max threshold, and `off` only omits the reasoning
// request.
const DS4_MISTRAL5_TIERS: Array<[string, string]> = [
  ['off', 'Off'],
  ['low', 'Low'],
  ['high', 'High'],
  ['max', 'Max'],
];

suite('thinking labels — ds4_mistral5_reasoning_effort', () => {
  test('the family survives the webview message boundary', () => {
    assert.strictEqual(coerceThinkingFamily('ds4_mistral5_reasoning_effort'), 'ds4_mistral5_reasoning_effort');
  });

  test('every tier has its own name, a glyph and a description', () => {
    for (const [tier, name] of DS4_MISTRAL5_TIERS) {
      assert.strictEqual(tierName('ds4_mistral5_reasoning_effort', tier), name, tier);
      assert.strictEqual(tierLabel('ds4_mistral5_reasoning_effort', tier), `Thinking: ${name}`, tier);
      assert.ok(THINKING_GLYPH[name], `no glyph for ${name}`);
      assert.notStrictEqual(tierDesc('ds4_mistral5_reasoning_effort', tier), '', tier);
    }
  });

  test('Max names no context threshold, and Off says the model can still reason', () => {
    assert.doesNotMatch(tierDesc('ds4_mistral5_reasoning_effort', 'max'), /384K/);
    assert.match(tierDesc('ds4_mistral5_reasoning_effort', 'off'), /can still/);
  });
});

// Amazon Ergo on DwarfStar (kodo/doc/DS4_BACKEND.md D41): off/on, sent as the
// request's top-level reasoning_effort "none"/"high". ds4 writes no effort text
// for Ergo, so there is no level between the two.
const DS4_ERGO_TIERS: Array<[string, string]> = [
  ['off', 'Off'],
  ['on', 'On'],
];

suite('thinking labels — ds4_ergo_reasoning', () => {
  test('the family survives the webview message boundary', () => {
    assert.strictEqual(coerceThinkingFamily('ds4_ergo_reasoning'), 'ds4_ergo_reasoning');
  });

  test('every tier has its own name, a glyph and a description', () => {
    for (const [tier, name] of DS4_ERGO_TIERS) {
      assert.strictEqual(tierName('ds4_ergo_reasoning', tier), name, tier);
      assert.strictEqual(tierLabel('ds4_ergo_reasoning', tier), `Thinking: ${name}`, tier);
      assert.ok(THINKING_GLYPH[name], `no glyph for ${name}`);
      assert.notStrictEqual(tierDesc('ds4_ergo_reasoning', tier), '', tier);
    }
  });

  test('On has a glyph of its own, not another rung\'s or the shared Smart one', () => {
    const others = Object.entries(THINKING_GLYPH).filter(([name]) => name !== 'On').map(([, g]) => g);
    assert.ok(!others.includes(THINKING_GLYPH.On));
    assert.notStrictEqual(THINKING_GLYPH.On, '🧠');
  });
});

// The cloud families' tiers as kodo's server sends them in `thinking_families`
// (each catalog vendor's `_catalog_table.py` THINKING_FAMILY, and
// kodo/llms/_cloud_thinking.py for OpenRouter and Bedrock), lowest first.
const CLOUD_FAMILY_TIERS: Array<[ThinkingFamily, string[]]> = [
  ['anthropic_effort', ['low', 'medium', 'high', 'xhigh', 'max']],
  ['openai_reasoning_effort', ['low', 'medium', 'high', 'xhigh', 'max']],
  ['meta_reasoning_effort', ['minimal', 'low', 'medium', 'high', 'xhigh', 'max']],
  ['google_thinking_level', ['minimal', 'low', 'medium', 'high', 'xhigh']],
  ['alibaba_reasoning_effort', ['low', 'medium', 'high', 'xhigh']],
  ['deepseek_reasoning_effort', ['low', 'high', 'max']],
  ['kimi_reasoning_effort', ['low', 'high', 'max']],
  ['openrouter_reasoning_effort', ['low', 'medium', 'high', 'max']],
  ['bedrock_effort', ['low', 'medium', 'high', 'xhigh', 'max']],
];

suite('thinking labels — cloud families', () => {
  for (const [family, tiers] of CLOUD_FAMILY_TIERS) {
    test(`${family}: every tier has its own name, a glyph and a description`, () => {
      const names = tiers.map((tier) => tierName(family, tier));
      assert.strictEqual(new Set(names).size, names.length, `${family} names collide: ${names.join(', ')}`);
      for (const [i, tier] of tiers.entries()) {
        assert.ok(THINKING_GLYPH[names[i]], `${family}/${tier}: no glyph for ${names[i]}`);
        assert.notStrictEqual(tierDesc(family, tier), '', `${family}/${tier}`);
      }
    });

    test(`${family}: the tooltip says the tier does not reach every model`, () => {
      assert.notStrictEqual((THINKING_CAVEAT[family] ?? '').trim(), '', family);
    });
  }
});
