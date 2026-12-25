// Shared data, state, and action types for the Kōdo WebView.
import type { BenchmarkActivity, BenchmarkView } from '../benchmark-view';
import type {
  ActiveScreening,
  PermissionScreening,
  ScreeningInfo,
  ScreeningStage,
  SecurityReview,
} from '../command-screening';
import type { SamplingParamSpec, SamplingValues, ThinkingFamily } from '../llm-registry-types';
import type { NoteRef } from '../note-refs';
import type { ParamChange } from './paramChanges';

/** Edit Control posture the Edit toggle cycles through. `smart` is the default. */
export type EditControl = 'review_all' | 'allow_all' | 'smart';
/** Tool Control posture the Tool Control toggle cycles through. `smart` is the default. */
export type CommandControl = 'defensive' | 'permissive' | 'smart';

/** Coerce an untyped wire value into a valid {@link EditControl} (default smart). */
export function coerceEditControl(value: unknown): EditControl {
  return value === 'review_all' || value === 'allow_all' ? value : 'smart';
}

/** Coerce the host's `mode_state` agent catalog into rows.
 *
 *  The message is host-produced and therefore trusted; this exists to satisfy
 *  the `unknown`-typed message field, not to defend against the host. */
export function coerceAgentRows(value: unknown): AgentRow[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.flatMap((entry) => {
    if (typeof entry !== 'object' || entry === null) {
      return [];
    }
    const row = entry as Record<string, unknown>;
    const name = typeof row.name === 'string' ? row.name : '';
    if (!name) {
      return [];
    }
    return [
      {
        name,
        label: typeof row.label === 'string' && row.label ? row.label : name,
        description: typeof row.description === 'string' ? row.description : '',
        rank: typeof row.rank === 'number' ? row.rank : 0,
      },
    ];
  });
}

/** Coerce an untyped wire value into a valid {@link CommandControl} (default smart). */
export function coerceCommandControl(value: unknown): CommandControl {
  return value === 'defensive' || value === 'permissive' ? value : 'smart';
}

/** One "Clock format" preset offered by the Show Timestamps settings section —
 *  `ymd`/`mdy`/`dmy` is the date field order, `_12h`/`_24h` the clock style.
 *  Rendered by {@link formatTimestamp} in `format.ts`; the same six keys are
 *  hardcoded (value + label) into `settings-webview/GeneralSection.tsx`'s options list,
 *  which can't import this module (see that file's `CLOCK_FORMAT_OPTIONS`). */
export type ClockFormatPreset = 'ymd_24h' | 'ymd_12h' | 'mdy_24h' | 'mdy_12h' | 'dmy_24h' | 'dmy_12h';

/** Coerce an untyped wire value into a valid {@link ClockFormatPreset} (default `ymd_24h`). */
export function coerceClockFormatPreset(value: unknown): ClockFormatPreset {
  return value === 'ymd_24h' || value === 'ymd_12h' || value === 'mdy_24h'
    || value === 'mdy_12h' || value === 'dmy_24h' || value === 'dmy_12h'
    ? value
    : 'ymd_24h';
}

/** The "Auto-scroll" mode backing the General section's radio choice —
 *  `off` never auto-scrolls; `auto` sticks to the bottom while the user is
 *  there and stops the moment they scroll up (see App.tsx's stream-scroll
 *  effect); `always` force-scrolls to the bottom on every new chunk of
 *  content, ignoring manual scroll position entirely. */
export type AutoScrollMode = 'off' | 'auto' | 'always';

/** Coerce an untyped wire value into a valid {@link AutoScrollMode} (default `auto`). */
export function coerceAutoScrollMode(value: unknown): AutoScrollMode {
  return value === 'off' || value === 'auto' || value === 'always' ? value : 'auto';
}

/**
 * The "Show Timestamps" flags (kodo-vsix-only — never sent to or read by the
 * kodo server): whether a timestamp line is rendered above each primary
 * content block, which IANA zone to render it in (`'system'` resolves to the
 * runtime's local zone; `'UTC'` or any curated zone id from
 * `settings-webview/GeneralSection.tsx`'s `TIMEZONE_OPTIONS` list is used as-is), and which
 * {@link ClockFormatPreset} to render it with. Persisted host-side to
 * `~/.kodo/etc/ui-settings.json` (extension.ts's `_readUiSettings`/
 * `_writeUiSettings`) and pushed to every open session webview as a
 * `ui_settings` message (see `session-controller.ts`'s `postUiSettings`).
 */
/**
 * One selectable top-level agent, mirroring the host's `top_agents.list.ack`
 * catalog (kodo/doc/WS_PROTOCOL.md §7.4g).
 *
 * Declared here rather than imported from `src/session/types.ts`: the webview
 * is a separate bundle and shares no module graph with the extension host —
 * the `mode_state` message is the only contract between them.
 */
export interface AgentRow {
  name: string;
  label: string;
  description: string;
  rank: number;
}

export interface UiSettings {
  showTimestamps: boolean;
  timezone: string;
  clockFormat: ClockFormatPreset;
  /** Whether Enter (alone) sends the prompt and Shift+Enter adds a newline
   *  (`true`, the default — preserves the input box's original behavior), or
   *  the reverse (`false`: Enter adds a newline, Shift+Enter sends). Read by
   *  `App.tsx`'s `handleKeyDown`. Backs the "General" section's "How to
   *  submit a prompt" radio choice. */
  enterSubmits: boolean;
  /** See {@link AutoScrollMode}. Backs the "General" section's "Auto-scroll"
   *  radio choice; read by App.tsx's stream-scroll effect. */
  autoScroll: AutoScrollMode;
}

/** Flags-off, system-zone, ISO-order-24h, Enter-sends, Auto-scroll-on
 *  default — matches extension.ts's `_DEFAULT_UI_SETTINGS` and
 *  settings-webview/reducer.ts's initial `uiSettings`. */
export const DEFAULT_UI_SETTINGS: UiSettings = {
  showTimestamps: false,
  timezone: 'system',
  clockFormat: 'ymd_24h',
  enterSubmits: true,
  autoScroll: 'auto',
};

export interface LastCallTokens {
  input: number;
  output: number;
  cache_write: number;
  cache_read: number;
}

export interface FileEventData {
  path: string;
  kind: string;
}

/** One outstanding finding the approval gate offers for individual resolution
 *  — see the identical shape in `src/session/types.ts`. */
