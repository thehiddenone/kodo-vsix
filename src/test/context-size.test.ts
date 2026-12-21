import * as assert from 'assert';

import { LocalRegistryEntry, llamaArgsContextSize, resolveContextSize } from '../llm-registry-types';

// The sidebar card's "Context:" line comes from the launch args' context flag,
// mirroring kodo's LlmProfile.get_context_size(): llama.cpp's `--ctx-size` /
// `-c`, and DwarfStar's `--ctx`. Missing a spelling makes the card fall back
// to the entry's full `context_window` instead of what actually launches.
suite('llamaArgsContextSize', () => {
  test("reads llama.cpp's --ctx-size", () => {
    assert.strictEqual(llamaArgsContextSize({ '--ctx-size': '65536' }), 65536);
  });

  test("reads DwarfStar's --ctx", () => {
    assert.strictEqual(llamaArgsContextSize({ '--ctx': '131072' }), 131072);
  });

  test('reads the short -c', () => {
    assert.strictEqual(llamaArgsContextSize({ '-c': '32768' }), 32768);
  });

  test('prefers --ctx-size, then --ctx, then -c, like the server', () => {
    assert.strictEqual(
      llamaArgsContextSize({ '-c': '1', '--ctx': '2', '--ctx-size': '3' }),
      3,
    );
    assert.strictEqual(llamaArgsContextSize({ '-c': '1', '--ctx': '2' }), 2);
  });

  test('is 0 when no context flag is set or it does not parse', () => {
    assert.strictEqual(llamaArgsContextSize({}), 0);
    assert.strictEqual(llamaArgsContextSize({ '--ctx': 'lots' }), 0);
  });
});

suite('resolveContextSize', () => {
  const entry = { context_window: 1048576 } as LocalRegistryEntry;

  test("a DwarfStar profile's --ctx wins over the entry's context_window", () => {
    assert.strictEqual(resolveContextSize(entry, { '--ctx': '131072' }), 131072);
  });

  test("--ctx-size 0 falls back to the entry's context_window", () => {
    assert.strictEqual(resolveContextSize(entry, { '--ctx-size': '0' }), 1048576);
  });
});
