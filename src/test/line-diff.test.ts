import * as assert from 'assert';

import {
  buildAddedFile,
  buildDiff,
  collapseUnchanged,
  diffSequences,
  diffWords,
  lineSimilarity,
  pairModifiedLines,
  splitLines,
  type DiffLineRow,
  type DiffRow,
  type EditOp,
} from '../webview/lineDiff';

/** Re-apply an edit script to `a`, so a test checks the script's meaning
 *  (it turns a into b) rather than one particular op sequence. */
function apply<T>(a: readonly T[], b: readonly T[], ops: readonly EditOp[]): T[] {
  const out: T[] = [];
  for (const op of ops) {
    if (op.kind === 'equal') {
      assert.strictEqual(a[op.a], b[op.b]);
      out.push(a[op.a]);
    } else if (op.kind === 'insert') {
      out.push(b[op.b]);
    }
  }
  return out;
}

function equalCount(ops: readonly EditOp[]): number {
  return ops.filter((o) => o.kind === 'equal').length;
}

/** Every visible line row, with gaps expanded. */
function allLineRows(rows: readonly DiffRow[]): DiffLineRow[] {
  return rows.flatMap((r) => (r.kind === 'gap' ? r.rows : [r]));
}

function text(cell: DiffLineRow['left']): string {
  return cell ? cell.segments.map((s) => s.text).join('') : '';
}

suite('lineDiff — splitLines', () => {
  test('empty text has no lines', () => {
    assert.deepStrictEqual(splitLines(''), []);
  });

  test('a trailing line ending does not add an empty line', () => {
    assert.deepStrictEqual(splitLines('a\nb\n'), ['a', 'b']);
  });

  test('CRLF, CR and LF all end a line', () => {
    assert.deepStrictEqual(splitLines('a\r\nb\rc\nd'), ['a', 'b', 'c', 'd']);
  });

  test('interior blank lines are kept', () => {
    assert.deepStrictEqual(splitLines('a\n\nb'), ['a', '', 'b']);
  });
});

suite('lineDiff — diffSequences (Myers)', () => {
  const cases: Array<[string, string]> = [
    ['', ''],
    ['abc', ''],
    ['', 'abc'],
    ['abc', 'abc'],
    ['ABCABBA', 'CBABAC'],
    ['kitten', 'sitting'],
    ['the quick brown fox', 'the slow brown dog'],
  ];

  for (const [x, y] of cases) {
    test(`edit script turns "${x}" into "${y}"`, () => {
      const a = x.split('');
      const b = y.split('');
      assert.deepStrictEqual(apply(a, b, diffSequences(a, b)), b);
    });
  }

  test('finds a longest common subsequence (Myers paper example: LCS 4)', () => {
    const ops = diffSequences('ABCABBA'.split(''), 'CBABAC'.split(''));
    assert.strictEqual(equalCount(ops), 4);
  });

  test('every old index is consumed exactly once, in order', () => {
    const a = 'ABCABBA'.split('');
    const ops = diffSequences(a, 'CBABAC'.split(''));
    const seen = ops.flatMap((o) => (o.kind === 'insert' ? [] : [o.a]));
    assert.deepStrictEqual(seen, a.map((_, i) => i));
  });

  test('deletes come before inserts inside a change run', () => {
    const ops = diffSequences(['x', 'old', 'y'], ['x', 'new', 'y']);
    assert.deepStrictEqual(
      ops.map((o) => o.kind),
      ['equal', 'delete', 'insert', 'equal'],
    );
  });
});

suite('lineDiff — lineSimilarity', () => {
  test('identical lines are fully similar', () => {
    assert.strictEqual(lineSimilarity('return value;', 'return value;'), 1);
  });

  test('measured against the OLD line: a line that only grew is fully similar', () => {
    assert.strictEqual(lineSimilarity('foo', 'foo bar baz qux'), 1);
  });

  test('shared indentation alone does not count', () => {
    // Without trimming, the 8-space indent would push this past 50%.
    assert.ok(lineSimilarity('        abc', '        xyz') < 0.5);
  });

  test('a blank old line scores 0', () => {
    assert.strictEqual(lineSimilarity('   ', 'anything'), 0);
  });
});