export interface GateFinding {
  id: string;
  kind: string;
  description: string;
  reportedBy: string;
  /** `path:line` per location; empty for an unanchored finding. */
  locations: string[];
}

export interface GateData {
  gateId: string;
  gateType: string;
  summary: string;
  /** Every file the decision covers — see the identical field in
   *  `src/session/types.ts`. Accepting settles the whole set at once; per-file
   *  acceptance would permit a half-accepted, unbuildable change. */
  paths: string[];
  /** Findings still outstanding against this work product, which the user may
   *  tick off as done while responding. Empty unless the user is its only
   *  reviewer — with a critic the gate fires on an empty backlog. */
  findings: GateFinding[];
}

/** One question in an ask_user batch. `options` are plain answer strings, the
 *  agent's top choice first; the UI always appends a free-text option itself.
 *  An empty `options` list means free-text-only. */
export interface AskUserQuestion {
  question: string;
  kind: 'single_choice' | 'multi_choice';
  options: string[];
}

/** The user's confirmed answer to one question: the selected option texts
 *  (verbatim) plus their free-text entry, or null when it wasn't used. */
export interface AskUserAnswer {
  selected: string[];
  free_text: string | null;
}

/** The outstanding prompt.question request (live, interactive). `toolCallId`
 *  correlates it with the persisted `ask_user` feed entry rebuilt from history. */
export interface QuestionData {
  requestId: string;
  toolCallId: string;
  questions: AskUserQuestion[];
}

/** One customer-visible parameter row shown in a permission prompt. */
export interface PermissionParamRow {
  name: string;
  value: string;
}

/** One "always allow" choice on a `security_review` entry, parallel to
 *  `review.parts`. `error` is why the last attempt failed, or ''. */
export interface ReviewRuleState {
  status: 'offered' | 'pending' | 'added';
  scope: 'session' | 'global' | null;
  error: string;
}

/** The generalized `(executable, subcommand)` shape a permission prompt may
 *  offer to permanently allow (doc/SECURITY_RULES_PLAN.md §2.2) — e.g.
 *  `{executable: 'git', subcommand: 'push'}` for `git push origin main`. A
 *  blank `subcommand` ("") means the executable alone is the shape. */
export interface RuleOffer {
  executable: string;
  subcommand: string;
}

/** One elementary command within a (possibly compound) `run_command` ask
 *  that still needs the user's attention (doc/SECURITY_RULES_PLAN.md §2.6).
 *  A simple, single-command ask carries exactly one; a pipeline/`&&`/`;`
 *  chain may carry several, each independently checkable. */
export interface PermissionPart {
  /** One user-facing sentence explaining why this part asks. */
  reason: string;
  /** The rule shape this part may be permanently allowed as, or `null` when
   *  this part isn't offer-eligible — the panel only shows this part's
   *  "always allow" checkboxes when set. */
  ruleOffer: RuleOffer | null;
}

/** The outstanding prompt.permission request — the security layer wants the
 *  user to allow or deny one gated tool call. Transient (never a session
 *  entry): once decided, the tool call's own card/result records the outcome. */
export interface PermissionData {
  requestId: string;
  /** The gated tool_use id (correlates with the tool_call feed entry). */
  toolCallId: string;
  toolName: string;
  externalName: string;
  /** The tool's SecurityImpact label ("High", …). */
  risk: string;
  /** The agent's declared intent ("" when the tool carries none). */
  intent: string;
  /** The security layer's one-sentence reason for asking — a summary when
   *  `parts.length > 1`. */
  reason: string;
  params: PermissionParamRow[];
  /** True when the gated call was salvaged from a malformed (plain-text) tool
   *  call the model emitted instead of a proper tool call. The panel renders a
   *  distinct "recovered" banner so the user reviews the inferred tool. */
  recovered: boolean;
  /** Every elementary command that still needs the user's attention, in
   *  command order (doc/SECURITY_RULES_PLAN.md §2.6) — empty for an
   *  ordinary Allow/Deny-only prompt with no offer. */
  parts: PermissionPart[];
  /** What the sandbox blocked and what the security expert says, when the
   *  prompt comes from command screening; else null. */
  screening: PermissionScreening | null;
}

/** The outstanding prompt.stuck_alert request — the stuck-agent watchdog
 *  (doc/STUCK_DETECTION.md) wants to know whether to nudge a stalled agent.
 *  Transient (never a session entry): once decided, an "unstick" produces its
 *  own nudge entry recording the outcome. */
export interface StuckAlertData {
  requestId: string;
  agentName: string;
  displayName: string;
  /** One-sentence, user-facing description per matched red flag. */
  reasons: string[];
}

/** One place a finding points at. A finding carries a *list* of these: a
 *  cross-file defect ("the signature in a.py does not match the call in b.py")
 *  is one finding with two locations, not two unlinked ones. */
export interface ReviewFindingLocation {
  path: string;
  /** Null for a document-wide finding, and for the user's own feedback. */
  firstLine: number | null;
  lastLine: number | null;
  excerpt: string;
}

/** One defect a reviewer raised against a Guided-mode work product. */
export interface ReviewFinding {
  /** Stable identity, minted from the first location — it reads like a
   *  location but is only a name; `locations` is the current answer to
   *  "where". */
  id: string;
  kind: string;
  description: string;
  /** 'outstanding' (still to fix) or 'fixed'. */
  state: string;
  /** The critic that raised it, or 'user' for the user's own rejection. */
  reportedBy: string;
  locations: ReviewFindingLocation[];
}

/** One task in the session's work plan (kodo `doc/PLANNING.md`).
 *
 *  There is deliberately no 'failed' status: a plan only ever moves forward, and
 *  work that turns out to be misjudged is handled by replacing the whole plan
 *  once it is finished rather than by marking a task failed. Render exactly
 *  these three and nothing else. */
export type PlanTaskStatus = 'not_started' | 'in_progress' | 'done';

/** One row of the plan widget. */
export interface PlanTask {
  /** 1-based position, and the task's only identity — tasks are never
   *  inserted, removed or reordered once the plan exists. */
  id: number;
  title: string;
  status: string;
}

/** What produced the plan view being rendered. Server-side vocabulary; it never
 *  reaches a model, and exists only so the widget can title itself. */
export type PlanStateReason = 'created' | 'read' | 'step' | 'abandoned';

