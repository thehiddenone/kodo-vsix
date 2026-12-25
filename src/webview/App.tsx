import { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState } from 'preact/hooks';
import { vscode } from './vscode';
import { styles } from './styles';
import type { LastCallTokens, ToolCallDetailRow, DiffLinkData, CheckpointData, AskUserQuestion, AskUserAnswer, PermissionParamRow, PermissionPart, SessionEntry, GateFinding, FileReviewSelection } from './types';
import {
  coerceAgentRows,
  coerceEditControl,
  coerceCommandControl,
  coerceClockFormatPreset,
  coerceAutoScrollMode,
} from './types';
import type { SamplingParamSpec } from '../llm-registry-types';
import { coerceThinkingFamilies, coerceThinkingFamily, parseSamplingValues } from '../llm-registry-types';
import { reducer, initial } from './reducer';
import { ResumeBanner } from './ResumeBanner';
import { ThrottleToast } from './ThrottleToast';
import { UsagePanel } from './UsagePanel';
import { SessionEntryView } from './SessionEntryView';
import { SubsessionGroupView } from './SubsessionGroupView';
import { groupSessionEntries } from './groupSubsessions';
import { ThinkingBlock, ToolgenBlock } from './StreamingBlocks';
import { Markdown } from './markdown';
import { AwaitingIndicator, LlmWaitingIndicator, NamingIndicator, CompactingIndicator } from './indicators';
import { FileEventList } from './FileEventList';
import { ApprovalGate } from './gates';
import { AskUserPanel } from './AskUserPanel';
import { PermissionPanel } from './PermissionPanel';
import { ScreeningLine } from './ScreeningParts';
import { SecurityReviewView } from './SecurityReviewView';
import {
  parseActiveScreening,
  parsePermissionScreening,
  parseScreeningInfo,
  parseScreeningStage,
  parseSecurityReview,
} from '../command-screening';
import { StuckAlertPanel } from './StuckAlertPanel';
import { FileReviewPanel } from './FileReviewPanel';
import { DiffPanel } from './DiffPanel';
import { ModeControls } from './ModeControls';
import { SessionParamsView } from './SessionParamsView';
import { coerceParamChanges } from './paramChanges';
import { AgentButton } from './AgentButton';
import { AttachedFilesArea } from './AttachedFilesArea';
import { workspaceButtonAction } from './workingDir';
import { SamplingModal } from './SamplingModal';
import { FooterButton } from './FooterButton';
import { BenchmarkPanel } from './BenchmarkPanel';
import type { BenchmarkView } from '../benchmark-view';
import { benchmarkActive } from '../benchmark-view';
import { parseNoteRefs } from '../note-refs';
/** How close to the bottom (px) counts as "at the bottom" for the auto-scroll
 *  feed — a small tolerance absorbs sub-pixel rounding from browser zoom. */
const STREAM_BOTTOM_EPSILON = 4;
/** How long (ms) after an upward user gesture (wheel, key, touch) a falling
 *  scrollTop is still attributed to the user — long enough to cover a smooth-
 *  scroll animation and key auto-repeat. */
const STREAM_USER_INTENT_MS = 500;
/** Keys that scroll the focused feed upward. */
const STREAM_UP_KEYS = new Set(['ArrowUp', 'PageUp', 'Home']);