suite('lineDiff — diffWords', () => {
  test('highlights only the changed word on each side', () => {
    const { left, right } = diffWords('const total = price * qty;', 'const total = cost * qty;');
    assert.deepStrictEqual(
      left.filter((s) => s.changed).map((s) => s.text),
      ['price'],
    );
    assert.deepStrictEqual(
      right.filter((s) => s.changed).map((s) => s.text),
      ['cost'],
    );
  });

  test('segments rebuild each full line', () => {
    const oldLine = 'a.b(c, d)';
    const newLine = 'a.b(c, e, f)';
    const { left, right } = diffWords(oldLine, newLine);
    assert.strictEqual(left.map((s) => s.text).join(''), oldLine);
    assert.strictEqual(right.map((s) => s.text).join(''), newLine);
  });
});

suite('lineDiff — pairModifiedLines', () => {
  test('pairs a similar line and leaves an unrelated one unpaired', () => {
    const pairs = pairModifiedLines(['let count = 0;', 'zzzz'], ['let count = 1;']);
    assert.deepStrictEqual(pairs, [[0, 0]]);
  });

  test('pairs keep their order in both sides', () => {
    const pairs = pairModifiedLines(
      ['alpha one', 'beta two', 'gamma three'],
      ['alpha 1ne', 'unrelated!!', 'gamma thr33'],
    );
    for (let i = 1; i < pairs.length; i++) {
      assert.ok(pairs[i][0] > pairs[i - 1][0] && pairs[i][1] > pairs[i - 1][1]);
    }
    assert.deepStrictEqual(pairs, [
      [0, 0],
      [2, 2],
    ]);
  });

  test('below the threshold nothing pairs', () => {
    assert.deepStrictEqual(pairModifiedLines(['abcdefgh'], ['abcxyzuv']), []);
  });
});

suite('lineDiff — buildDiff', () => {
  test('a modified line shows on both sides with only the changed words marked', () => {
    const model = buildDiff('a\nconst x = 1;\nb\n', 'a\nconst x = 2;\nb\n');
    const mod = allLineRows(model.rows).find((r) => r.left?.tone === 'modified');
    assert.ok(mod, 'expected a modified row');
    assert.strictEqual(mod.right?.tone, 'modified');
    assert.strictEqual(text(mod.left), 'const x = 1;');
    assert.strictEqual(text(mod.right), 'const x = 2;');
    assert.deepStrictEqual(
      mod.left?.segments.filter((s) => s.changed).map((s) => s.text),
      ['1'],
    );
    assert.deepStrictEqual([model.removed, model.added, model.modified], [0, 0, 1]);
  });

  test('unrelated replaced lines are a full-line removal and addition', () => {
    const model = buildDiff('keep\nfoo();\n', 'keep\nbar = 42\n');
    const change = allLineRows(model.rows).find((r) => r.left?.tone === 'removed');
    assert.ok(change);
    assert.strictEqual(change.right?.tone, 'added');
    assert.deepStrictEqual([model.removed, model.added, model.modified], [1, 1, 0]);
  });

  test('pure insertion has an empty left side', () => {
    const model = buildDiff('a\nb\n', 'a\nnew line\nb\n');
    const added = allLineRows(model.rows).find((r) => r.right?.tone === 'added');
    assert.ok(added);
    assert.strictEqual(added.left, null);
    assert.strictEqual(added.right?.lineNo, 2);
  });

  test('line numbers follow each side independently', () => {
    const model = buildDiff('x\na\nb\n', 'a\nb\n');
    const rows = allLineRows(model.rows);
    const equalB = rows.find((r) => r.left?.tone === 'equal' && text(r.left) === 'b');
    assert.strictEqual(equalB?.left?.lineNo, 3);
    assert.strictEqual(equalB?.right?.lineNo, 2);
  });

  test('every old and new line appears exactly once', () => {
    const oldText = 'one\ntwo\nthree\nfour\nfive\n';
    const newText = 'one\n2\nthree\nfour!\nsix\nseven\n';
    const rows = allLineRows(buildDiff(oldText, newText).rows);
    assert.deepStrictEqual(rows.flatMap((r) => (r.left ? [text(r.left)] : [])), splitLines(oldText));
    assert.deepStrictEqual(rows.flatMap((r) => (r.right ? [text(r.right)] : [])), splitLines(newText));
  });

  test('a large file with many scattered edits is diffed line by line, not replaced wholesale', () => {
    // 800 edits over 8000 lines: far past what a full-width Myers trace could
    // hold under its memory cap, so this pins the per-step diagonal slicing.
    const oldLines = Array.from({ length: 8000 }, (_, i) => `const value${i} = compute(${i});`);
    const newLines = oldLines.map((l, i) => (i % 10 === 0 ? l.replace('compute', 'calc') : l));
    const model = buildDiff(oldLines.join('\n'), newLines.join('\n'));
    assert.deepStrictEqual([model.removed, model.added, model.modified], [0, 0, 800]);
  });

  test('identical texts collapse into a single gap', () => {
    const body = Array.from({ length: 20 }, (_, i) => `line ${i}`).join('\n');
    const model = buildDiff(body, body);
    assert.strictEqual(model.rows.length, 1);
    assert.strictEqual(model.rows[0].kind, 'gap');
  });
});

