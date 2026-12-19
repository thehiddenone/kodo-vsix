import { Fragment } from 'preact';
import type { JSX } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { buildAddedFile, buildDiff, type DiffCell, type DiffLineRow, type DiffModel } from './lineDiff';
import { styles } from './styles';
import type { FileReviewSelection } from './types';

/**
 * Kōdo's own side-by-side diff, shown as an overlay over the session view
 * instead of VS Code's diff editor in a new tab. Two callers (App.tsx):
 *
 * - a tool call's diff link (`DiffLink` → host reads the two files →
 *   `diff_view_open`): covers the whole session view;
 * - the Edit Control review gate (`file_review_request`, WS_PROTOCOL.md
 *   §6.5b): opens by itself and stops above the pending decision box
 *   (`bottomInset`), so its buttons stay usable. Closing it with [X] only
 *   hides it — the box's "Show diff" button brings it back; it is never a
 *   decision.
 *
 * The rows come from `lineDiff.ts`: removed lines red, added lines green, a
 * modified line (≥ 50% of the old line's characters kept) on both sides with
 * only its changed words marked. A new file (`oldText === null`) is one
 * full-width, all-green pane. Long lines wrap; both halves of a row share one
 * CSS grid row, so they stay level.
 *
 * Selection is locked to the side the drag started on (the other side's
 * cells turn `user-select: none` on mousedown), so a drag never mixes old and
 * new text. In review mode, a selection on the new (right) side is reported
 * through `onSelection` as the 1-based line range plus the exact selected
 * text — what "+ Add feedback" anchors a note to — and each right-side cell
 * carries a `data-vscode-context` that enables the native right-click
 * "Add Feedback" item (package.json `webview/context` → `kodo.addFeedback`).
 */

type Side = 'old' | 'new';

export interface DiffPanelReview {
  requestId: string;
  /** Mirrors the live selection, for the right-click menu's `when` clause. */
  hasSelection: boolean;
}

interface DiffPanelProps {
  title: string;
  /** Old text, or null for a new file (single all-green pane). */
  oldText: string | null;
  newText: string;
  /** Pixels left uncovered at the bottom of the view (a pending decision box). */
  bottomInset: number;
  /** Set while this diff is a pending edit review: enables feedback selection. */
  review: DiffPanelReview | null;
  onSelection: (selection: FileReviewSelection) => void;
  onClose: () => void;
}

const NO_SELECTION: FileReviewSelection = { hasSelection: false, lineFrom: 0, lineTo: 0, targetedCode: '' };

function sideOf(node: Node | null): Side | null {
  const el = node instanceof Element ? node : node?.parentElement;
  const side = el?.closest<HTMLElement>('[data-side]')?.dataset.side;
  return side === 'old' || side === 'new' ? side : null;
}

/** Read the document selection as a new-side line range. Only right-side
 *  code cells (`data-new-line`) count; a range that starts anywhere else, or
 *  lies outside `container`, is no selection. */
function readNewSideSelection(container: HTMLElement): FileReviewSelection {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) {
    return NO_SELECTION;
  }
  const range = sel.getRangeAt(0);
  if (!container.contains(range.commonAncestorContainer) || sideOf(range.startContainer) !== 'new') {
    return NO_SELECTION;
  }
  let lineFrom = Infinity;
  let lineTo = -Infinity;
  const parts: string[] = [];
  for (const cell of Array.from(container.querySelectorAll<HTMLElement>('[data-new-line]'))) {
    if (!range.intersectsNode(cell)) {
      continue;
    }
    // A range that merely touches the start of the next cell (e.g. a drag
    // that ends at column 0) does not select that cell's line.
    if (range.endOffset === 0 && cell.contains(range.endContainer) && !cell.contains(range.startContainer)) {
      continue;
    }
    const part = document.createRange();
    part.selectNodeContents(cell);
    if (range.compareBoundaryPoints(Range.START_TO_START, part) > 0) {
      part.setStart(range.startContainer, range.startOffset);
    }
    if (range.compareBoundaryPoints(Range.END_TO_END, part) < 0) {
      part.setEnd(range.endContainer, range.endOffset);
    }
    const line = Number(cell.dataset.newLine);
    lineFrom = Math.min(lineFrom, line);
    lineTo = Math.max(lineTo, line);
    parts.push(part.toString());
  }
  if (lineFrom === Infinity) {
    return NO_SELECTION;
  }
  return { hasSelection: true, lineFrom, lineTo, targetedCode: parts.join('\n') };
}

function toneStyle(cell: DiffCell): JSX.CSSProperties {
  if (cell.tone === 'removed') {
    return styles.diffPanelRemovedLine;
  }
  if (cell.tone === 'added') {
    return styles.diffPanelAddedLine;
  }
  return {};
}

interface SideCellsProps {
  cell: DiffCell | null;
  side: Side;
  locked: boolean;
  isLeftHalf: boolean;
  vscodeContext: string | undefined;
}

