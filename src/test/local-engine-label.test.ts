import * as assert from 'assert';

import { ENGINE_DS4, localEngineLabel } from '../llm-registry-types';

// The sidebar's Start/Stop button and the start/running notifications name the
// engine a local model runs on (kodo/doc/DS4_BACKEND.md): DwarfStar for a ds4
// entry, llama.cpp otherwise.
suite('localEngineLabel', () => {
  test('a ds4 entry runs on DwarfStar', () => {
    assert.strictEqual(localEngineLabel({ engine: ENGINE_DS4 }), 'DwarfStar');
  });

  test('a llamacpp entry runs on llama.cpp', () => {
    assert.strictEqual(localEngineLabel({ engine: 'llamacpp' }), 'llama.cpp');
  });

  test('an entry from a server without the engine field runs on llama.cpp', () => {
    assert.strictEqual(localEngineLabel({}), 'llama.cpp');
  });

  test('an unknown model is treated as llama.cpp, the default engine', () => {
    assert.strictEqual(localEngineLabel(undefined), 'llama.cpp');
  });
});