/** `create_file` writes a brand-new file (no diff, just the proposed
 *  content); `edit_file` is a genuine modification of an existing one
 *  (rendered as a diff of old vs. new). */
export type FileReviewMode = 'new_file' | 'modification';

/** One note the user attached to a rejected review. A line-anchored note
 *  (`generalFeedback: false`) always targets the new/proposed content — the
 *  old/removed side of a diff is never selectable; a general note
 *  (`generalFeedback: true`, added via "+ Add feedback" with nothing
 *  selected) carries no line reference at all and applies to the file as a
 *  whole. */
export type FileReviewFeedbackEntry =
  | { generalFeedback: true; feedback: string }
  | { generalFeedback: false; lineFrom: number; lineTo: number; targetedCode: string; feedback: string };

/** The outstanding prompt.edit_review request — the Edit Control review gate
 *  (WS_PROTOCOL.md §6.5b) wants the user to approve or reject a
 *  create_file/edit_file call before it writes anything. Transient (never a
 *  session entry): once decided, the gated tool call's own card records the
 *  outcome. The webview shows the proposed change in its own `DiffPanel`
 *  overlay (the full content for a new file, a side-by-side diff for a
 *  modification) — see {@link DiffViewData}. */
export interface FileReviewData {
  requestId: string;
  /** The gated tool_use id (correlates with the tool_call feed entry). */
  toolCallId: string;
  toolName: string;
  /** The agent-supplied path, verbatim. */
  path: string;
  mode: FileReviewMode;
  /** Current file content; always "" for a new file. */
  oldContent: string;
  /** The proposed content. */
  newContent: string;
}

/** Live selection in the review's `DiffPanel` — drives the in-panel
 *  "Add feedback" button. Only a selection on the new/proposed (right) side
 *  is ever reported; `DiffPanel` ignores the old side entirely, so this type
 *  carries no old-vs-new flag. */
export interface FileReviewSelection {
  hasSelection: boolean;
  lineFrom: number;
  lineTo: number;
  targetedCode: string;
}

/** Drives the feedback composer modal in `FileReviewPanel`. `editingIndex`
 *  is null while composing a brand-new draft or the target draft's index
 *  when re-opened by clicking an existing feedback chip; `initialText` seeds
 *  the modal's textarea (empty for a new draft, the draft's current text for
 *  an edit). `generalFeedback: false` anchors the draft to the live
 *  selection at the time "+ Add feedback" was clicked; `generalFeedback:
 *  true` — clicked with nothing selected — carries no line reference, for a
 *  note that applies to the file as a whole. */
export type FileReviewComposerData =
  | { editingIndex: number | null; generalFeedback: true; initialText: string }
  | {
      editingIndex: number | null;
      generalFeedback: false;
      lineFrom: number;
      lineTo: number;
      targetedCode: string;
      initialText: string;
    };

/**
 * What the `DiffPanel` overlay is showing, or null when it is closed.
 * `review` renders the pending {@link FileReviewData} (opened by itself on
 * `file_review_request`, re-opened by the review box's "Show diff" button);
 * `link` is a tool call's before/after diff, whose two files the host read
 * on `open_diff` and sent back as `diff_view_open`. Only one is shown at a
 * time: opening a link diff during a review replaces the review's diff until
 * it is closed.
 */
export type DiffViewData =
  | { kind: 'review' }
  | { kind: 'link'; label: string; oldText: string; newText: string };

/**
 * A session entry is a JSON object in the session array.
 *
 * exclude_from_context: false → rendered AND included when building LLM context.
 * exclude_from_context: true  → rendered only; excluded from LLM context.
 *
 * This array is display-only — the WebView never assembles LLM context itself,
 * the server's session.jsonl is the source of truth there — so the flag is an
 * architectural annotation, not a literal mechanism. `thinking_block` is
 * marked `true` on that basis even though the server now persists and
 * replays thinking as real LLM context (see kodo/doc/SESSIONS.md).
 *
 * Transient UI state (AwaitingIndicator, live streaming text) is never stored
 * as a session entry.
 */
/**
 * One customer-visible parameter row in a tool call's detail box. Projected by
 * the server from the tool's input/output via its visibility maps: `always`
 * rows are shown in full, `visible` rows are cropped client-side.
 */
export interface ToolCallDetailRow {
  name: string;
  value: string;
  source: 'input' | 'output';
  visibility: 'always' | 'visible';
}

/** A before/after file pair backing a tool call's "view diff" link. */
export interface DiffLinkData {
  label: string;
  prevPath: string;
  newPath: string;
}

/**
 * The mirror checkpoint commit a file-mutating tool call produced, backing its
 * undo/re-do and rollback/roll-forward controls. `root` names which per-root
 * `.kodo/checkpoints` mirror the `sha` belongs to.
 *
 * `index`/`currentIndex` are this checkpoint's and its root's positions in the
 * persisted, flat, chronological checkpoint list (`kodo.runtime._checkpoints.
 * CheckpointState`): `index <= currentIndex` means this entry is at or behind
 * the work tree's current state (eligible for undo/redo + "Rollback to this
 * state"); `index > currentIndex` means it's ahead (only "Roll forward to
 * this state" applies). `undone` toggles this entry's own link between
 * "undo this change" and "re-do this change". Both denormalized fields are
 * refreshed in lockstep across every entry sharing `root` whenever a
 * `checkpoint_state` event arrives (see reducer.ts).
 */
export interface CheckpointData {
  root: string;
  sha: string;
  parent: string;
  index: number;
  currentIndex: number;
  undone: boolean;
}