/** The line-number and code cells of one side of a row. */
function SideCells({ cell, side, locked, isLeftHalf, vscodeContext }: SideCellsProps) {
  const lock: JSX.CSSProperties = locked ? { userSelect: 'none' } : {};
  const divider = isLeftHalf ? styles.diffPanelCodeLeft : {};
  if (cell === null) {
    return (
      <>
        <div data-side={side} style={{ ...styles.diffPanelLineNo, ...styles.diffPanelFiller }} />
        <div data-side={side} style={{ ...styles.diffPanelCode, ...divider, ...styles.diffPanelFiller, ...lock }} />
      </>
    );
  }
  const tone = toneStyle(cell);
  const textHighlight = side === 'old' ? styles.diffPanelRemovedText : styles.diffPanelAddedText;
  return (
    <>
      <div data-side={side} style={{ ...styles.diffPanelLineNo, ...tone }}>
        {cell.lineNo}
      </div>
      <div
        data-side={side}
        data-new-line={side === 'new' ? cell.lineNo : undefined}
        data-vscode-context={vscodeContext}
        style={{ ...styles.diffPanelCode, ...divider, ...tone, ...lock }}
      >
        {cell.segments.map((seg, i) =>
          cell.tone === 'modified' && seg.changed ? (
            <span key={i} style={textHighlight}>
              {seg.text}
            </span>
          ) : (
            <Fragment key={i}>{seg.text}</Fragment>
          ),
        )}
        {/* An empty line still needs a line box to be selectable. */}
        {cell.segments.every((s) => s.text === '') && '\n'}
      </div>
    </>
  );
}

export function DiffPanel({ title, oldText, newText, bottomInset, review, onSelection, onClose }: DiffPanelProps) {
  const singlePane = oldText === null;
  const model: DiffModel = useMemo(
    () => (oldText === null ? buildAddedFile(newText) : buildDiff(oldText, newText)),
    [oldText, newText],
  );
  const [expanded, setExpanded] = useState<ReadonlySet<number>>(new Set());
  const [lockedSide, setLockedSide] = useState<Side | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const lastReported = useRef<FileReviewSelection>(NO_SELECTION);

  useEffect(() => setExpanded(new Set()), [model]);

  // Feedback selection — review mode only. selectionchange fires on the
  // document for every caret move, so the reducer is only told about real
  // changes.
  const reviewing = review !== null;
  useEffect(() => {
    if (!reviewing) {
      return;
    }
    const onChange = () => {
      const grid = gridRef.current;
      if (!grid) {
        return;
      }
      const next = readNewSideSelection(grid);
      const prev = lastReported.current;
      if (
        next.hasSelection !== prev.hasSelection ||
        next.lineFrom !== prev.lineFrom ||
        next.lineTo !== prev.lineTo ||
        next.targetedCode !== prev.targetedCode
      ) {
        lastReported.current = next;
        onSelection(next);
      }
    };
    document.addEventListener('selectionchange', onChange);
    return () => document.removeEventListener('selectionchange', onChange);
  }, [reviewing, onSelection]);

  const handleMouseDown = (e: MouseEvent) => {
    if (e.button !== 0) {
      return; // a right-click must not disturb the selection it acts on
    }
    const side = sideOf(e.target as Node);
    if (side !== null && side !== lockedSide) {
      setLockedSide(side);
    }
  };

  const vscodeContext = review
    ? JSON.stringify({ kodoReviewRequestId: review.requestId, kodoDiffHasSelection: review.hasSelection })
    : undefined;

  const renderLine = (row: DiffLineRow, key: string) => (
    <Fragment key={key}>
      {!singlePane && (
        <SideCells cell={row.left} side="old" locked={lockedSide === 'new'} isLeftHalf vscodeContext={undefined} />
      )}
      <SideCells
        cell={row.right}
        side="new"
        locked={lockedSide === 'old'}
        isLeftHalf={false}
        vscodeContext={vscodeContext}
      />
    </Fragment>
  );

  const unchanged = !singlePane && model.removed + model.added + model.modified === 0;

  return (
    <div style={{ ...styles.diffPanel, bottom: `${bottomInset}px` }}>
      <div style={styles.diffPanelHeader}>
        <span style={styles.diffPanelTitle} title={title}>
          {title}
        </span>
        <span style={styles.diffPanelStats}>
          {singlePane ? (
            <span style={styles.diffPanelStatAdded}>new file, {model.added} lines</span>
          ) : (
            <>
              <span style={styles.diffPanelStatRemoved}>−{model.removed}</span>{' '}
              <span style={styles.diffPanelStatAdded}>+{model.added}</span>{' '}
              <span>~{model.modified}</span>
            </>
          )}
        </span>
        <button style={styles.diffPanelClose} onClick={onClose} title="Close the diff">
          ✕
        </button>
      </div>
      {unchanged && <div style={styles.diffPanelNote}>No differences — the two versions are identical.</div>}
      {review && (
        <div style={styles.diffPanelNote}>
          Select text {singlePane ? 'in the file' : 'on the right (new) side'}, then click <strong>+ Add feedback</strong>{' '}
          below, or right-click the selection and choose <strong>Add Feedback</strong>.
        </div>
      )}
      <div style={styles.diffPanelBody}>
        <div
          ref={gridRef}
          style={{
            ...styles.diffPanelGrid,
            gridTemplateColumns: singlePane ? 'max-content 1fr' : 'max-content 1fr max-content 1fr',
          }}
          onMouseDown={handleMouseDown}
        >
          {model.rows.map((row, i) => {
            if (row.kind === 'line') {
              return renderLine(row, `r${i}`);
            }
            if (expanded.has(row.gapId)) {
              return <Fragment key={`g${row.gapId}`}>{row.rows.map((r, j) => renderLine(r, `g${row.gapId}-${j}`))}</Fragment>;
            }
            return (
              <div
                key={`g${row.gapId}`}
                style={styles.diffPanelGap}
                onClick={() => setExpanded(new Set([...expanded, row.gapId]))}
                title="Show these lines"
              >
                ⋯ {row.rows.length} unchanged lines
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