export function App() {
  const [state, dispatch] = useReducer(reducer, initial);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Auto-scroll (General > Auto-scroll, UiSettings.autoScroll). `stickToBottomRef`
  // is the live "should 'auto' mode currently follow new content" flag: it
  // starts true (a freshly opened feed is at its bottom), flips false the
  // instant the user scrolls upward (away from the bottom) in
  // handleStreamScroll below, and flips back true once they scroll all the
  // way back down. Tracked via refs, not reducer state, since it's read/written
  // on every scroll tick and content update and never needs to trigger a
  // render by itself — only the scrollTop assignment below does the work.
  //
  // A falling scrollTop alone is NOT proof the user scrolled: when content
  // streams in fast, layout also moves it down — the browser clamps scrollTop
  // when the feed briefly shrinks (a streaming block swapped for its committed
  // entry) and scroll anchoring shifts it when something above the viewport
  // collapses. So an upward move only unlocks while a user gesture vouches
  // for it: an upward wheel/key/touch within STREAM_USER_INTENT_MS
  // (userScrollUntilRef), or a held pointer on the feed's own scrollbar
  // (scrollbarHeldRef).
  const streamRef = useRef<HTMLDivElement>(null);
  const stickToBottomRef = useRef(true);
  const lastScrollTopRef = useRef(0);
  const userScrollUntilRef = useRef(0);
  const scrollbarHeldRef = useRef(false);

  function markUserScrollUp() {
    userScrollUntilRef.current = performance.now() + STREAM_USER_INTENT_MS;
  }

  function handleStreamScroll(e: Event) {
    const el = e.currentTarget as HTMLDivElement;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const userScrolling = scrollbarHeldRef.current || performance.now() <= userScrollUntilRef.current;
    if (
      userScrolling &&
      el.scrollTop < lastScrollTopRef.current - 1 &&
      distanceFromBottom > STREAM_BOTTOM_EPSILON
    ) {
      // The user scrolled in the opposite direction (upward, away from
      // the bottom) — stop following new content until they scroll all
      // the way back down. Tracked regardless of the current autoScroll
      // mode so the flag reflects real scroll position the moment 'auto'
      // is selected (e.g. after being 'off' mid-conversation).
      stickToBottomRef.current = false;
    } else if (distanceFromBottom <= STREAM_BOTTOM_EPSILON) {
      stickToBottomRef.current = true;
    }
    lastScrollTopRef.current = el.scrollTop;
  }

  function handleStreamWheel(e: WheelEvent) {
    if (e.deltaY < 0) markUserScrollUp();
  }

  function handleStreamKeyDown(e: KeyboardEvent) {
    if (STREAM_UP_KEYS.has(e.key) || (e.key === ' ' && e.shiftKey)) markUserScrollUp();
  }

  function handleStreamPointerDown(e: PointerEvent) {
    // A press on the feed element itself (not a child) is a press on its
    // scrollbar — the user may drag it upward for as long as it's held.
    if (e.target === e.currentTarget) scrollbarHeldRef.current = true;
  }

  useEffect(() => {
    const release = () => { scrollbarHeldRef.current = false; };
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    return () => {
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', release);
    };
  }, []);

  // Runs after every render (no dependency array) so it catches every way new
  // content can land at the bottom of the feed — streamed tokens/thinking/tool
  // args, committed session entries, and the naming/compacting/waiting
  // indicators — without having to enumerate each one as a dependency.
  // 'off' never scrolls; 'always' ignores scroll position entirely; 'auto'
  // only follows while stickToBottomRef is true.
  useEffect(() => {
    const el = streamRef.current;
    if (!el) return;
    const mode = state.uiSettings.autoScroll;
    if (mode === 'off') return;
    if (mode === 'always' || stickToBottomRef.current) {
      el.scrollTop = el.scrollHeight;
      lastScrollTopRef.current = el.scrollTop;
    }
  });

  useEffect(() => {
    function onMessage(event: MessageEvent) {
      const msg = event.data as Record<string, unknown>;
      switch (msg.type) {
        case 'workspace_status':
          dispatch({ type: 'workspace_status', hasWorkspace: Boolean(msg.hasWorkspace) });
          break;
        case 'working_dir':
          dispatch({
            type: 'working_dir',
            path: String(msg.path ?? ''),
            open: msg.open !== false,
          });
          break;
        case 'status':
          dispatch({ type: 'status', connected: Boolean(msg.connected) });
          break;
        case 'session_name':
          dispatch({ type: 'session_name', name: String(msg.name ?? '') });
          break;
        case 'session_naming':
          dispatch({ type: 'session_naming', active: Boolean(msg.active) });
          break;
        case 'session_cleared':
          dispatch({ type: 'session_cleared' });
          break;
        case 'attachment_added':
          dispatch({ type: 'attachment_added', id: String(msg.id ?? ''), name: String(msg.name ?? ''), path: String(msg.path ?? '') });
          break;
        case 'attachments_cleared':
          dispatch({ type: 'attachments_cleared' });
          break;
        case 'sent_attachments': {
          const raw = Array.isArray(msg.attachments) ? msg.attachments : [];
          const attachments = raw.map((a) => {
            const rec = a as Record<string, unknown>;
            return { name: String(rec.name ?? ''), path: String(rec.path ?? '') };
          });
          dispatch({ type: 'sent_attachments', attachments });
          break;
        }
        case 'sent_notes':
          dispatch({ type: 'sent_notes', notes: parseNoteRefs(msg.notes) });
          break;
        case 'token':
          dispatch({ type: 'token', text: String(msg.text ?? '') });
          break;
        case 'thinking_token':
          dispatch({ type: 'thinking_token', text: String(msg.text ?? '') });
          break;
        case 'toolgen_token':
          dispatch({ type: 'toolgen_token', toolName: String(msg.toolName ?? ''), text: String(msg.text ?? '') });
          break;
        case 'stream_end':
          dispatch({ type: 'stream_end' });
          break;
        case 'interrupted':
          dispatch({ type: 'interrupted' });
          break;
        case 'runtime_error':
          dispatch({ type: 'runtime_error', message: String(msg.message ?? 'Unknown server error'), recoverable: Boolean(msg.recoverable ?? true) });
          break;
        case 'greeting':
          dispatch({ type: 'greeting', text: String(msg.text ?? '') });
          break;
        case 'agent_review':
          dispatch({ type: 'agent_review', text: String(msg.text ?? '') });
          break;
        case 'session_params':
          dispatch({
            type: 'session_params',
            first: msg.first === true,
            changes: coerceParamChanges(msg.changes),
          });
          break;
        case 'llm_state':
          dispatch({
            type: 'llm_state',
            bound: msg.bound === true,
            label: String(msg.label ?? ''),
            nextLabel: String(msg.nextLabel ?? ''),
            families: coerceThinkingFamilies(msg.families),
          });
          break;
        case 'security_rule_added': {
          const offer = (msg.offer ?? {}) as Record<string, unknown>;
          dispatch({
            type: 'security_rule_added',
            scope: msg.scope === 'global' ? 'global' : 'session',
            offer: { executable: String(offer.executable ?? ''), subcommand: String(offer.subcommand ?? '') },
          });
          break;
        }
        case 'security_review':
          dispatch({
            type: 'security_review',
            review: parseSecurityReview((msg.review as Record<string, unknown>) ?? {}),
          });
          break;
        case 'security_rule_result':
          dispatch({
            type: 'security_rule_result',
            toolCallId: String(msg.toolCallId ?? ''),
            part: Number(msg.part ?? 0),
            scope: msg.scope === 'global' ? 'global' : 'session',
            error: String(msg.error ?? ''),
          });
          break;
        case 'security_screening':
          dispatch({
            type: 'security_screening',
            toolCallId: String(msg.toolCallId ?? ''),
            stage: parseScreeningStage(msg.stage) ?? 'done',
          });
          break;
        case 'screening_state':
          dispatch({
            type: 'screening_state',
            info: parseScreeningInfo(msg.info),
            active: parseActiveScreening(msg.active),
          });
          break;
        case 'pong':
          dispatch({ type: 'pong' });
          break;
        case 'stage':
          dispatch({
            type: 'stage',
            stage: String(msg.stage ?? 'IDLE'),
            agent: msg.agent ? String(msg.agent) : null,
          });
          break;
        case 'agent_started':
          dispatch({ type: 'agent_started', agent: String(msg.agent ?? '') });
          break;
        case 'agent_finished':
          dispatch({ type: 'agent_finished', agent: String(msg.agent ?? '') });
          break;
        case 'subsession_started':
          dispatch({ type: 'subsession_started', displayName: String(msg.displayName ?? ''), task: String(msg.task ?? '') });
          break;
        case 'subsession_ended':
          dispatch({
            type: 'subsession_ended',
            displayName: String(msg.displayName ?? ''),
            parentDisplayName: String(msg.parentDisplayName ?? ''),
            failed: msg.failed === true,
          });
          break;
        case 'llm_turn_start':
          dispatch({ type: 'llm_turn_start' });
          break;
        case 'llm_waiting':
          dispatch({
            type: 'llm_waiting',
            waiting: Boolean(msg.waiting),
            reason: String(msg.reason ?? 'queued'),
            retryIn: typeof msg.retryIn === 'number' ? msg.retryIn : null,
            title: String(msg.title ?? ''),
          });
          break;
        case 'benchmark':
          dispatch({ type: 'benchmark', view: (msg.view as BenchmarkView | null) ?? null });
          break;
        case 'benchmark_activity':
          dispatch({ type: 'benchmark_activity', chunk: (msg.chunk as Record<string, unknown>) ?? {} });
          break;
        case 'session_history':
          dispatch({
            type: 'session_history',
            entries: (msg.entries as Record<string, unknown>[]) ?? [],
            subsessions: (msg.subsessions as Record<string, Record<string, unknown>[]>) ?? {},
          });
          break;
        case 'tool_call':
          dispatch({ type: 'tool_call', toolName: String(msg.toolName ?? ''), description: String(msg.description ?? ''), toolCallId: String(msg.toolCallId ?? ''), timeoutSeconds: typeof msg.timeoutSeconds === 'number' ? msg.timeoutSeconds : null });
          break;
        case 'tool_call_in_progress':
          dispatch({ type: 'tool_call_in_progress', toolCallId: String(msg.toolCallId ?? '') });
          break;
        case 'web_search_note':
          dispatch({
            type: 'web_search_note',
            toolCallId: String(msg.toolCallId ?? ''),
            text: String(msg.text ?? ''),
          });
          break;
        case 'tool_call_detail': {
          const rawRows = Array.isArray(msg.rows) ? (msg.rows as Record<string, unknown>[]) : [];
          const rows: ToolCallDetailRow[] = rawRows.map((row) => ({
            name: String(row.name ?? ''),
            value: String(row.value ?? ''),
            source: row.source === 'output' ? 'output' : 'input',
            visibility: row.visibility === 'always' ? 'always' : 'visible',
          }));
          const rawDiff = msg.diff as Record<string, unknown> | null | undefined;
          const diff: DiffLinkData | null =
            rawDiff && typeof rawDiff === 'object'
              ? {
                  label: String(rawDiff.label ?? ''),
                  prevPath: String(rawDiff.prevPath ?? ''),
                  newPath: String(rawDiff.newPath ?? ''),
                }
              : null;
          const rawCheckpoint = msg.checkpoint as Record<string, unknown> | null | undefined;
          const checkpoint: CheckpointData | null =
            rawCheckpoint && typeof rawCheckpoint === 'object'
              ? {
                  root: String(rawCheckpoint.root ?? ''),
                  sha: String(rawCheckpoint.sha ?? ''),
                  parent: String(rawCheckpoint.parent ?? ''),
                  index: typeof rawCheckpoint.index === 'number' ? rawCheckpoint.index : 0,
                  currentIndex: typeof rawCheckpoint.current_index === 'number' ? rawCheckpoint.current_index : 0,
                  undone: rawCheckpoint.undone === true,
                }
              : null;
          dispatch({
            type: 'tool_call_detail',
            toolCallId: String(msg.toolCallId ?? ''),
            rows,
            detailFile: typeof msg.detailFile === 'string' ? msg.detailFile : null,
            schemaCompliance: typeof msg.schemaCompliance === 'boolean' ? msg.schemaCompliance : null,
            success: typeof msg.success === 'boolean' ? msg.success : null,
            diff,
            checkpoint,
          });
          break;
        }
        case 'usage':
          dispatch({
            type: 'usage',
            cumulativeInputTokens: Number(msg.cumulativeInputTokens ?? 0),
            cumulativeInputTokensUncached: Number(msg.cumulativeInputTokensUncached ?? 0),
            cumulativeOutputTokens: Number(msg.cumulativeOutputTokens ?? 0),
            lastCallTokens: (msg.lastCallTokens as LastCallTokens | null) ?? null,
            durationSeconds: Number(msg.durationSeconds ?? 0),
          });
          break;
        case 'context_stats': {
          const rawSub = msg.subsession as Record<string, unknown> | null | undefined;
          dispatch({
            type: 'context_stats',
            currentTokens: Number(msg.currentTokens ?? 0),
            limitTokens: Number(msg.limitTokens ?? 0),
            percent: Number(msg.percent ?? 0),
            canCompact: Boolean(msg.canCompact ?? false),
            subsession:
              rawSub != null
                ? {
                    currentTokens: Number(rawSub.currentTokens ?? 0),
                    limitTokens: Number(rawSub.limitTokens ?? 0),
                    percent: Number(rawSub.percent ?? 0),
                  }
                : null,
          });
          break;
        }
        case 'context_compacting':
          dispatch({ type: 'context_compacting', active: Boolean(msg.active ?? false) });
          break;
        case 'context_compacted':
          dispatch({
            type: 'context_compacted',
            summaryExcerpt: String(msg.summaryExcerpt ?? ''),
            summary: String(msg.summary ?? msg.summaryExcerpt ?? ''),
            tokensBefore: Number(msg.tokensBefore ?? 0),
            tokensAfter: Number(msg.tokensAfter ?? 0),
          });
          break;
        case 'checkpoint_state': {
          const rawEntries = Array.isArray(msg.entries) ? (msg.entries as Record<string, unknown>[]) : [];
          dispatch({
            type: 'checkpoint_state',
            root: String(msg.root ?? ''),
            currentIndex: typeof msg.currentIndex === 'number' ? msg.currentIndex : -1,
            entries: rawEntries.map((e) => ({ sha: String(e.sha ?? ''), undone: e.undone === true })),
          });
          break;
        }
        case 'ui_settings':
          dispatch({
            type: 'ui_settings',
            showTimestamps: Boolean(msg.showTimestamps),
            timezone: typeof msg.timezone === 'string' && msg.timezone ? msg.timezone : 'system',
            clockFormat: coerceClockFormatPreset(msg.clockFormat),
            enterSubmits: typeof msg.enterSubmits === 'boolean' ? msg.enterSubmits : true,
            autoScroll: coerceAutoScrollMode(msg.autoScroll),
          });
          break;
        case 'file_change':
          dispatch({
            type: 'file_change',
            path: String(msg.path ?? ''),
            kind: String(msg.kind ?? 'modify'),
          });
          break;
        case 'approval_request':
          dispatch({
            type: 'approval_request',
            gateId: String(msg.gateId ?? ''),
            gateType: String(msg.gateType ?? ''),
            summary: String(msg.summary ?? ''),
            paths: Array.isArray(msg.paths) ? msg.paths.map((p) => String(p)) : [],
            // Already normalized by PromptGateManager.handleApproval; the
            // extension host is the one boundary that reshapes wire payloads.
            findings: Array.isArray(msg.findings) ? (msg.findings as GateFinding[]) : [],
          });
          break;
        case 'question_request': {
          const rawQuestions = Array.isArray(msg.questions) ? msg.questions : [];
          const questions: AskUserQuestion[] = rawQuestions.map((q) => {
            const rec = q as Record<string, unknown>;
            return {
              question: String(rec.question ?? ''),
              kind: rec.kind === 'multi_choice' ? 'multi_choice' : 'single_choice',
              options: Array.isArray(rec.options) ? rec.options.map((o) => String(o)) : [],
            };
          });
          dispatch({
            type: 'question_request',
            requestId: String(msg.requestId ?? ''),
            toolCallId: String(msg.toolCallId ?? ''),
            questions,
          });
          break;
        }
        case 'permission_request': {
          const rawParams = Array.isArray(msg.params) ? msg.params : [];
          const params: PermissionParamRow[] = rawParams.map((p) => {
            const rec = p as Record<string, unknown>;
            return { name: String(rec.name ?? ''), value: String(rec.value ?? '') };
          });
          const rawParts = Array.isArray(msg.parts) ? msg.parts : [];
          const parts: PermissionPart[] = rawParts.map((p) => {
            const rec = p as Record<string, unknown>;
            const rawOffer = rec.ruleOffer as Record<string, unknown> | null | undefined;
            return {
              reason: String(rec.reason ?? ''),
              ruleOffer: rawOffer
                ? { executable: String(rawOffer.executable ?? ''), subcommand: String(rawOffer.subcommand ?? '') }
                : null,
            };
          });
          dispatch({
            type: 'permission_request',
            requestId: String(msg.requestId ?? ''),
            toolCallId: String(msg.toolCallId ?? ''),
            toolName: String(msg.toolName ?? ''),
            externalName: String(msg.externalName ?? ''),
            risk: String(msg.risk ?? ''),
            intent: String(msg.intent ?? ''),
            reason: String(msg.reason ?? ''),
            params,
            recovered: msg.recovered === true,
            parts,
            screening: parsePermissionScreening(msg.screening),
          });
          break;
        }
        case 'stuck_alert_request': {
          const rawReasons = Array.isArray(msg.reasons) ? msg.reasons : [];
          dispatch({
            type: 'stuck_alert_request',
            requestId: String(msg.requestId ?? ''),
            agentName: String(msg.agentName ?? ''),
            displayName: String(msg.displayName ?? ''),
            reasons: rawReasons.map((r) => String(r)),
          });
          break;
        }
        case 'nudge': {
          const rawReasons = Array.isArray(msg.reasons) ? msg.reasons : [];
          dispatch({
            type: 'nudge',
            uiText: String(msg.uiText ?? ''),
            reasons: rawReasons.map((r) => String(r)),
            mode: String(msg.mode ?? ''),
            source: String(msg.source ?? ''),
          });
          break;
        }
        case 'review_findings': {
          // The user-only findings table for one review round (kodo
          // doc/GUIDED_DEV_MODE.md). The extension host already reshaped the
          // wire payload into this action's camelCase shape (see
          // session/agent-event-translation.ts), so this only re-asserts the
          // types across the `postMessage` boundary, which is untyped.
          const rawFindings = Array.isArray(msg.findings) ? msg.findings : [];
          dispatch({
            type: 'review_findings',
            workProductId: String(msg.workProductId ?? ''),
            agent: String(msg.agent ?? ''),
            reviewerName: String(msg.reviewerName ?? ''),
            iteration: Number(msg.iteration ?? 0),
            maxRounds: Number(msg.maxRounds ?? 0),
            paths: (Array.isArray(msg.paths) ? msg.paths : []).map((path) => String(path)),
            findings: rawFindings.map((raw) => {
              const finding = raw as Record<string, unknown>;
              const rawLocations = Array.isArray(finding.locations) ? finding.locations : [];
              return {
                id: String(finding.id ?? ''),
                kind: String(finding.kind ?? ''),
                description: String(finding.description ?? ''),
                state: String(finding.state ?? ''),
                reportedBy: String(finding.reportedBy ?? ''),
                locations: rawLocations.map((rawLocation) => {
                  const location = rawLocation as Record<string, unknown>;
                  return {
                    path: String(location.path ?? ''),
                    firstLine: typeof location.firstLine === 'number' ? location.firstLine : null,
                    lastLine: typeof location.lastLine === 'number' ? location.lastLine : null,
                    excerpt: String(location.excerpt ?? ''),
                  };
                }),
              };
            }),
          });
          break;
        }
        case 'plan_state': {
          // The session's work-plan widget (kodo doc/PLANNING.md), pushed when a
          // planner creates the plan and on every `get_plan` /
          // `plan_step_forward` call — which is what makes the plan's progress
          // visible while the work happens, not only after a reload replays the
          // markers. Statuses are derived server-side from the plan log; never
          // recompute one here.
          const rawTasks = Array.isArray(msg.tasks) ? msg.tasks : [];
          dispatch({
            type: 'plan_state',
            reason: String(msg.reason ?? ''),
            issue: String(msg.issue ?? ''),
            createdBy: String(msg.createdBy ?? ''),
            context: String(msg.context ?? ''),
            tasks: rawTasks.map((raw) => {
              const task = raw as Record<string, unknown>;
              return {
                id: typeof task.id === 'number' ? task.id : 0,
                title: String(task.title ?? ''),
                status: String(task.status ?? ''),
              };
            }),
            currentTask: typeof msg.currentTask === 'number' ? msg.currentTask : null,
            complete: msg.complete === true,
            abandoned: msg.abandoned === true,
            abandonReason: String(msg.abandonReason ?? ''),
          });
          break;
        }
        case 'plan_conflict_critical':
          dispatch({ type: 'plan_conflict_critical', message: String(msg.message ?? '') });
          break;
        case 'agent_stuck_critical':
          dispatch({ type: 'agent_stuck_critical', message: String(msg.message ?? '') });
          break;
        case 'agent_cyclic_thinking_critical':
          dispatch({
            type: 'agent_cyclic_thinking_critical',
            message: String(msg.message ?? ''),
          });
          break;
        case 'agent_think_in_tool_call_critical':
          dispatch({
            type: 'agent_think_in_tool_call_critical',
            message: String(msg.message ?? ''),
          });
          break;
        case 'agent_tool_call_cyclic_critical':
          dispatch({
            type: 'agent_tool_call_cyclic_critical',
            message: String(msg.message ?? ''),
          });
          break;
        case 'file_review_request':
          dispatch({
            type: 'file_review_request',
            requestId: String(msg.requestId ?? ''),
            toolCallId: String(msg.toolCallId ?? ''),
            toolName: String(msg.toolName ?? ''),
            path: String(msg.path ?? ''),
            mode: msg.mode === 'modification' ? 'modification' : 'new_file',
            oldContent: String(msg.oldContent ?? ''),
            newContent: String(msg.newContent ?? ''),
          });
          break;
        case 'add_feedback_draft':
          // Convergent second entry point (the DiffPanel's right-click
          // "Add Feedback" item → kodo.addFeedback → host) for the exact same
          // action the in-panel button uses — both open the composer modal
          // off the live selection DiffPanel already reported.
          dispatch({ type: 'file_review_open_composer' });
          break;
        case 'diff_view_open':
          // The host read the two files behind a diff link (DiffLink → open_diff).
          dispatch({
            type: 'diff_view_open',
            label: String(msg.label ?? ''),
            oldText: String(msg.oldText ?? ''),
            newText: String(msg.newText ?? ''),
          });
          break;
        case 'mode_state':
          dispatch({
            type: 'mode_state',
            autonomous: Boolean(msg.autonomous),
            effectiveAutonomous: Boolean(msg.effectiveAutonomous),
            topAgent: String(msg.topAgent ?? ''),
            effectiveTopAgent: String(msg.effectiveTopAgent ?? ''),
            agents: coerceAgentRows(msg.agents),
            editControl: coerceEditControl(msg.editControl),
            commandControl: coerceCommandControl(msg.commandControl),
            editCommandLocked: Boolean(msg.editCommandLocked),
            thinkingLevel: String(msg.thinkingLevel ?? ''),
            thinkingFamily: coerceThinkingFamily(msg.thinkingFamily),
            thinkingTiers: Array.isArray(msg.thinkingTiers) ? msg.thinkingTiers.map((t) => String(t)) : [],
            running: Boolean(msg.running),
            workspaceConnected: msg.workspaceConnected !== false,
            interactive: msg.interactive !== false,
          });
          break;
        case 'agent_run_started':
          // The host started this session with `agent.run` (no typed prompt to
          // echo optimistically, unlike sendPrompt) — show its one prompt the
          // same way a typed one appears.
          dispatch({ type: 'prompt_sent', text: String(msg.text ?? '') });
          break;
        case 'sampling_state':
          dispatch({
            type: 'sampling_state',
            model: String(msg.model ?? ''),
            specs: Array.isArray(msg.specs) ? (msg.specs as SamplingParamSpec[]) : [],
            defaults: parseSamplingValues(msg.defaults),
            values: parseSamplingValues(msg.values),
          });
          break;
        case 'persist_session_id':
          // Stash the id so VS Code's panel serializer can resume this exact
          // session after a window reload / workspace reopen.
          vscode.setState({ sessionId: String(msg.sessionId ?? '') });
          break;
        case 'resume_offer':
          dispatch({ type: 'resume_offer', sessionId: String(msg.sessionId ?? '') });
          break;
        case 'restore_prompt':
          dispatch({ type: 'restore_prompt', text: String(msg.text ?? '') });
          break;
      }
    }
    window.addEventListener('message', onMessage);
    vscode.postMessage({ type: 'ready' });
    return () => window.removeEventListener('message', onMessage);
  }, []);

  function sendPrompt() {
    const el = inputRef.current;
    if (!el) return;
    const text = el.value.trim();
    if (!text || !state.connected) return;
    vscode.postMessage({ type: 'prompt', text });
    el.value = '';
    el.style.height = '';
    dispatch({ type: 'prompt_sent', text });
  }

  function handleKeyDown(e: KeyboardEvent) {
    if (e.key !== 'Enter') return;
    // "How to submit a prompt" (Kōdo Settings > General): enterSubmits=true
    // (default) sends on plain Enter, Shift+Enter adds a newline; false
    // reverses it. Only preventDefault the combo that should send — the
    // other falls through to the textarea's native newline-on-Enter behavior.
    const shouldSend = state.uiSettings.enterSubmits ? !e.shiftKey : e.shiftKey;
    if (shouldSend) {
      e.preventDefault();
      sendPrompt();
    }
  }

  // A turn is in progress iff the server reports phase "running" (forwarded as
  // `state.running` via the `mode_state` message). The older `state.stage`
  // signal is dead — the server's `state` event no longer carries a `stage`
  // field, so it is always 'IDLE' and must not gate the Stop button.
  const isRunning = state.running;
  // A benchmark's Stop means something until its run is stopping or over.
  const benchmarkStoppable =
    state.benchmark !== null && benchmarkActive(state.benchmark.job) && state.benchmark.job.status !== 'stopping';
  const isBlocked =
    state.pendingGate !== null ||
    state.pendingQuestion !== null ||
    state.pendingPermission !== null ||
    state.pendingStuckAlert !== null ||
    state.pendingFileReview !== null;
  const inputDisabled = !state.connected || isRunning || isBlocked;

  // The DiffPanel overlay stops above whichever decision box is pending at
  // the bottom (permission, stuck alert, edit review, approval gate), so its
  // buttons stay usable; with none pending it covers the whole view. Each
  // box is wrapped in a div carrying decisionBoxRef (only one renders at a
  // time) and the gap is re-measured whenever that box changes height.
  const decisionPending =
    state.pendingPermission !== null ||
    state.pendingStuckAlert !== null ||
    state.pendingFileReview !== null ||
    state.pendingGate !== null;
  const decisionBoxRef = useRef<HTMLDivElement>(null);
  const [diffBottomInset, setDiffBottomInset] = useState(0);
  const diffOpen = state.diffView !== null;
  useLayoutEffect(() => {
    const box = decisionBoxRef.current;
    if (!diffOpen || !decisionPending || !box) {
      setDiffBottomInset(0);
      return;
    }
    const measure = () => {
      // 6px of breathing room between the panel's edge and the box.
      setDiffBottomInset(Math.max(0, Math.ceil(window.innerHeight - box.getBoundingClientRect().top) + 6));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [diffOpen, decisionPending, state.pendingPermission, state.pendingStuckAlert, state.pendingFileReview, state.pendingGate]);
  const handleDiffSelection = useCallback(
    (selection: FileReviewSelection) => dispatch({ type: 'file_review_selection', ...selection }),
    [],
  );
  // The Sampling button in the composer's left column: shown always,
  // disabled when the active model exposes nothing to tune, so the column never
  // changes shape as models come and go.
  const samplingDisabled = !state.connected || state.samplingModel === '';
  const workspaceAction = workspaceButtonAction(state);

  function handleStop() {
    vscode.postMessage({ type: 'stop' });
  }

  function handleCompact() {
    vscode.postMessage({ type: 'compact_now' });
  }

  function handleDelete() {
    // Confirmation + deletion are driven by the extension host (native dialog).
    vscode.postMessage({ type: 'delete_session' });
  }

  function handleOpenWorkingDir() {
    // Adds the session's working directory to this window's workspace (the
    // host's `addWorkspaceFolder`); VS Code may reload the window to do it.
    vscode.postMessage({ type: 'open_working_dir' });
  }

  function handleReconnectWorkspace() {
    // Confirmation + the actual window reload are driven by the extension
    // host (native dialog + `SessionDeps.reconnectWorkspace`).
    vscode.postMessage({ type: 'reconnect_workspace' });
  }

  function handleAttach() {
    // The open dialog, validation, and file reading all live in the host; it
    // posts back `attachment_added` for each accepted file.
    vscode.postMessage({ type: 'attach_file' });
  }

  function removeAttachment(id: string) {
    // Drop the chip locally and tell the host to forget the file's content.
    dispatch({ type: 'attachment_removed', id });
    vscode.postMessage({ type: 'remove_attachment', id });
  }

  function handleInput(e: Event) {
    const el = e.currentTarget as HTMLTextAreaElement;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }

  function handleResume() {
    vscode.postMessage({ type: 'resume', sessionId: state.resumeSessionId ?? '' });
    dispatch({ type: 'resume_dismissed' });
  }

  const isEmpty = state.session.length === 0 && !state.streamingTokens && !state.streamingThinking && !state.awaitingLlm && !state.llmWaiting && !state.namingSession && !state.toolgenActive && !state.compacting;

  // A call still in flight is not in the history a reloaded window gets, so its
  // stage line has no card to sit on and goes to the end of the feed.
  const { activeScreening } = state;
  const strayScreening =
    activeScreening !== null &&
    !state.session.some((e) => e.type === 'tool_call' && e.toolCallId === activeScreening.toolCallId)
      ? activeScreening
      : null;

  // Shared by the top-level feed and every subsession group's inner transcript
  // (SubsessionGroupView) so `ask_user` gets the same live-panel special-case
  // wherever it appears.
  function renderEntry(entry: SessionEntry, key: number | string) {
    if (entry.type === 'ask_user') {
      // Keyed by toolCallId so local selections and the mount-only
      // auto-scroll survive history reconciliation reordering indexes.
      return (
        <AskUserPanel
          key={entry.toolCallId}
          entry={entry}
          requestId={
            state.pendingQuestion !== null && state.pendingQuestion.toolCallId === entry.toolCallId
              ? state.pendingQuestion.requestId
              : null
          }
          onRespond={(requestId: string, answers: AskUserAnswer[]) => {
            vscode.postMessage({ type: 'question_respond', requestId, answers });
            dispatch({ type: 'question_answered', toolCallId: entry.toolCallId, answers });
          }}
        />
      );
    }
    if (entry.type === 'session_params') {
      return (
        <SessionParamsView
          key={key}
          first={entry.first}
          changes={entry.changes}
          families={state.thinkingFamilies}
        />
      );
    }
    if (entry.type === 'security_review') {
      return (
        <SecurityReviewView
          key={key}
          entry={entry}
          onAddRule={(part, scope) => {
            const { toolCallId } = entry.review;
            vscode.postMessage({ type: 'security_add_rule', toolCallId, part, scope });
            dispatch({ type: 'security_rule_requested', toolCallId, part, scope });
          }}
        />
      );
    }
    const screeningStage =
      entry.type === 'tool_call' && entry.toolCallId === state.activeScreening?.toolCallId
        ? state.activeScreening.stage
        : null;
    return (
      <SessionEntryView key={key} entry={entry} uiSettings={state.uiSettings} screeningStage={screeningStage} />
    );
  }

  return (
    <div style={styles.root}>
      {/* Rate-limit toast (position: fixed — placement in the tree doesn't matter) */}
      {state.throttleToast !== null && (
        <ThrottleToast
          retryIn={state.throttleToast.retryIn}
          onClose={() => dispatch({ type: 'throttle_toast_dismissed' })}
        />
      )}

      {/* Resume banner */}
      {state.resumeSessionId !== null && (
        <ResumeBanner onResume={handleResume} onDismiss={() => dispatch({ type: 'resume_dismissed' })} />
      )}

      {state.lastPong !== null && (
        <div style={styles.pongLine}>Pong at {state.lastPong}</div>
      )}

      {/* Usage panel */}
      <UsagePanel
        sessionName={state.sessionName}
        workingDir={state.workingDir}
        workingDirOpen={state.workingDirOpen}
        onOpenWorkingDir={handleOpenWorkingDir}
        sessionLine={{
          bound: state.llmBound,
          label: state.llmLabel,
          nextLabel: state.llmNextLabel,
          autonomous: state.autonomous,
          editControl: state.editControl,
          commandControl: state.commandControl,
          thinkingLevel: state.thinkingLevel,
          thinkingFamily: state.thinkingFamily,
        }}
        cumulativeInputTokens={state.cumulativeInputTokens}
        cumulativeInputTokensUncached={state.cumulativeInputTokensUncached}
        cumulativeOutputTokens={state.cumulativeOutputTokens}
        lastCallTokens={state.lastCallTokens}
        contextStats={state.contextStats}
        subsessionContextStats={state.subsessionContextStats}
        compacting={state.compacting}
        onCompact={handleCompact}
      />

      {/* Session feed */}
      <div
        ref={streamRef}
        style={styles.stream}
        onScroll={handleStreamScroll}
        onWheel={handleStreamWheel}
        onKeyDown={handleStreamKeyDown}
        onTouchMove={markUserScrollUp}
        onPointerDown={handleStreamPointerDown}
      >
        {state.benchmark !== null && (
          <BenchmarkPanel view={state.benchmark} activity={state.benchmarkActivity} uiSettings={state.uiSettings} />
        )}
        {state.benchmark === null && groupSessionEntries(state.session).map((block) =>
          block.kind === 'entry' ? (
            renderEntry(block.entry, block.index)
          ) : (
            <SubsessionGroupView key={block.index} group={block} uiSettings={state.uiSettings}>
              {block.inner.map((e, j) => renderEntry(e, `${block.index}-${j}`))}
            </SubsessionGroupView>
          ),
        )}
        {state.streamingThinking && (
          <ThinkingBlock content={state.streamingThinking} isActive={state.thinkingActive} startedAt={state.thinkingStartedAt} />
        )}
        {state.streamingTokens && (
          <div style={styles.agentTokens}><Markdown content={state.streamingTokens} /></div>
        )}
        {state.toolgenActive && (
          <ToolgenBlock
            toolName={state.toolgenToolName}
            content={state.streamingToolgen}
            startedAt={state.toolgenStartedAt}
          />
        )}
        {strayScreening !== null && <ScreeningLine stage={strayScreening.stage} />}
        {state.namingSession && <NamingIndicator />}
        {state.compacting && <CompactingIndicator />}
        {state.llmWaiting && <LlmWaitingIndicator waiting={state.llmWaiting} />}
        {state.awaitingLlm && !state.llmWaiting && <AwaitingIndicator />}
        {/* A brand-new session's server-generated greeting (kodo/doc/WS_PROTOCOL.md
            §5.9i) lands in state.session and fills this in — see the 'greeting'
            SessionEntry case in SessionEntryView. This placeholder is only for
            the brief gap before it arrives, and for a disconnected panel. */}
        {isEmpty && !state.connected && 'Not connected to server.'}
      </div>

      {/* File events */}
      {state.fileEvents.length > 0 && (
        <FileEventList events={state.fileEvents} />
      )}

      {/* Permission prompt / stuck-agent alarm / approval gate (replace the
          prompt input when pending). Questions render in-feed as
          AskUserPanel; while one is pending the prompt input below stays
          disabled via isBlocked. */}
      {state.pendingPermission !== null ? (
        <div ref={decisionBoxRef}>
        <PermissionPanel
          permission={state.pendingPermission}
          onRespond={(action, feedback, remember) => {
            vscode.postMessage({
              type: 'permission_respond',
              requestId: state.pendingPermission!.requestId,
              action,
              feedback,
              remember,
            });
            dispatch({ type: 'permission_cleared' });
          }}
        />
        </div>
      ) : state.pendingStuckAlert !== null ? (
        <div ref={decisionBoxRef}>
        <StuckAlertPanel
          alert={state.pendingStuckAlert}
          onRespond={(action) => {
            vscode.postMessage({
              type: 'stuck_alert_respond',
              requestId: state.pendingStuckAlert!.requestId,
              action,
            });
            dispatch({ type: 'stuck_alert_cleared' });
          }}
        />
        </div>
      ) : state.pendingFileReview !== null ? (
        <div ref={decisionBoxRef}>
        <FileReviewPanel
          review={state.pendingFileReview}
          diffOpen={state.diffView?.kind === 'review'}
          onShowDiff={() => dispatch({ type: 'diff_view_show_review' })}
          selection={state.fileReviewSelection}
          drafts={state.fileReviewDrafts}
          composer={state.fileReviewComposer}
          onOpenComposer={() => dispatch({ type: 'file_review_open_composer' })}
          onEditDraft={(index) => dispatch({ type: 'file_review_edit_draft', index })}
          onCloseComposer={() => dispatch({ type: 'file_review_close_composer' })}
          onApplyComposer={(text) => dispatch({ type: 'file_review_apply_draft', text })}
          onRemoveDraft={(index) => dispatch({ type: 'file_review_remove_draft', index })}
          onRespond={(action, feedback) => {
            vscode.postMessage({
              type: 'file_review_respond',
              requestId: state.pendingFileReview!.requestId,
              action,
              feedback,
            });
            dispatch({ type: 'file_review_cleared' });
          }}
        />
        </div>
      ) : state.pendingGate !== null ? (
        <div ref={decisionBoxRef}>
        <ApprovalGate
          gate={state.pendingGate}
          onRespond={(action, feedback, artifactPath, resolvedFindingIds) => {
            vscode.postMessage({
              type: 'approval_respond',
              gateId: state.pendingGate!.gateId,
              action,
              feedback,
              artifactPath,
              resolvedFindingIds,
            });
            dispatch({ type: 'approval_cleared' });
          }}
        />
        </div>
      ) : !state.interactive ? (
        // A session started by `agent.run` (doc/WS_PROTOCOL.md §7.4h): the
        // agent takes no input, so the whole composer gives way to a status
        // strip. Stop and Delete are the two actions that still mean something.
        <div style={styles.lockedRow}>
          <span style={styles.lockedText}>
            {state.benchmark !== null
              ? benchmarkStoppable
                ? '🔒 A benchmark is running in this session — it takes no input.'
                : '🔒 This session ran a benchmark — it takes no input.'
              : isRunning
                ? '🔒 An agent is working on its own in this session — it takes no input.'
                : state.pendingQuestion !== null
                  ? // Agent Review's "open Agent Builder?" question, which the
                    // engine asks once the review is over (kodo/doc/AGENT_BUILDER.md §5.3).
                    '🔒 Answer the question above — this session takes no other input.'
                  : '🔒 This session ran an agent on its own — it takes no input.'}
          </span>
          <FooterButton
            style={{ ...styles.globalStopBtn, ...styles.lockedBtn }}
            onClick={handleStop}
            disabled={!state.connected || (state.benchmark !== null ? !benchmarkStoppable : !isRunning)}
            title={state.benchmark !== null ? 'Stop the benchmark (the trials that finished are kept)' : 'Stop the agent'}
          >
            {'🛑'}
          </FooterButton>
          <FooterButton
            style={{ ...styles.deleteBtn, ...styles.lockedBtn }}
            onClick={handleDelete}
            disabled={!state.connected}
            title="Delete this session (permanently removes all its history)"
          >
            {'🗑'}
          </FooterButton>
        </div>
      ) : (
        <div style={styles.composerRow}>
          {/* Left column: three buttons, each level with a row of the
              right-hand grid. Agent and Session each open their own anchored
              popup (AgentButton / ModeControls); Sampling opens a modal
              instead. The column itself lives here rather than in either
              button's own component because Sampling is driven by App's own
              state and handlers. */}
          <div style={styles.sessionCol}>
            <AgentButton
              topAgent={state.topAgent}
              effectiveTopAgent={state.effectiveTopAgent}
              agents={state.agents}
              connected={state.connected}
              running={state.running}
            />
            <ModeControls
              autonomous={state.autonomous}
              effectiveAutonomous={state.effectiveAutonomous}
              editControl={state.editControl}
              commandControl={state.commandControl}
              editCommandLocked={state.editCommandLocked}
              screening={state.screening}
              thinkingLevel={state.thinkingLevel}
              thinkingFamily={state.thinkingFamily}
              thinkingTiers={state.thinkingTiers}
              connected={state.connected}
              running={state.running}
            />
            {/* Disabled (rather than hidden) when the active model exposes no
                sampling parameters, so the column never changes shape as
                models come and go — the same rule its 🎛 predecessor had. */}
            <button
              type="button"
              style={
                samplingDisabled
                  ? { ...styles.sessionBtn, ...styles.sessionBtnDisabled }
                  : styles.sessionBtn
              }
              disabled={samplingDisabled}
              onClick={() => dispatch({ type: 'sampling_modal_open', open: true })}
              title={
                state.samplingModel === ''
                  ? 'Sampling parameters — unavailable for the active model'
                  : `Sampling parameters for ${state.samplingModel}`
              }
            >
              Sampling
            </button>
          </div>
          {/* Centre column: the prompt box (the only part that grows) over a
              single reserved row of attachment chips. */}
          <div style={styles.composerCenter}>
            <textarea
              ref={inputRef}
              style={inputDisabled ? styles.input : { ...styles.input, ...styles.inputActive }}
              placeholder={
                state.pendingQuestion !== null
                  ? 'Answer the questions above, then Confirm and Send…'
                  : state.uiSettings.enterSubmits
                    ? 'Type a prompt and press Enter…'
                    : 'Type a prompt and press Shift+Enter…'
              }
              disabled={inputDisabled}
              onKeyDown={handleKeyDown}
              onInput={handleInput}
            />
            <AttachedFilesArea files={state.attachedFiles} onRemove={removeAttachment} />
          </div>
          {/* Right column: a 2×3 grid, every button placed explicitly rather
              than flowing. Column 2 stacks attach, stop and delete; column 1 is
              shared between send and the one conditional button, 📂, which
              exists only while the working directory is not open in this
              window or the session's workspace is closed (workspaceButtonAction
              — opening the working directory wins when both apply):

                  nothing to open       something to open
                  [ ↑ ][ + ]            [ ↑ ][ + ]
                  [ ↑ ][🛑]            [ ↑ ][🛑]
                  [ ↑ ][🗑]            [📂][🗑]

              So send gives up its bottom row to 📂 rather than the grid
              carrying a third column that is empty almost all the time. Both
              states occupy the same footprint, so nothing beside the grid
              moves when the button comes and goes. */}
          <div style={styles.composerRight}>
            <FooterButton
              style={{
                ...styles.sendBtn,
                gridColumn: 1,
                // Every row 📂 isn't using: all three, or the top two.
                gridRow: workspaceAction === null ? '1 / 4' : '1 / 3',
              }}
              onClick={sendPrompt}
              disabled={inputDisabled}
              title={state.uiSettings.enterSubmits ? 'Send prompt (Enter)' : 'Send prompt (Shift+Enter)'}
            >
              {isRunning ? '…' : '↑'}
            </FooterButton>
            <FooterButton
              style={{ ...styles.attachBtn, gridColumn: 2, gridRow: 1 }}
              onClick={handleAttach}
              disabled={!state.connected || state.attachedFiles.length >= 9}
              title="Attach text files to the next prompt"
            >
              +
            </FooterButton>
            {workspaceAction !== null && (
              <FooterButton
                style={{ ...styles.reconnectBtn, gridColumn: 1, gridRow: 3 }}
                onClick={
                  workspaceAction === 'open_working_dir' ? handleOpenWorkingDir : handleReconnectWorkspace
                }
                disabled={!state.connected}
                title={
                  workspaceAction === 'open_working_dir'
                    ? 'Open the working directory in the VS Code workspace.'
                    : 'Open workspace associated with this session.'
                }
              >
                {'📂'}
              </FooterButton>
            )}
            <FooterButton
              style={{ ...styles.globalStopBtn, gridColumn: 2, gridRow: 2 }}
              onClick={handleStop}
              disabled={!state.connected || !isRunning}
              title="Stop all running agent work"
            >
              {'🛑'}
            </FooterButton>
            <FooterButton
              style={{ ...styles.deleteBtn, gridColumn: 2, gridRow: 3 }}
              onClick={handleDelete}
              disabled={!state.connected}
              title="Delete this session (permanently removes all its history)"
            >
              {'🗑'}
            </FooterButton>
          </div>
        </div>
      )}
      {/* Diff overlay (position: fixed) — over the session, under the
          review gate's modals. */}
      {state.diffView?.kind === 'link' && (
        <DiffPanel
          title={state.diffView.label}
          oldText={state.diffView.oldText}
          newText={state.diffView.newText}
          bottomInset={diffBottomInset}
          review={null}
          onSelection={handleDiffSelection}
          onClose={() => dispatch({ type: 'diff_view_close' })}
        />
      )}
      {state.diffView?.kind === 'review' && state.pendingFileReview !== null && (
        <DiffPanel
          title={`${state.pendingFileReview.path} (Review)`}
          oldText={state.pendingFileReview.mode === 'modification' ? state.pendingFileReview.oldContent : null}
          newText={state.pendingFileReview.newContent}
          bottomInset={diffBottomInset}
          review={{
            requestId: state.pendingFileReview.requestId,
            hasSelection: state.fileReviewSelection?.hasSelection ?? false,
          }}
          onSelection={handleDiffSelection}
          onClose={() => dispatch({ type: 'diff_view_close' })}
        />
      )}
      {state.samplingModalOpen && state.samplingModel !== '' && (
        <SamplingModal
          model={state.samplingModel}
          specs={state.samplingSpecs}
          defaults={state.samplingDefaults}
          values={state.samplingValues}
          onApply={(values) =>
            vscode.postMessage({ type: 'sampling_set', model: state.samplingModel, sampling: values })
          }
          onClose={() => dispatch({ type: 'sampling_modal_open', open: false })}
        />
      )}
    </div>
  );
}
