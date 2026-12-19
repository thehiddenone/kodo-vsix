/**
 * The side-by-side text diff behind `DiffPanel` — written from the ground up
 * (no diff library), pure and DOM-free so it is unit-tested directly
 * (`src/test/line-diff.test.ts`).
 *
 * Pipeline, for an old and a new text:
 *
 * 1. {@link diffSequences} — Myers' O((N+M)·D) shortest edit script over the
 *    two line arrays (common prefix/suffix trimmed first; a pathological
 *    edit distance falls back to "delete the middle, insert the middle"
 *    instead of burning memory).
 * 2. Every maximal run of deletes+inserts between two equal lines is a
 *    *change block*. Inside it, {@link pairModifiedLines} pairs a removed
 *    line with an added line when at least {@link MODIFIED_LINE_THRESHOLD} of
 *    the OLD line's characters survive into the new one
 *    ({@link lineSimilarity}: character LCS ÷ old length, leading/trailing
 *    whitespace ignored on both sides so shared indentation alone never makes
 *    two unrelated lines look "modified"). Pairs keep their order (an
 *    alignment, not a matching), maximizing total similarity.
 * 3. A paired line is a `modified` row: both sides shown, with only the
 *    changed word tokens highlighted ({@link diffWords}). Unpaired removed and
 *    added lines between pairs are zipped side by side as full-line
 *    `removed`/`added` cells.
 * 4. {@link collapseUnchanged} hides unchanged rows more than
 *    {@link CONTEXT_LINES} away from any change behind an expandable gap row.
 */

/** A modified line keeps at least this share of the old line's characters. */
export const MODIFIED_LINE_THRESHOLD = 0.5;
/** Unchanged lines kept visible on each side of a change. */
export const CONTEXT_LINES = 3;
/** Change blocks larger than this (removed × added lines) skip pairing —
 *  every line is then shown as a plain removal/addition. */
const MAX_PAIRING_CELLS = 40_000;
/** Myers keeps, per edit step d, the 2d+3 diagonals backtracking reads; past
 *  this many cells in all (≈ D², so D ≈ 2800 edits, 32 MB) it falls back to a
 *  block replace of the untrimmed middle. */
const MAX_TRACE_CELLS = 8_000_000;

/** One step of an edit script; indices point into the two input arrays. */
export type EditOp =
  | { kind: 'equal'; a: number; b: number }
  | { kind: 'delete'; a: number }
  | { kind: 'insert'; b: number };

/** A run of a line's text, `changed` when it is the part the edit touched. */
export interface DiffSegment {
  text: string;
  changed: boolean;
}

/** How one side of a row is painted: `removed`/`added` fill the whole line,
 *  `modified` highlights only its changed segments. */
export type DiffTone = 'equal' | 'removed' | 'added' | 'modified';

/** One side (old = left, new = right) of a visible row. `lineNo` is 1-based. */
export interface DiffCell {
  lineNo: number;
  tone: DiffTone;
  segments: DiffSegment[];
}

/** A visible row; a null side is an empty filler (the line exists only on
 *  the other side). */
export interface DiffLineRow {
  kind: 'line';
  left: DiffCell | null;
  right: DiffCell | null;
}

/** A run of unchanged rows hidden behind a "⋯ N unchanged lines" row. */
export interface DiffGapRow {
  kind: 'gap';
  /** Stable within one diff: the gap's ordinal, for expand state. */
  gapId: number;
  rows: DiffLineRow[];
}

export type DiffRow = DiffLineRow | DiffGapRow;

/** A diff ready to render, plus the counts shown in the panel's header. */
export interface DiffModel {
  rows: DiffRow[];
  removed: number;
  added: number;
  modified: number;
}

/** Split text into lines on any line ending; a trailing line ending does not
 *  start an extra empty line, and the empty text has no lines at all. */
export function splitLines(text: string): string[] {
  if (text === '') {
    return [];
  }
  const lines = text.split(/\r\n|\r|\n/);
  if (lines[lines.length - 1] === '') {
    lines.pop();
  }
  return lines;
}

/**
 * Myers' shortest edit script turning `a` into `b`. The common prefix and
 * suffix are matched up front; the middle runs the greedy forward search
 * with one snapshot of the furthest-reaching array per edit step, then
 * backtracks. Deletes are emitted before inserts within a run.
 */