suite('lineDiff — collapseUnchanged', () => {
  const lines = Array.from({ length: 30 }, (_, i) => `line ${i}`);

  test('keeps 3 lines of context around a change and hides the rest', () => {
    const changed = [...lines];
    changed[15] = 'CHANGED LINE CONTENT';
    const rows = buildDiff(lines.join('\n'), changed.join('\n')).rows;
    const kinds = rows.map((r) => r.kind);
    assert.strictEqual(kinds[0], 'gap');
    assert.strictEqual(kinds[kinds.length - 1], 'gap');
    const visible = rows.filter((r): r is DiffLineRow => r.kind === 'line');
    // 3 context + the removed/added row + 3 context.
    assert.strictEqual(visible.length, 7);
  });

  test('a run that would hide a single row stays visible', () => {
    const changedA = [...lines.slice(0, 9)];
    changedA[0] = 'X';
    changedA[8] = 'Y';
    // Between rows 0 and 8 sit 7 unchanged rows: 3 + 3 kept leaves 1 → shown.
    const rows = buildDiff(lines.slice(0, 9).join('\n'), changedA.join('\n')).rows;
    assert.ok(rows.every((r) => r.kind === 'line'));
  });

  test('gap ids are distinct', () => {
    const plain: DiffLineRow[] = lines.map((l, i) => ({
      kind: 'line',
      left: { lineNo: i + 1, tone: 'equal', segments: [{ text: l, changed: false }] },
      right: { lineNo: i + 1, tone: 'equal', segments: [{ text: l, changed: false }] },
    }));
    plain[15] = { kind: 'line', left: null, right: { lineNo: 16, tone: 'added', segments: [{ text: 'n', changed: true }] } };
    const ids = collapseUnchanged(plain).flatMap((r) => (r.kind === 'gap' ? [r.gapId] : []));
    assert.strictEqual(new Set(ids).size, ids.length);
    assert.strictEqual(ids.length, 2);
  });
});

suite('lineDiff — buildAddedFile', () => {
  test('every line is an added right-side cell', () => {
    const model = buildAddedFile('a\nb\n');
    assert.strictEqual(model.added, 2);
    assert.ok(model.rows.every((r) => r.kind === 'line' && r.left === null && r.right?.tone === 'added'));
  });
});