export type SessionEntry =
  | {
      type: 'user_message';
      content: string;
      attachments: AttachedFileRef[];
      /** Notes Kōdo attached to this prompt; empty unless that choice is on. */
      notes: NoteRef[];
      /** Client epoch-ms clock when sent (live) or the server's persisted `ts`
       *  parsed via `Date.parse` (history) — null only if that parse fails.
       *  Backs the opt-in "Show Timestamps" line; see `UiSettings`. */
      ts: number | null;
      exclude_from_context: false;
    }
  | {
      type: 'assistant_response';
      content: string;
      /** See `user_message.ts`. */
      ts: number | null;
      exclude_from_context: false;
    }
  | {
      type: 'tool_call';
      toolName: string;
      description: string;
      /** Correlates the post-dispatch detail event back to this entry. */
      toolCallId: string;
      /** See `user_message.ts` — stamped when the call entry is created (live)
       *  or read from history; never updated once set. */
      ts: number | null;
      /** Customer-visible input/output rows (empty until the detail arrives). */
      rows: ToolCallDetailRow[];
      /** Absolute path to the persisted Markdown doc, or null if not yet known. */
      detailFile: string | null;
      /** False when the engine had to repair the tool's output (null until known). */
      schemaCompliance: boolean | null;
      /** Whether the call succeeded: true ✓ / false ✗ / null = still running (no badge). */
      success: boolean | null;
      /** run_command's mandatory timeout (seconds); null for other tools / history. */
      timeoutSeconds: number | null;
      /** Client clock (ms) when execution actually began (set on 'tool_call_in_progress',
       *  not at card creation, so the bar excludes any judging/permission wait); drives
       *  the progress bar. null until execution starts, and for history. */
      startedAt: number | null;
      /** Before/after file pair for this call (e.g. edit_file), or null if none was captured. */
      diff: DiffLinkData | null;
      /** Mirror checkpoint backing the undo/rollback controls, or null if this call made none. */
      checkpoint: CheckpointData | null;
      /** How long the model spent streaming this call's arguments (ms), shown as
       *  "Generated content for <tool> in Xs, …". null when unknown (history / no toolgen). */
      toolgenDurationMs: number | null;
      /** How many characters the model streamed for this call's arguments (the raw
       *  measure; the UI renders it as an approximate token count / tok/s via
       *  completionLabel). null when unknown. */
      toolgenChars: number | null;
      /** Live narration the `web_search` agent produced while researching (doc/WEB_SEARCH.md §6),
       *  in order. Drives the "Web Search is in progress"/"Web Search Completed" collapsible block;
       *  always [] for every other tool. Replayed from a best-effort sidecar file on reload — may be
       *  incomplete if the run was aborted mid-flight. */
      webSearchNotes: string[];
      exclude_from_context: false;
    }
  // An ask_user question batch rendered as a sequence of question boxes.
  // Interactive while `answers` is null AND the live pendingQuestion matches
  // this entry (by toolCallId); frozen (read-only, selections shown) once
  // answered. Rebuilt after reload purely from the persisted tool call +
  // result — the questions/answers here mirror the LLM-visible tool I/O.
  | { type: 'ask_user'; toolCallId: string; questions: AskUserQuestion[]; answers: AskUserAnswer[] | null; exclude_from_context: false }
  | { type: 'thinking_block'; content: string; durationMs: number | null; exclude_from_context: true }
  | { type: 'status_response'; durationMs: number; inputTokens: number; outputTokens: number; contextTokens: number; exclude_from_context: true }
  // Sub-agent takeover dividers. 'start' marks a sub-agent taking over from the
  // main agent; 'end' marks the main agent resuming. Display-only.
  // `failed` is set on the 'end' divider when the sub-agent did not produce a
  // valid result (drives the red <kodo_crit> callout instead of green <kodo>).
  | { type: 'subsession_divider'; phase: 'start' | 'end'; displayName: string; parentDisplayName: string; failed?: boolean; exclude_from_context: true }
  // The structured task brief the engine handed a sub-agent on spawn. Rendered as
  // a distinct card (NOT the user's prompt bubble) even though it rides a user turn.
  | { type: 'subagent_task'; content: string; exclude_from_context: true }
  // Context-compaction divider: marks where the prior conversation was summarised
  // and the live LLM context reset. Everything above stays visible as history.
  | { type: 'compaction_divider'; summaryExcerpt: string; summary: string; tokensBefore: number; tokensAfter: number; exclude_from_context: true }
  // Dropped into the feed when the user clicks Stop mid-turn. Display-only
  // marker (never sent to the LLM) — the actual cancellation already happened
  // server-side (see 'interrupted' action).
  | { type: 'interrupted'; exclude_from_context: true }
  // A runtime error surfaced from the server (EVT_ERROR) — e.g. an LLM API
  // failure that aborted the turn. Display-only; anchors the failure in the
  // feed so it is never silent. Persisted as an "error" marker in
  // session.jsonl and replayed via session_history on reload.
  | { type: 'error_notice'; message: string; recoverable: boolean; exclude_from_context: true }
  // The user's own record of a just-granted Phase 2 "always allow" security
  // rule (WS_PROTOCOL.md §5.9d) — distinct from the gated tool call's own
  // card. `offer` is the exact granted shape (same {executable, subcommand}
  // as a permission prompt's RuleOffer — subcommand holds a resolved
  // absolute path for a workspace-escape/path rule). Persisted as a
  // "security_rule_added" marker and replayed via session_history on reload.
  | { type: 'security_rule_added'; scope: 'session' | 'global'; offer: RuleOffer; exclude_from_context: true }
  // One decision of the command-screening security expert (kodo
  // doc/COMMAND_SCREENING.md §9), with the "always allow" choices of an
  // `allow`. Persisted as a "security_review" marker and replayed on reload.
  | { type: 'security_review'; review: SecurityReview; rules: ReviewRuleState[]; exclude_from_context: true }
  // Any watchdog course-correction (doc/STUCK_DETECTION.md §2.5) — an
  // ordinary stall nudge, the missing-`return_result` reminder, or either
  // mid-stream detector's notice (cyclic-thinking §2.7, think-in-tool-call
  // §2.9, tool-call-cyclic §2.10). A real user- or assistant-role turn the
  // agent responds to/reads back, but rendered as a distinct notice (not a
  // fake user-typed bubble) — a yellow `<kodo_warn>` callout
  // (SessionEntryView.tsx). `uiText` is the user-facing explanation of what
  // Kōdo observed; `reasons` are the matched red-flag/detector codes; `mode`
  // is "auto" (autonomous/auto-unstuck) or "manual" (the user clicked
  // "Unstick it"); `source` identifies which detector fired
  // ("stall" | "missing_return_result" | "cyclic_thinking" |
  // "think_in_tool_call" | "tool_call_cyclic" | "repeated_tool_call") — used
  // live (not on replay) to decide whether a mid-stream buffer needs
  // flushing, see reducer.ts. Only the three mid-stream sources
  // (cyclic_thinking, think_in_tool_call, tool_call_cyclic) ever need that;
  // "stall", "missing_return_result" and "repeated_tool_call" all fire at a
  // round boundary with nothing buffered, so they need no branch of their own
  // (kodo doc/STUCK_DETECTION.md §2.11 for the last of those).
  // Persisted as a "nudge"-kind message and replayed via session_history.
  // Replaces the former 'agent_unstuck_nudge'/'cyclic_thinking_notice' pair
  // (unified 2026-08-03); old sessions with those kinds still replay as this
  // same type (kodo's `_history.py` backward-compat shim).
  | { type: 'nudge'; uiText: string; reasons: string[]; mode: string; source: string; exclude_from_context: true }
  // The stuck-agent watchdog gave up: an entry-agent turn stalled a second
  // consecutive time right after its one nudge, so the turn ended instead of
  // nudging (or asking) again. Display-only, like error_notice — rendered as
  // a <kodo_crit> callout. Persisted as an "agent_stuck_critical" marker and
  // replayed via session_history on reload.
  | { type: 'agent_stuck_critical'; message: string; exclude_from_context: true }
  // The mid-stream cyclic-thinking detector hit a *second* detected
  // repetition loop right after its one nudge (doc/STUCK_DETECTION.md §2.7),
  // so the turn ended instead of trying again. Display-only, mirroring
  // 'agent_stuck_critical' — a distinct type since the root cause and
  // message differ. Persisted as an "agent_cyclic_thinking_critical" marker
  // and replayed via session_history on reload.
  | { type: 'agent_cyclic_thinking_critical'; message: string; exclude_from_context: true }
  // Same shape as the above, for the mid-stream think-in-tool-call detector
  // (doc/STUCK_DETECTION.md §2.9) — a second consecutive stray `<think>` tag
  // in tool-call arguments ended the turn instead of nudging again.
  // Persisted as an "agent_think_in_tool_call_critical" marker.
  | { type: 'agent_think_in_tool_call_critical'; message: string; exclude_from_context: true }
  // Same shape again, for the mid-stream tool-call-argument cyclic detector
  // (doc/STUCK_DETECTION.md §2.10) — a second consecutive repetition loop in
  // tool-call arguments ended the turn instead of nudging again. Persisted
  // as an "agent_tool_call_cyclic_critical" marker.
  | { type: 'agent_tool_call_cyclic_critical'; message: string; exclude_from_context: true }
  // The server-generated opening greeting for a brand-new session
  // (kodo.titling.generate_greeting, runtime._engine._greeting.SessionGreeter)
  // — replaces this WebView's own previously-hardcoded empty-state
  // placeholder. Fired once, shortly after connect, from a background task
  // that never delays hello.ack, so it may arrive a beat after the feed
  // first renders. Persisted as a "greeting" marker and replayed via
  // session_history on reload — the coding agent itself never sees it
  // (kodo/doc/WS_PROTOCOL.md §5.9i).
  | { type: 'greeting'; text: string; exclude_from_context: true }
  // One agent review, posted by the engine when Agent Review reports its
  // verdict (kodo/doc/AGENT_BUILDER.md §5.3): Markdown holding a <kodo_warn>
  // per concern and a closing summary callout. Persisted as an
  // "agent_review" marker and replayed via session_history; never part of
  // any LLM context.
  | { type: 'agent_review'; text: string; exclude_from_context: true }
  // What changed in the session's parameters since its previous prompt — the
  // LLM, agent, Mode, Edit/Tool Control, Thinking, local profile and flags,
  // sampling overrides, cloud tier models — dropped in right before the prompt
  // it applies to; `first` marks a session's first prompt ("Started on …").
  // Persisted as a "session_params" marker and replayed on reload
  // (kodo/doc/SESSION_LLM_BINDING.md §4).
  | { type: 'session_params'; first: boolean; changes: ParamChange[]; exclude_from_context: true }
  // The user-only findings table for one review round of a Guided-mode work
  // product (kodo `doc/GUIDED_DEV_MODE.md`). Emitted after every round that
  // could change the backlog — each critic round, and each trip through the
  // user approval gate — and the only place the user is told what is actually
  // wrong with a work product rather than just how many things are.
  //
  // No LLM ever sees it: the server persists it as a marker, and markers are
  // never rebuilt into the model's message history. Findings arrive
  // pre-sorted (outstanding first, then by path and line) — render in the
  // given order rather than re-sorting, so the client and the server cannot
  // disagree about it. Persisted as a "review_findings" marker and replayed
  // via session_history on reload.
  | {
      type: 'review_findings';
      /** `<project>/<agent>[/<responsibility>]` — the reviewed set's identity. */
      workProductId: string;
      /** The **author** that owns the work product, not the reviewer. */
      agent: string;
      /** The critic that ran this round, or 'user' for the approval gate. */
      reviewerName: string;
      /** 1-based round number within the current loop. */
      iteration: number;
      /** The loop's round budget, so the counter reads "2 of 5". */
      maxRounds: number;
      /** The work product's member files. */
      paths: string[];
      findings: ReviewFinding[];
      exclude_from_context: true;
    }
  // The session's work-plan widget (kodo `doc/PLANNING.md`). Emitted when a
  // planner sub-agent's result creates the plan, and on every `get_plan` /
  // `plan_step_forward` call — so the feed carries a running record of the plan
  // as it advanced, not just its latest state.
  //
  // Unlike `review_findings` the *information* here is not user-only; the
  // **rendering** is. The model was handed the identical state as that tool
  // call's JSON result, so this widget adds nothing to its context. The marker
  // carries no `role`, so it is never rebuilt into any message history.
  //
  // Statuses arrive already derived server-side from the plan log — render them
  // as given and never recompute one from a step count here. Persisted as a
  // "plan_state" marker and replayed via session_history on reload, which is
  // why each entry keeps the statuses it was emitted with rather than being
  // restamped with the plan's state today.
  | {
      type: 'plan_state';
      /** 'created' | 'read' | 'step' | 'abandoned' — what produced this view. */
      reason: string;
      /** A warning to show on this card, or ''. Set only on a creation whose
       *  planner reported tasks the engine could not use, so the shortfall lands
       *  on the very widget that is missing them. Not a property of the plan —
       *  it describes the event that made it, so it never repeats on later
       *  reads. */
      issue: string;
      /** The planner sub-agent whose result this plan came from. */
      createdBy: string;
      /** The development context the planner established alongside the tasks. */
      context: string;
      tasks: PlanTask[];
      /** Id of the one in-progress task, or null — which is the case both
       *  before the first step and after the last. Read `complete` to tell
       *  those apart; never infer "finished" from a missing current task. */
      currentTask: number | null;
      complete: boolean;
      /** True when the plan was closed without being finished. Its unfinished
       *  tasks KEEP their statuses — abandoning closes a plan, it never pretends
       *  the work happened — so render them as they are. */
      abandoned: boolean;
      /** Why it was abandoned, or ''. */
      abandonReason: string;
      exclude_from_context: true;
    }
  // A planner returned a new plan while the live one still had unfinished tasks
  // — the one hard failure in the planning feature (kodo `doc/PLANNING.md` §4).
  // The session phase goes to 'stopped' in the same breath. Rendered like the
  // other criticals: a red <kodo_crit> callout. Persisted as a
  // "plan_conflict_critical" marker and replayed on reload, so the record of
  // why the session ended survives.
  | { type: 'plan_conflict_critical'; message: string; exclude_from_context: true };