export function diffSequences<T>(a: readonly T[], b: readonly T[]): EditOp[] {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) {
    start++;
  }
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }

  const ops: EditOp[] = [];
  for (let i = 0; i < start; i++) {
    ops.push({ kind: 'equal', a: i, b: i });
  }
  ops.push(...myersMiddle(a, b, start, endA, start, endB));
  for (let i = 0; endA + i < a.length; i++) {
    ops.push({ kind: 'equal', a: endA + i, b: endB + i });
  }
  return ops;
}

function myersMiddle<T>(
  a: readonly T[],
  b: readonly T[],
  a0: number,
  a1: number,
  b0: number,
  b1: number,
): EditOp[] {
  const n = a1 - a0;
  const m = b1 - b0;
  if (n === 0 || m === 0) {
    return blockReplace(a0, a1, b0, b1);
  }
  const max = n + m;
  const offset = max + 1;
  const width = 2 * max + 3;
  const v = new Int32Array(width);
  // trace[d] = v's diagonals -d-1..d+1 before step d (index k + d + 1).
  const trace: Int32Array[] = [];
  let traceCells = 0;
  for (let d = 0; d <= max; d++) {
    traceCells += 2 * d + 3;
    if (traceCells > MAX_TRACE_CELLS) {
      return blockReplace(a0, a1, b0, b1);
    }
    trace.push(v.slice(offset - d - 1, offset + d + 2));
    for (let k = -d; k <= d; k += 2) {
      let x: number;
      if (k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1])) {
        x = v[offset + k + 1];
      } else {
        x = v[offset + k - 1] + 1;
      }
      let y = x - k;
      while (x < n && y < m && a[a0 + x] === b[b0 + y]) {
        x++;
        y++;
      }
      v[offset + k] = x;
      if (x >= n && y >= m) {
        return backtrack(trace, n, m, a0, b0);
      }
    }
  }
  return blockReplace(a0, a1, b0, b1);
}

function backtrack(trace: Int32Array[], n: number, m: number, a0: number, b0: number): EditOp[] {
  const reversed: EditOp[] = [];
  let x = n;
  let y = m;
  for (let d = trace.length - 1; d >= 0; d--) {
    const slice = trace[d];
    const at = (k: number) => slice[k + d + 1];
    const k = x - y;
    const prevK = k === -d || (k !== d && at(k - 1) < at(k + 1)) ? k + 1 : k - 1;
    const prevX = d === 0 ? 0 : at(prevK);
    const prevY = d === 0 ? 0 : prevX - prevK;
    while (x > prevX && y > prevY) {
      x--;
      y--;
      reversed.push({ kind: 'equal', a: a0 + x, b: b0 + y });
    }
    if (d > 0) {
      if (x === prevX) {
        reversed.push({ kind: 'insert', b: b0 + prevY });
      } else {
        reversed.push({ kind: 'delete', a: a0 + prevX });
      }
    }
    x = prevX;
    y = prevY;
  }
  return groupRuns(reversed.reverse());
}

/** Reorder each maximal non-equal run so its deletes precede its inserts —
 *  the shape change-block handling expects. */
function groupRuns(ops: EditOp[]): EditOp[] {
  const out: EditOp[] = [];
  let dels: EditOp[] = [];
  let ins: EditOp[] = [];
  const flush = () => {
    out.push(...dels, ...ins);
    dels = [];
    ins = [];
  };
  for (const op of ops) {
    if (op.kind === 'equal') {
      flush();
      out.push(op);
    } else if (op.kind === 'delete') {
      dels.push(op);
    } else {
      ins.push(op);
    }
  }
  flush();
  return out;
}

function blockReplace(a0: number, a1: number, b0: number, b1: number): EditOp[] {
  const ops: EditOp[] = [];
  for (let i = a0; i < a1; i++) {
    ops.push({ kind: 'delete', a: i });
  }
  for (let j = b0; j < b1; j++) {
    ops.push({ kind: 'insert', b: j });
  }
  return ops;
}

/**
 * Share of the old line's characters that survive into the new line:
 * character LCS ÷ old length, both lines trimmed of leading/trailing
 * whitespace first. An old line that is blank after trimming scores 0 — it
 * has no content to keep.
 */
