import * as assert from 'assert';

import { formatLlamaArgs, knobEnv, knobLlamaArgs } from '../settings-webview/localLlmUtils';
import type { KnobDef } from '../settings-webview/types';

// The Configure modal's "what this does" line under a knob: the flags an
// option adds and, for the few options that need one, the environment variable
// it sets (DwarfStar's Qwen3.8 YaRN factor). Pure functions — no webview.
const CONTEXT: KnobDef = {
  id: 'ds4-context-qwen38',
  name: 'Context window',
  kind: 'dropdown',
  default: '128k',
  options: [
    { id: '128k', name: '128K', description: '', llama_args: { '--ctx': '131072' } },
    {
      id: '1m',
      name: '1M (YaRN-extended)',
      description: '',
      llama_args: { '--ctx': '1048576' },
      env: { DS4_QWEN4_YARN_FACTOR: '4' },
    },
  ],
};

suite('knob launch summary', () => {
  test('an option that sets an environment variable shows it before its flags', () => {
    const line = formatLlamaArgs(knobLlamaArgs(CONTEXT, '1m'), knobEnv(CONTEXT, '1m'));
    assert.strictEqual(line, 'DS4_QWEN4_YARN_FACTOR=4, --ctx 1048576');
  });

  test('an option without one shows only its flags', () => {
    const line = formatLlamaArgs(knobLlamaArgs(CONTEXT, '128k'), knobEnv(CONTEXT, '128k'));
    assert.strictEqual(line, '--ctx 131072');
  });

  test('an option from a server that predates env sets none', () => {
    const old: KnobDef = {
      ...CONTEXT,
      options: (CONTEXT.options ?? []).map(({ env: _env, ...rest }) => rest),
    };
    assert.deepStrictEqual(knobEnv(old, '1m'), {});
  });

  test('several variables lead in name order', () => {
    assert.strictEqual(formatLlamaArgs({ '--jinja': '' }, { B_VAR: '2', A_VAR: '1' }), 'A_VAR=1, B_VAR=2, --jinja');
  });
});
