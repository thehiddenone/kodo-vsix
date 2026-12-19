import * as assert from 'assert';

import { UV_RETRY_DELAYS_MS, compareVersions, devInstallFingerprint, retryAsync } from '../uv-setup';

// Pure version-comparison logic backing the py-kodo upgrade-on-extension-update
// check — no VS Code window / venv / uv needed, so these run instantly and
// deterministically.
suite('uv-setup', () => {
  suite('compareVersions', () => {
    test('numeric comparison, not lexicographic (0.1.9 < 0.1.10)', () => {
      assert.ok(compareVersions('0.1.10', '0.1.9') > 0);
      assert.ok(compareVersions('0.1.9', '0.1.10') < 0);
    });

    test('equal versions compare as 0', () => {
      assert.strictEqual(compareVersions('0.1.10', '0.1.10'), 0);
    });

    test('compares major and minor components before build', () => {
      assert.ok(compareVersions('1.0.0', '0.9.9') > 0);
      assert.ok(compareVersions('0.2.0', '0.1.99') > 0);
    });

    test('handles differing component counts by treating missing as 0', () => {
      assert.strictEqual(compareVersions('0.1', '0.1.0'), 0);
      assert.ok(compareVersions('0.1.1', '0.1') > 0);
    });
  });

  // The uv retry ladder behind `py-kodo` install/upgrade. The real sleeps are
  // injected out, so a test of the 1s/3s ladder still runs in microseconds.
  suite('retryAsync', () => {
    const noSleep = async (): Promise<void> => undefined;

    test('the shipped ladder is three attempts: immediate, +1s, +3s', () => {
      assert.deepStrictEqual([...UV_RETRY_DELAYS_MS], [0, 1_000, 3_000]);
    });

    test('returns the first success without further attempts or waits', async () => {
      const waits: number[] = [];
      let calls = 0;
      const result = await retryAsync(
        async () => { calls++; return 'ok'; },
        UV_RETRY_DELAYS_MS,
        { sleepFn: async (ms) => { waits.push(ms); } },
      );
      assert.strictEqual(result, 'ok');
      assert.strictEqual(calls, 1);
      assert.deepStrictEqual(waits, []);
    });

    test('waits 1s before the 2nd attempt and 3s before the 3rd', async () => {
      const waits: number[] = [];
      let calls = 0;
      const result = await retryAsync(
        async () => {
          calls++;
          if (calls < 3) { throw new Error(`boom ${calls}`); }
          return calls;
        },
        UV_RETRY_DELAYS_MS,
        { sleepFn: async (ms) => { waits.push(ms); } },
      );
      assert.strictEqual(result, 3);
      assert.deepStrictEqual(waits, [1_000, 3_000]);
    });

    test('rethrows the LAST error once every attempt fails', async () => {
      let calls = 0;
      await assert.rejects(
        retryAsync(
          async () => { calls++; throw new Error(`fail ${calls}`); },
          UV_RETRY_DELAYS_MS,
          { sleepFn: noSleep },
        ),
        /fail 3/,
      );
      assert.strictEqual(calls, 3);
    });

    test('reports willRetry=false only on the final failure', async () => {
      const seen: boolean[] = [];
      await assert.rejects(
        retryAsync(
          async () => { throw new Error('always'); },
          UV_RETRY_DELAYS_MS,
          { sleepFn: noSleep, onFailure: (_n, _e, willRetry) => seen.push(willRetry) },
        ),
      );
      assert.deepStrictEqual(seen, [true, true, false]);
    });

    test('a verification failure counts as a failed attempt', async () => {
      // Mirrors `upgradeAttemptWithRetries`: uv "succeeds" every time, but the
      // installed version only actually moves on the third attempt.
      let installed = '0.1.9';
      let attempt = 0;
      const result = await retryAsync(
        async () => {
          attempt++;
          if (attempt === 3) { installed = '0.1.11'; }
          if (compareVersions(installed, '0.1.11') < 0) {
            throw new Error(`uv exited 0 but py-kodo is still ${installed}`);
          }
          return installed;
        },
        UV_RETRY_DELAYS_MS,
        { sleepFn: noSleep },
      );
      assert.strictEqual(result, '0.1.11');
      assert.strictEqual(attempt, 3);
    });
  });
  // Decides when a KODO_DEV_PATH editable install must be re-synced: a stale
  // one lacked a dependency added after it was installed (Bedrock tokens).
  suite('devInstallFingerprint', () => {
    const PYPROJECT = [
      '[build-system]',
      'requires = ["hatchling"]',
      '',
      '[project]',
      'name = "py-kodo"',
      'version = "0.7.41"',
      'dependencies = [',
      '    "aiohttp>=3.14.0",',
      '    "botocore[crt]>=1.43.73",',
      ']',
      '',
      '[project.scripts]',
      'kodo = "kodo.__main__:main"',
      '',
      '[tool.ruff]',
      'line-length = 120',
    ].join('\n');
    const fp = (toml: string, devPath = '/src/kodo'): string => devInstallFingerprint(toml, devPath);

    test('the same checkout gives the same fingerprint', () => {
      assert.strictEqual(fp(PYPROJECT), fp(PYPROJECT));
    });

    test('a new dependency changes it', () => {
      const added = PYPROJECT.replace('    "aiohttp>=3.14.0",', '    "aiohttp>=3.14.0",\n    "aws-bedrock-token-generator>=1.1.0",');
      assert.notStrictEqual(fp(added), fp(PYPROJECT));
    });

    test('a changed extra on an existing dependency changes it', () => {
      assert.notStrictEqual(fp(PYPROJECT.replace('botocore[crt]', 'botocore')), fp(PYPROJECT));
    });

    test('a new console script changes it', () => {
      const added = PYPROJECT.replace('kodo = "kodo.__main__:main"', 'kodo = "kodo.__main__:main"\nkodo-x = "kodo.x:main"');
      assert.notStrictEqual(fp(added), fp(PYPROJECT));
    });

    test('a version bump alone does not change it', () => {
      assert.strictEqual(fp(PYPROJECT.replace('0.7.41', '0.7.42')), fp(PYPROJECT));
    });

    test('tables outside [project] do not change it', () => {
      assert.strictEqual(fp(PYPROJECT.replace('line-length = 120', 'line-length = 100')), fp(PYPROJECT));
      assert.strictEqual(fp(PYPROJECT.replace('requires = ["hatchling"]', 'requires = ["hatchling>=1"]')), fp(PYPROJECT));
    });

    test('blank lines, trailing spaces and CRLF do not change it', () => {
      const noisy = PYPROJECT.replace('[project.scripts]', '\n\n[project.scripts]   ').replace(/\n/g, '\r\n');
      assert.strictEqual(fp(noisy), fp(PYPROJECT));
    });

    test('a different checkout changes it', () => {
      assert.notStrictEqual(fp(PYPROJECT, '/elsewhere/kodo'), fp(PYPROJECT));
    });
  });
});