export function lineSimilarity(oldLine: string, newLine: string): number {
  const oldChars = oldLine.trim().split('');
  const newChars = newLine.trim().split('');
  if (oldChars.length === 0) {
    return 0;
  }
  let shared = 0;
  for (const op of diffSequences(oldChars, newChars)) {
    if (op.kind === 'equal') {
      shared++;
    }
  }
  return shared / oldChars.length;
}

/** Split a line into word, whitespace and single-punctuation tokens — the
 *  unit a modified line's highlight works in. */
export function tokenize(line: string): string[] {
  return line.match(/[\p{L}\p{N}_]+|\s+|[^\p{L}\p{N}_\s]/gu) ?? [];
}

/** Word-level highlight of a modified line pair: removed tokens marked on the
 *  left, added tokens on the right, adjacent runs merged. */
export function diffWords(oldLine: string, newLine: string): { left: DiffSegment[]; right: DiffSegment[] } {
  const a = tokenize(oldLine);
  const b = tokenize(newLine);
  const left: DiffSegment[] = [];
  const right: DiffSegment[] = [];
  for (const op of diffSequences(a, b)) {
    if (op.kind === 'equal') {
      pushSegment(left, a[op.a], false);
      pushSegment(right, b[op.b], false);
    } else if (op.kind === 'delete') {
      pushSegment(left, a[op.a], true);
    } else {
      pushSegment(right, b[op.b], true);
    }
  }
  return { left, right };
}

function pushSegment(segments: DiffSegment[], text: string, changed: boolean): void {
  const last = segments[segments.length - 1];
  if (last && last.changed === changed) {
    last.text += text;
  } else {
    segments.push({ text, changed });
  }
}

/**
 * Order-preserving pairing of a change block's removed and added lines: the
 * alignment that maximizes total {@link lineSimilarity} over pairs scoring
 * at least {@link MODIFIED_LINE_THRESHOLD}. Returns `[removedIndex,
 * addedIndex]` pairs, ascending in both. Blocks past
 * {@link MAX_PAIRING_CELLS} are not paired.
 */
export function pairModifiedLines(removed: readonly string[], added: readonly string[]): Array<[number, number]> {
  const k = removed.length;
  const l = added.length;
  if (k === 0 || l === 0 || k * l > MAX_PAIRING_CELLS) {
    return [];
  }
  const sim: number[][] = removed.map((r) => added.map((a) => lineSimilarity(r, a)));
  // best[i][j]: max total similarity pairing removed[i..] with added[j..].
  const best: number[][] = Array.from({ length: k + 1 }, () => new Array<number>(l + 1).fill(0));
  for (let i = k - 1; i >= 0; i--) {
    for (let j = l - 1; j >= 0; j--) {
      let score = Math.max(best[i + 1][j], best[i][j + 1]);
      if (sim[i][j] >= MODIFIED_LINE_THRESHOLD) {
        score = Math.max(score, sim[i][j] + best[i + 1][j + 1]);
      }
      best[i][j] = score;
    }
  }
  const pairs: Array<[number, number]> = [];
  let i = 0;
  let j = 0;
  while (i < k && j < l) {
    if (sim[i][j] >= MODIFIED_LINE_THRESHOLD && best[i][j] === sim[i][j] + best[i + 1][j + 1]) {
      pairs.push([i, j]);
      i++;
      j++;
    } else if (best[i][j] === best[i + 1][j]) {
      i++;
    } else {
      j++;
    }
  }
  return pairs;
}

function wholeCell(lineNo: number, tone: DiffTone, text: string): DiffCell {
  return { lineNo, tone, segments: [{ text, changed: tone === 'removed' || tone === 'added' }] };
}

/** Rows for one change block (old lines `a0..` removed, new lines `b0..`
 *  added), before context collapsing. */