export interface State {
  connected: boolean;
  hasWorkspace: boolean;
  /** Human-readable session name shown in the header; empty until named. */
  sessionName: string;
  /** True while the silent session-titler call is running (shows a naming indicator). */
  namingSession: boolean;
  stage: string;
  agent: string | null;
  /** Committed session entries. Rendered in order; exclude_from_context entries excluded from LLM context. */
  session: SessionEntry[];
  /** Live text accumulating from the current LLM streaming call. Committed to session on usage/stream_end. */
  streamingTokens: string;
  /** Live thinking text accumulating from the current LLM call. Committed as thinking_block on usage/stream_end. */
  streamingThinking: string;
  /** True while ThinkingDelta events are arriving (cleared on first token or commit). */
  thinkingActive: boolean;
  /** Client clock (ms) when the current thinking block began; drives its elapsed timer. Reset when committed. */
  thinkingStartedAt: number | null;
  streaming: boolean;
  lastPong: string | null;
  /** Every input token processed so far this session (main + all
   *  subsessions), cached or not. */
  cumulativeInputTokens: number;
  /** The subset of {@link cumulativeInputTokens} not served from cache;
   *  shown separately only when it diverges from the total. */
  cumulativeInputTokensUncached: number;
  /** Every output token generated so far this session (main + all subsessions). */
  cumulativeOutputTokens: number;
  lastCallTokens: LastCallTokens | null;
  fileEvents: FileEventData[];
  pendingGate: GateData | null;
  pendingQuestion: QuestionData | null;
  /** Outstanding security permission prompt, or null. Replaces the prompt
   *  input (like pendingGate) until the user allows or denies. */
  pendingPermission: PermissionData | null;
  /** Whether command screening is in effect here; null until the server says. */
  screening: ScreeningInfo | null;
  /** The command being screened right now, or null. */
  activeScreening: ActiveScreening | null;
  /** Outstanding stuck-agent alarm, or null. Replaces the prompt input (like
   *  pendingGate) until the user unsticks the agent or dismisses it. */
  pendingStuckAlert: StuckAlertData | null;
  /** Outstanding create_file/edit_file review gate, or null. Replaces the
   *  prompt input (like pendingGate) until the user approves, rejects, or
   *  submits feedback. */
  pendingFileReview: FileReviewData | null;
  /** Live new-side selection in the review's DiffPanel; null until the
   *  first selection change for a pending review, and reset when the panel
   *  closes. */
  fileReviewSelection: FileReviewSelection | null;
  /** Draft feedback entries for the pending review, in the order added; not
   *  yet submitted. Cleared alongside pendingFileReview. */
  fileReviewDrafts: FileReviewFeedbackEntry[];
  /** Open feedback composer modal, or null when closed. Cleared alongside
   *  pendingFileReview. */
  fileReviewComposer: FileReviewComposerData | null;
  /** The open DiffPanel overlay, or null when closed. */
  diffView: DiffViewData | null;
  // The two *frozen* toggles are pairs: the user-facing *selected* value (flips
  // the instant the user clicks) and the per-turn frozen *effective* value the
  // server reports. While a turn runs and the two differ, the toggle is "queued
  // for the next prompt"; otherwise it is "in effect".
  autonomous: boolean;
  effectiveAutonomous: boolean;
  /** Per-session top-level agent; picked in this tab's Agent button. */
  topAgent: string;
  effectiveTopAgent: string;
  /** The selectable agents the server offers, in picker order. The picker
   *  renders one row per entry and names none of them itself. Fetched
   *  on demand (each time the Agent button's popup opens) rather than pushed
   *  once at connect — see `AgentButton.tsx` and doc/WS_PROTOCOL.md §7.4g. */
  agents: AgentRow[];
  // Edit/Tool Control are never frozen. The host owns them and sends the
  // *shown* value (forced to Allow All / Permissive while Autonomous is in
  // effect) plus `editCommandLocked`, which disables both toggles in the UI.
  editControl: EditControl;
  commandControl: CommandControl;
  editCommandLocked: boolean;
  // Thinking level is server-owned (doc/SESSIONS.md): the host adopts
  // whatever the server's `state` event reports verbatim, never computes it
  // client-side. `thinkingFamily`/`thinkingTiers` describe the session's
  // active *local* model's thinking mechanism (`null`/`[]` when on a cloud
  // model or a local model with none), letting the toggle compute the next
  // tier to request and render per-tier tooltips.
  thinkingLevel: string;
  thinkingFamily: ThinkingFamily | null;
  thinkingTiers: string[];
  /**
   * This session's own LLM (kodo/doc/SESSION_LLM_BINDING.md), for the header
   * line: `llmBound` false until the first prompt binds it; `llmLabel` names
   * what it ran on, `llmNextLabel` what its next prompt will run on when that
   * differs (else `''`).
   */
  llmBound: boolean;
  llmLabel: string;
  llmNextLabel: string;
  /** `base_llm` → thinking family, to name the tiers in a `session_params` entry. */
  thinkingFamilies: Record<string, ThinkingFamily>;
  /**
   * Request-level llama-server sampling state (kodo/doc/SAMPLING.md). All four
   * fields arrive together on `sampling_state`.
   *
   * `samplingModel` is the active local quant these apply to, or `''` on a
   * cloud model — in which case the footer button is not rendered at all.
   * `samplingValues` holds only this session's explicit overrides for that
   * quant, `samplingDefaults` the active launch config's values underneath them.
   * Both are sparse: a parameter missing from both is not sent to
   * llama-server at all, which is NOT the same as sending llama.cpp's
   * built-in default.
   */
  samplingModel: string;
  samplingSpecs: SamplingParamSpec[];
  samplingDefaults: SamplingValues;
  samplingValues: SamplingValues;
  /** True while the sampling modal is open (webview-local UI state). */
  samplingModalOpen: boolean;
  /** True while a turn is in progress (server phase "running"); gates the frozen toggles' "queued" status. */
  running: boolean;
  /**
   * Whether this session's bound directories (if any) are hosted by the live
   * workspace open in this window right now (server's `state.workspace_connected`,
   * doc/WS_PROTOCOL.md §5.1) — mode-agnostic, always `true` for a session
   * that has never locked a directory. `false` shows the footer's
   * reconnect-workspace button.
   */
  workspaceConnected: boolean;
  /**
   * The session's working directory (server's `state.working_dir`: the
   * directory it last scaffolded, else its first root); `''` when it has
   * neither. Shown under the session name.
   */
  workingDir: string;
  /**
   * Whether {@link workingDir} is one of this window's workspace folders
   * (decided by the extension host; `true` when there is no working dir).
   * `false` shows the header's and footer's "open in workspace" buttons.
   */
  workingDirOpen: boolean;
  /**
   * `false` for a session started by `agent.run` on a non-interactive agent
   * (server's `state.interactive`, doc/WS_PROTOCOL.md §7.4h): the composer is
   * replaced by a read-only strip that keeps only Stop and Delete. Derived
   * server-side from the session's agent, so it survives a reload.
   */
  interactive: boolean;
  /**
   * A benchmark session's run (kodo doc/BENCHMARK_SESSIONS.md §5), folded by
   * the host from `state.job`, `harbor.trial`, `harbor.finished` and
   * `session.history`; `null` for every other session. While set, the tab
   * shows BenchmarkPanel in place of the chat feed.
   */
  benchmark: BenchmarkView | null;
  /** What the agent did in each trial of that run (`harbor.activity`), by
   *  trial; `{}` for every other session. */
  benchmarkActivity: BenchmarkActivity;
  resumeSessionId: string | null;
  /** True while waiting for the first token of an LLM call (shows AwaitingIndicator). Never stored in session. */
  awaitingLlm: boolean;
  /** Gateway queue/throttle wait state, or null when not waiting. Transient. */
  llmWaiting: { reason: string; retryIn: number | null; title: string } | null;
  /** Dismissible toast shown while `llmWaiting.reason === 'throttled'`; user-closeable independent of the underlying wait. Transient. */
  throttleToast: { retryIn: number | null } | null;
  /** Live tool-call argument text accumulating from the current call. Transient. */
  streamingToolgen: string;
  /** True while ToolCallArgDelta fragments are arriving (shows ToolgenBlock). */
  toolgenActive: boolean;
  /** Name of the tool whose arguments are currently streaming. */
  toolgenToolName: string;
  /** Client clock (ms) when tool-arg streaming began; drives the elapsed timer. */
  toolgenStartedAt: number | null;
  /**
   * Files staged to be injected ahead of the next prompt. Display metadata only
   * — the file content lives in the extension host (it reads + validates the
   * files and prepends them to prompt.submit). Capacity is capped at 9.
   */
  attachedFiles: AttachedFile[];
  /** Live context-window gauge shown in the header, or null until first reported. */
  contextStats: ContextStats | null;
  /** The active subsession's own context-window gauge, or null while no
   *  subsession is running. Shown as a second "subsession context:" readout
   *  next to the main one — see `SubsessionContextStats`. */
  subsessionContextStats: SubsessionContextStats | null;
  /** True while the engine is running the compactor (shows a "Compacting…" banner). */
  compacting: boolean;
  /** "Show Timestamps" flags from `~/.kodo/etc/ui-settings.json` (kodo-vsix-only,
   *  see `UiSettings`) — pushed on rehydrate and whenever changed in Kōdo Settings. */
  uiSettings: UiSettings;
}