function changeBlockRows(
  oldLines: readonly string[],
  newLines: readonly string[],
  removedIdx: readonly number[],
  addedIdx: readonly number[],
  counts: { removed: number; added: number; modified: number },
): DiffLineRow[] {
  const removed = removedIdx.map((i) => oldLines[i]);
  const added = addedIdx.map((j) => newLines[j]);
  const pairs = pairModifiedLines(removed, added);
  const rows: DiffLineRow[] = [];
  const zip = (r0: number, r1: number, s0: number, s1: number) => {
    const n = Math.max(r1 - r0, s1 - s0);
    for (let t = 0; t < n; t++) {
      const ri = r0 + t;
      const si = s0 + t;
      rows.push({
        kind: 'line',
        left: ri < r1 ? wholeCell(removedIdx[ri] + 1, 'removed', removed[ri]) : null,
        right: si < s1 ? wholeCell(addedIdx[si] + 1, 'added', added[si]) : null,
      });
    }
    counts.removed += r1 - r0;
    counts.added += s1 - s0;
  };
  let r = 0;
  let s = 0;
  for (const [pi, pj] of pairs) {
    zip(r, pi, s, pj);
    const words = diffWords(removed[pi], added[pj]);
    rows.push({
      kind: 'line',
      left: { lineNo: removedIdx[pi] + 1, tone: 'modified', segments: words.left },
      right: { lineNo: addedIdx[pj] + 1, tone: 'modified', segments: words.right },
    });
    counts.modified++;
    r = pi + 1;
    s = pj + 1;
  }
  zip(r, removed.length, s, added.length);
  return rows;
}

function isUnchanged(row: DiffRow): row is DiffLineRow {
  return row.kind === 'line' && row.left?.tone === 'equal';
}

/**
 * Hide unchanged rows more than `context` rows away from a change behind gap
 * rows. A run that would hide fewer than 2 rows stays visible (a one-line
 * gap row saves nothing). A diff with no changes at all collapses into one
 * gap.
 */
export function collapseUnchanged(rows: readonly DiffLineRow[], context: number = CONTEXT_LINES): DiffRow[] {
  const out: DiffRow[] = [];
  let gapId = 0;
  let i = 0;
  while (i < rows.length) {
    if (!isUnchanged(rows[i])) {
      out.push(rows[i]);
      i++;
      continue;
    }
    let j = i;
    while (j < rows.length && isUnchanged(rows[j])) {
      j++;
    }
    const atStart = i === 0;
    const atEnd = j === rows.length;
    const keepHead = atStart ? 0 : context;
    const keepTail = atEnd ? 0 : context;
    const hidden = j - i - keepHead - keepTail;
    if (hidden < 2) {
      out.push(...rows.slice(i, j));
    } else {
      out.push(...rows.slice(i, i + keepHead));
      out.push({ kind: 'gap', gapId: gapId++, rows: rows.slice(i + keepHead, j - keepTail) });
      out.push(...rows.slice(j - keepTail, j));
    }
    i = j;
  }
  return out;
}

/** The full side-by-side model of `oldText` → `newText`. */
export function buildDiff(oldText: string, newText: string, context: number = CONTEXT_LINES): DiffModel {
  const oldLines = splitLines(oldText);
  const newLines = splitLines(newText);
  const counts = { removed: 0, added: 0, modified: 0 };
  const rows: DiffLineRow[] = [];
  let removedIdx: number[] = [];
  let addedIdx: number[] = [];
  const flush = () => {
    if (removedIdx.length > 0 || addedIdx.length > 0) {
      rows.push(...changeBlockRows(oldLines, newLines, removedIdx, addedIdx, counts));
      removedIdx = [];
      addedIdx = [];
    }
  };
  for (const op of diffSequences(oldLines, newLines)) {
    if (op.kind === 'equal') {
      flush();
      rows.push({
        kind: 'line',
        left: wholeCell(op.a + 1, 'equal', oldLines[op.a]),
        right: wholeCell(op.b + 1, 'equal', newLines[op.b]),
      });
    } else if (op.kind === 'delete') {
      removedIdx.push(op.a);
    } else {
      addedIdx.push(op.b);
    }
  }
  flush();
  return { rows: collapseUnchanged(rows, context), ...counts };
}

/** A brand-new file: every line added, right side only, nothing collapsed. */
export function buildAddedFile(newText: string): DiffModel {
  const rows: DiffLineRow[] = splitLines(newText).map((text, i) => ({
    kind: 'line',
    left: null,
    right: wholeCell(i + 1, 'added', text),
  }));
  return { rows, removed: 0, added: rows.length, modified: 0 };
}