/** Header context-window gauge: current/limit tokens, percent, and whether a manual compaction is allowed right now. */
export interface ContextStats {
  currentTokens: number;
  limitTokens: number;
  percent: number;
  canCompact: boolean;
}

/**
 * The active subsession's own context-window gauge — scoped to whichever
 * sub-agent is currently running, measured against *its* model's context
 * window (which may differ from the main entry agent's). No `canCompact`:
 * compaction only ever applies to the main context (kodo doc/WS_PROTOCOL.md
 * §5.7a), never to a subsession's.
 */
export interface SubsessionContextStats {
  currentTokens: number;
  limitTokens: number;
  percent: number;
}

/** One staged attachment chip (id assigned by the host on validation). */
export interface AttachedFile {
  id: string;
  name: string;
  /** Absolute path on disk; preserved so the sent chip can re-open the file. */
  path: string;
}

/**
 * A file attachment baked into a sent user message. Unlike a staged
 * {@link AttachedFile} it has no id (it can no longer be removed) but keeps the
 * path so its chip stays clickable (opens the file in VS Code).
 */
export interface AttachedFileRef {
  name: string;
  path: string;
}

export type Action =
  | { type: 'workspace_status'; hasWorkspace: boolean }
  | { type: 'working_dir'; path: string; open: boolean }
  | { type: 'status'; connected: boolean }
  | { type: 'llm_turn_start' }
  | { type: 'llm_waiting'; waiting: boolean; reason: string; retryIn: number | null; title: string }
  | { type: 'benchmark'; view: BenchmarkView | null }
  | { type: 'benchmark_activity'; chunk: Record<string, unknown> }
  | { type: 'tool_call'; toolName: string; description: string; toolCallId: string; timeoutSeconds: number | null }
  | { type: 'tool_call_in_progress'; toolCallId: string }
  | { type: 'web_search_note'; toolCallId: string; text: string }
  | { type: 'tool_call_detail'; toolCallId: string; rows: ToolCallDetailRow[]; detailFile: string | null; schemaCompliance: boolean | null; success: boolean | null; diff: DiffLinkData | null; checkpoint: CheckpointData | null }
  | { type: 'token'; text: string }
  | { type: 'thinking_token'; text: string }
  | { type: 'toolgen_token'; toolName: string; text: string }
  | { type: 'stream_end' }
  | { type: 'pong' }
  | { type: 'stage'; stage: string; agent: string | null }
  | { type: 'agent_started'; agent: string }
  | { type: 'agent_finished'; agent: string }
  | { type: 'subsession_started'; displayName: string; task: string }
  | { type: 'subsession_ended'; displayName: string; parentDisplayName: string; failed: boolean }
  | { type: 'prompt_sent'; text: string }
  | { type: 'restore_prompt'; text: string }
  | { type: 'usage'; cumulativeInputTokens: number; cumulativeInputTokensUncached: number; cumulativeOutputTokens: number; lastCallTokens: LastCallTokens | null; durationSeconds: number }
  | { type: 'file_change'; path: string; kind: string }
  | { type: 'approval_request'; gateId: string; gateType: string; summary: string; paths: string[]; findings: GateFinding[] }
  | { type: 'approval_cleared' }
  | { type: 'question_request'; requestId: string; toolCallId: string; questions: AskUserQuestion[] }
  | { type: 'question_answered'; toolCallId: string; answers: AskUserAnswer[] }
  | { type: 'question_cleared' }
  | { type: 'permission_request'; requestId: string; toolCallId: string; toolName: string; externalName: string; risk: string; intent: string; reason: string; params: PermissionParamRow[]; recovered: boolean; parts: PermissionPart[]; screening: PermissionScreening | null }
  | { type: 'permission_cleared' }
  | { type: 'stuck_alert_request'; requestId: string; agentName: string; displayName: string; reasons: string[] }
  | { type: 'stuck_alert_cleared' }
  | { type: 'file_review_request'; requestId: string; toolCallId: string; toolName: string; path: string; mode: FileReviewMode; oldContent: string; newContent: string }
  | { type: 'file_review_cleared' }
  | { type: 'file_review_selection'; hasSelection: boolean; lineFrom: number; lineTo: number; targetedCode: string }
  | { type: 'file_review_open_composer' }
  | { type: 'file_review_edit_draft'; index: number }
  | { type: 'file_review_close_composer' }
  | { type: 'file_review_apply_draft'; text: string }
  | { type: 'file_review_remove_draft'; index: number }
  | { type: 'diff_view_open'; label: string; oldText: string; newText: string }
  | { type: 'diff_view_show_review' }
  | { type: 'diff_view_close' }
  | { type: 'nudge'; uiText: string; reasons: string[]; mode: string; source: string }
  | { type: 'agent_stuck_critical'; message: string }
  | { type: 'agent_cyclic_thinking_critical'; message: string }
  | { type: 'agent_think_in_tool_call_critical'; message: string }
  | { type: 'agent_tool_call_cyclic_critical'; message: string }
  | {
      type: 'mode_state';
      autonomous: boolean;
      effectiveAutonomous: boolean;
      topAgent: string;
      effectiveTopAgent: string;
      agents: AgentRow[];
      editControl: EditControl;
      commandControl: CommandControl;
      editCommandLocked: boolean;
      thinkingLevel: string;
      thinkingFamily: ThinkingFamily | null;
      thinkingTiers: string[];
      running: boolean;
      workspaceConnected: boolean;
      interactive: boolean;
    }
  | {
      type: 'sampling_state';
      model: string;
      specs: SamplingParamSpec[];
      defaults: SamplingValues;
      values: SamplingValues;
    }
  | { type: 'sampling_modal_open'; open: boolean }
  | { type: 'resume_offer'; sessionId: string }
  | { type: 'resume_dismissed' }
  | { type: 'throttle_toast_dismissed' }
  | { type: 'session_name'; name: string }
  | { type: 'session_naming'; active: boolean }
  | { type: 'session_cleared' }
  | { type: 'attachment_added'; id: string; name: string; path: string }
  | { type: 'attachment_removed'; id: string }
  | { type: 'attachments_cleared' }
  | { type: 'sent_attachments'; attachments: AttachedFileRef[] }
  | { type: 'sent_notes'; notes: NoteRef[] }
  | {
      type: 'context_stats';
      currentTokens: number;
      limitTokens: number;
      percent: number;
      canCompact: boolean;
      subsession: SubsessionContextStats | null;
    }
  | { type: 'context_compacting'; active: boolean }
  | { type: 'context_compacted'; summaryExcerpt: string; summary: string; tokensBefore: number; tokensAfter: number }
  | { type: 'session_history'; entries: Record<string, unknown>[]; subsessions: Record<string, Record<string, unknown>[]> }
  | { type: 'checkpoint_state'; root: string; currentIndex: number; entries: { sha: string; undone: boolean }[] }
  | { type: 'interrupted' }
  | { type: 'runtime_error'; message: string; recoverable: boolean }
  | { type: 'greeting'; text: string }
  | { type: 'agent_review'; text: string }
  | { type: 'session_params'; first: boolean; changes: ParamChange[] }
  | {
      type: 'llm_state';
      bound: boolean;
      label: string;
      nextLabel: string;
      families: Record<string, ThinkingFamily>;
    }
  // The user-only findings table for one review round. Same field shape as the
  // `review_findings` session entry, so one reader in the reducer converts both
  // this and the replayed history entry.
  | {
      type: 'review_findings';
      workProductId: string;
      agent: string;
      reviewerName: string;
      iteration: number;
      maxRounds: number;
      paths: string[];
      findings: ReviewFinding[];
    }
  // The session's work-plan widget. Same field shape as the `plan_state` session
  // entry, so one reader in the reducer converts both this and the replayed
  // history entry.
  | {
      type: 'plan_state';
      reason: string;
      issue: string;
      createdBy: string;
      context: string;
      tasks: PlanTask[];
      currentTask: number | null;
      complete: boolean;
      abandoned: boolean;
      abandonReason: string;
    }
  | { type: 'plan_conflict_critical'; message: string }
  | { type: 'security_rule_added'; scope: 'session' | 'global'; offer: RuleOffer }
  | { type: 'security_review'; review: SecurityReview }
  | { type: 'security_rule_requested'; toolCallId: string; part: number; scope: 'session' | 'global' }
  | { type: 'security_rule_result'; toolCallId: string; part: number; scope: 'session' | 'global'; error: string }
  | { type: 'security_screening'; toolCallId: string; stage: ScreeningStage }
  | { type: 'screening_state'; info: ScreeningInfo | null; active: ActiveScreening | null }
  | ({ type: 'ui_settings' } & UiSettings);
