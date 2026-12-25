/**
 * SessionController — one Kōdo session bound to one webview host (a native VS
 * Code editor tab, or the Secondary Side Bar's docked session view — see
 * {@link SessionHost}) and its own WebSocket connection to the singleton server.
 *
 * A VS Code window hosts many of these at once. Each owns:
 *   - a {@link SessionHost} (the visible tab or docked view),
 *   - a dedicated `WsClient` (one session == one connection, so the server
 *     detects this session's disconnect via the socket closing, exactly as
 *     before — see SessionManager.drop_connection),
 *   - the per-session UI state cache that rehydrates the webview on 'ready'.
 *
 * Window-global concerns (llama/model management, the cloud/local radio, the
 * session picker) live in extension.ts on a separate session-less *control*
 * connection; they are NOT handled here.
 *
 * The state and behavior this class used to hold as one ~1740-line body now
 * live partly in composed delegates, each owning one cohesive slice:
 *   - {@link AttachmentManager} — staged prompt attachments.
 *   - {@link PromptGateManager} — the approval/permission/stuck-alert/question
 *     request-response pairs.
 *   - {@link ReviewGateController} — the Edit Control review gate (its diff
 *     is the webview's own DiffPanel).
 *   - {@link ModeToggleController} — Autonomous/workflow/Edit/Tool
 *     Control/Thinking level.
 *   - {@link ActivityCache} — stage/tokens/usage/context/file-events/
 *     history/name, the passive cache `rehydrate()` replays.
 * This class remains the connection lifecycle, the webview-message and
 * server-envelope dispatchers, the confirm-dialog flows, and `_rehydrate`'s
 * orchestration of the delegates above (in their original posting order).
 */

import * as path from 'path';
import * as vscode from 'vscode';
import { BenchmarkProgress, activityChunks, mergeActivity } from '../benchmark-view';
import type { BenchmarkActivity } from '../benchmark-view';
import { makeRequest } from '../envelope';
import type { Envelope } from '../envelope';
import type { SamplingContext, SamplingValues, ThinkingContext } from '../llm-registry-types';
import { parseSamplingValues } from '../llm-registry-types';
import { resolveLogicalPath } from '../logical-path';
import { parseSessionLlm, sameLlmSelection, UNBOUND_LLM } from '../session-llm';
import type { LlmSelection, SessionLlm } from '../session-llm';
import { WsClient } from '../ws-client';
import { handleStatelessEnvelope } from './agent-event-translation';
import { ActivityCache } from './activity-cache';
import { AttachmentManager } from './attachment-manager';
import { ModeToggleController } from './mode-toggle-controller';
import { PromptGateManager } from './prompt-gate-manager';
import { ReviewGateController } from './review-gate-controller';
import { ScreeningController } from './screening-controller';
import type { SessionHost, SessionPlacement } from './session-host';
import type {
  AgentRunRequest,
  AgentStartRequest,
  BenchmarkRunRequest,
  SessionDeps,
  SessionLaunch,
  UiSettings,
} from './types';
import { buildHtml, generateNonce } from './webview-html';

let _keySeq = 0;

export class SessionController {
  readonly key: string;
  /** Server-assigned session id; '' until the first hello.ack. */
  sessionId = '';
  /** True when opened blank (no id) → apply new-session defaults on hello.ack. */
  private readonly isNewSession: boolean;

  private readonly host: SessionHost;
  private readonly ws: WsClient;
  private connected = false;
  private disposed = false;
  /** Leaving this host for another one in this window (`handOff`): close
   *  without releasing, so the next host reclaims the session. */
  private handingOff = false;

  private deleting = false;
  private resolveDeleteProgress: (() => void) | null = null;

  private readonly attachments: AttachmentManager;
  private readonly gates: PromptGateManager;
  private readonly review: ReviewGateController;
  private readonly screening: ScreeningController;
  private readonly modeToggle: ModeToggleController;
  private readonly activity: ActivityCache;
  /** A benchmark session's run (kodo doc/BENCHMARK_SESSIONS.md §4): fed by
   *  `state.job`, `harbor.trial`, `harbor.finished` and `session.history`. */
  private readonly benchmark = new BenchmarkProgress();
  /** What the agent did in each of its trials (`harbor.activity`, kodo
   *  doc/BENCHMARK_SESSIONS.md §4.8). The server sends all of it again on
   *  every hello, so this only has to survive a webview reload. */
  private benchmarkActivity: BenchmarkActivity = {};

  private lastPrompt = '';
  private uiSettings: UiSettings;
  // Window-global half of the footer sampling control (which quant, its
  // launch-arg values, the parameter table) — refreshed by the host via
  // `updateSamplingContext` whenever the active model/registry changes.
  private samplingContext: SamplingContext;
  // This session's own LLM (kodo/doc/SESSION_LLM_BINDING.md), straight off the
  // server's `state.llm`. Once bound, the tab's thinking/sampling contexts
  // describe its pending selection rather than the sidebar's.
  private llm: SessionLlm = UNBOUND_LLM;

  // Per-session half: this session's own per-quant overrides, straight off
  // the server's `state.sampling`. Server-owned like `thinkingLevel` — never
  // optimistically updated here, so a parameter the server dropped or
  // clamped shows its real stored value rather than what was typed.
  private samplingValues: Record<string, SamplingValues> = {};
  // The session's working directory (`state.working_dir`) and the root label
  // it is bound under — the folder name to use when the user opens it here.
  private workingDir = '';
  private workingDirName = '';

  private readonly _pendingProjectCreate = new Map<string, (payload: Record<string, unknown>) => void>();

  constructor(
    private readonly deps: SessionDeps,
    host: SessionHost,
    sessionId: string,
    // Set only for a brand-new session opened to run a non-interactive agent
    // (`agent.run`) or a benchmark (`harbor.run`): sent once the server
    // assigns the session, in place of the usual new-session defaults.
    private readonly launch?: SessionLaunch,
  ) {
    this.key = `session-${++_keySeq}`;
    this.sessionId = sessionId;
    this.isNewSession = sessionId === '';
    this.host = host;
    this.uiSettings = deps.getUiSettings();
    this.samplingContext = deps.getSamplingContext(null);

    const post = (msg: Record<string, unknown>) => this._post(msg);
    const send = (env: Envelope) => this._sendStamped(env);
    this.attachments = new AttachmentManager(post, deps.getProjectRoot);
    this.gates = new PromptGateManager(post);
    this.review = new ReviewGateController(post);
    this.screening = new ScreeningController(post, send);
    this.modeToggle = new ModeToggleController(deps.getThinkingContext(null), post, send);
    this.activity = new ActivityCache(host, post);

    const webviewJsUri = host.webview.asWebviewUri(
      vscode.Uri.file(path.join(deps.context.extensionPath, 'dist', 'webview.js')),
    );
    host.webview.html = buildHtml(webviewJsUri, generateNonce());
    host.onMessage((msg) => this._onWebviewMessage(msg));
    host.onClosed(() => this._onDispose());
    // A bound session puts its own LLM into the sidebar when its tab comes to
    // the front, or its webview takes focus (kodo/doc/SESSION_LLM_BINDING.md §5).
    host.onActivated(() => this.deps.onActivated(this));

    this.ws = new WsClient(
      deps.wsUrl,
      (env) => this._onEnvelope(env),
      (connected) => this._onStatus(connected),
    );
    this.ws.connect();
  }

  /** Bring this session's tab (or the docked view) to the foreground. */
  reveal(): void {
    this.host.reveal();
  }

  /** Where this session is shown. */
  get placement(): SessionPlacement {
    return this.host.placement;
  }

  /** Close this session's tab (or lease on the docked view) and release the
   *  session — back to history, free for any window. */
  close(): void {
    this.host.close();
  }

  /**
   * Close this session here WITHOUT releasing it, so a new host in this window
   * picks it straight back up — moving a session between an editor tab and
   * the docked view (`src/extension/session-dock.ts`). The dropped connection
   * leaves the session reserved for this window, exactly as across a reload,
   * and the server replays whatever is still pending (an approval, an edit
   * review) to the next host's connection.
   */
  handOff(): void {
    this.handingOff = true;
    this.host.close();
  }

  /**
   * Retry this tab's connection right away if it is down — also after its
   * reconnect loop gave up. Called when the window's control connection
   * (re)opens, i.e. the server is known to be reachable again.
   */
  reconnectNow(): void {
    this.ws.reconnectNow();
  }

  /** This session's LLM binding, as the server last reported it. */
  get sessionLlm(): SessionLlm {
    return this.llm;
  }

  /** Whether this session's tab is the active one in its editor group, or
   *  its docked view is visible. */
  get isPanelActive(): boolean {
    return this.host.active;
  }

  /**
   * Snapshot the sidebar's current card into this session's pending selection
   * (`llm_selection.capture`, kodo/doc/SESSION_LLM_BINDING.md D7). A no-op
   * server-side for an unbound session.
   */
  captureLlmSelection(): void {
    if (this.connected && this.sessionId) {
      this._sendStamped(makeRequest('llm_selection.capture', {}));
    }
  }

  /**
   * Recompute this tab's thinking and sampling contexts (the host calls this on
   * every tab whenever the registry, the sidebar's card, or a profile/knob
   * changes) and re-push them. A bound tab describes its own pending
   * selection; an unbound one the sidebar's.
   */
  refreshLlmContexts(): void {
    const selection = this._contextSelection();
    this.modeToggle.updateThinkingContext(this.deps.getThinkingContext(selection));
    this.samplingContext = this.deps.getSamplingContext(selection);
    this._postSamplingState();
    this._postLlmState();
  }

  /** True when this session's tab is the foreground tab (or its docked view is
   *  visible) and its connection is ready. */
  get isActiveAndReady(): boolean {
    return this.host.active && this.connected && this.sessionId !== '';
  }

  /** Mirrors the private field's doc comment — read by `createProject()`'s
   *  disconnected-aware branch in extension.ts. */
  get workspaceConnected(): boolean {
    return this.modeToggle.workspaceConnected;
  }

  /**
   * Send a `project.create` request over this session's connection and await
   * the server's `project.create.done` / `project.create.error` response.
   * Backs the "Create Project" command: `{ path }` when the user picked a
   * concrete folder directly (that folder becomes the project root); `{ name
   * }` alone when a workspace is already open (the server reserves a fresh
   * sibling directory under the session's `physical_root` — the identical
   * has-workspace placement `CreateNewProjectTool` uses, see
   * `EngineCore._create_project`/doc/WS_PROTOCOL.md); `{ name, parent }` when
   * none is (the slug-named directory goes under *parent*, the folder the user
   * picked). Either way the project becomes the session's working directory
   * and is not added to the window.
   */
  createProject(
    payload: { path: string; force?: boolean } | { name: string; parent?: string },
    timeoutMs = 15_000,
  ): Promise<Record<string, unknown>> {
    const env = makeRequest('project.create', payload);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this._pendingProjectCreate.delete(env.id);
        reject(new Error('Timed out waiting for project.create response'));
      }, timeoutMs);
      this._pendingProjectCreate.set(env.id, (p) => {
        clearTimeout(timer);
        resolve(p);
      });
      this._sendStamped(env);
    });
  }

  // ------------------------------------------------------------------
  // Connection lifecycle
  // ------------------------------------------------------------------

  private _onStatus(connected: boolean): void {
    this.connected = connected;
    this._post({ type: 'status', connected });
    this.screening.setConnected(connected);
    if (connected) {
      this._sendHello();
    } else if (this.deleting) {
      // The server closed the socket after deleting the session → success.
      // Close the tab (the progress notification clears as the panel disposes).
      this.host.close();
    }
  }

  private _sendHello(): void {
    const payload: Record<string, unknown> = {
      client: 'vsix',
      version: '0.2.0',
      window_id: this.deps.windowId,
    };
    if (this.sessionId) {
      payload.session_id = this.sessionId;
    } else if (this.launch) {
      // About to `agent.run` or `harbor.run` this session: nobody chats in
      // it, so ask the server for no opening greeting (kodo/doc/WS_PROTOCOL.md
      // §4.1, §7.4h, §7.4j).
      payload.greet = false;
    }
    this._sendStamped(makeRequest('hello', payload));
  }

  /**
   * Stamp this session's id onto every request except `hello`, so the singleton
   * server routes the frame to this session's engine.
   */
  private _sendStamped(env: Envelope): void {
    if (env.kind === 'request' && env.payload.type !== 'hello') {
      env.payload.session_id = this.sessionId;
    }
    this.ws.send(env);
  }

  private _post(msg: Record<string, unknown>): void {
    this.host.post(msg);
  }

  // ------------------------------------------------------------------
  // Tab close → release the session (free for any window) — but NOT on a
  // window reload, where the serializer restores the tab and grace lets it
  // reclaim/resume from disk.
  // ------------------------------------------------------------------

  private _onDispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    if (this.resolveDeleteProgress) {
      this.resolveDeleteProgress();
      this.resolveDeleteProgress = null;
    }
    if (!this.deps.isDeactivating() && this.sessionId && !this.deleting && !this.handingOff) {
      // Explicit user close: free immediately (skip the disconnect grace).
      // (When deleting, the session is already gone — no release needed;
      // when handing off, the next host in this window is about to reclaim it.)
      this._sendStamped(makeRequest('session.release', { session_id: this.sessionId }));
    }
    this.ws.dispose();
    this.deps.onClosed(this);
  }

  /** Tear down without releasing (window reload / extension deactivate). */
  dispose(): void {
    this.disposed = true;
    this.ws.dispose();
  }

  // ------------------------------------------------------------------
  // WebView → controller
  // ------------------------------------------------------------------

  private _onWebviewMessage(msg: Record<string, unknown>): void {
    const send = (env: Envelope) => this._sendStamped(env);
    switch (msg.type) {
      case 'ready':
        this._rehydrate();
        break;
      case 'ping':
        this._sendStamped(makeRequest('ping'));
        break;
      case 'prompt': {
        const text = String(msg.text ?? '').trim();
        // A locked `agent.run` session has no composer; the server would refuse
        // the prompt anyway (doc/WS_PROTOCOL.md §7.4h).
        if (text && this.modeToggle.interactive) {
          void this._submitPrompt(text);
        }
        break;
      }
      case 'approval_respond':
        this.gates.respondApproval(msg, send);
        break;
      case 'permission_respond':
        this.gates.respondPermission(msg, send);
        break;
      case 'security_add_rule':
        this.screening.addRule(msg);
        break;
      case 'stuck_alert_respond':
        this.gates.respondStuckAlert(msg, send);
        break;
      case 'file_review_respond':
        this.review.respond(msg, send);
        break;
      case 'question_respond':
        this.gates.respondQuestion(msg, send);
        break;
      case 'stop':
        this._sendStamped(makeRequest('stop', {}));
        break;
      case 'compact_now':
        this._sendStamped(makeRequest('compact.now', {}));
        break;
      case 'checkpoint_undo':
        this._sendStamped(makeRequest('checkpoint.undo', { root: String(msg.root ?? ''), sha: String(msg.sha ?? '') }));
        break;
      case 'checkpoint_redo':
        this._sendStamped(makeRequest('checkpoint.redo', { root: String(msg.root ?? ''), sha: String(msg.sha ?? '') }));
        break;
      case 'checkpoint_rollback':
        void this._confirmCheckpointMove('rollback', String(msg.root ?? ''), String(msg.sha ?? ''));
        break;
      case 'checkpoint_roll_forward':
        void this._confirmCheckpointMove('roll_forward', String(msg.root ?? ''), String(msg.sha ?? ''));
        break;
      case 'delete_session':
        void this._confirmAndDelete();
        break;
      case 'reconnect_workspace':
        void this._confirmAndReconnectWorkspace();
        break;
      case 'open_working_dir':
        // The header's and footer's "open in workspace" buttons. Kōdo never
        // adds a scaffolded project to the window by itself.
        if (this.workingDir) {
          this.deps.addWorkspaceFolder(this.workingDir, this.workingDirName);
        }
        break;
      case 'attach_file':
        void this.attachments.attachFiles();
        break;
      case 'remove_attachment':
        this.attachments.remove(String(msg.id ?? ''));
        break;
      case 'mode_set':
        this.modeToggle.setAutonomous(Boolean(msg.autonomous));
        break;
      case 'agent_set':
        this.modeToggle.setTopAgent(String(msg.name ?? ''));
        break;
      case 'agents_refresh':
        // The Agent button's popup just opened — ask the server for a fresh
        // catalog (doc/WS_PROTOCOL.md §7.4g). The webview already renders
        // whatever it cached from the last reply while this is in flight.
        this.modeToggle.requestAgents();
        break;
      case 'edit_control_set':
        this.modeToggle.setEditControl(msg.editControl);
        break;
      case 'command_control_set':
        this.modeToggle.setCommandControl(msg.commandControl);
        break;
      case 'thinking_level_set':
        // Server-validated, unlike Edit/Tool Control — no optimistic local
        // update. The webview computed the next tier from the family/tiers
        // it was already given; the server replies (thinking_level.accepted)
        // and a `state` event carries the outcome either way, so the shown
        // value stays in sync even on rejection (it simply won't move).
        this._sendStamped(
          makeRequest('thinking_level.set', { thinking_level: String(msg.thinkingLevel ?? '') }),
        );
        break;
      case 'sampling_set': {
        // Server-validated like thinking_level.set, with one difference: bad
        // individual parameters are dropped/clamped rather than failing the
        // request, and the `state` event that follows carries the set that
        // actually stuck — so no optimistic local update here either.
        const model = String(msg.model ?? '');
        if (model) {
          this._sendStamped(
            makeRequest('sampling.set', { model, sampling: parseSamplingValues(msg.sampling) }),
          );
        }
        break;
      }
      case 'open_file': {
        const filePath = String(msg.path ?? '');
        // Tool-call paths are logical (folder-name-prefixed, WS_PROTOCOL.md
        // `workspace.folders`) rather than relative to a single project
        // root — resolving against `getProjectRoot()` double-counts that
        // root's own folder name in a single-root workspace, and picks the
        // wrong root entirely once more than one is open. Mirrors the
        // server's `resolve_logical` against the same folder map it uses.
        const resolved = resolveLogicalPath(this.deps.buildFolderMap(), filePath);
        if (resolved === null) {
          if (filePath) {
            void vscode.window.showErrorMessage(`Kōdo: Cannot open file — unknown workspace folder in "${filePath}".`);
          }
          break;
        }
        void vscode.commands.executeCommand('vscode.open', vscode.Uri.file(resolved)).then(
          () => undefined,
          (err: unknown) => vscode.window.showErrorMessage(`Kōdo: Cannot open file — ${String(err)}`),
        );
        break;
      }
      case 'open_path': {
        // An absolute path the server reported (a benchmark's log, kodo
        // doc/BENCHMARK_SESSIONS.md §5) — not a logical tool-call path.
        const filePath = String(msg.path ?? '');
        if (filePath) {
          void vscode.commands.executeCommand('vscode.open', vscode.Uri.file(filePath)).then(
            () => undefined,
            (err: unknown) => vscode.window.showErrorMessage(`Kōdo: Cannot open file — ${String(err)}`),
          );
        }
        break;
      }
      case 'reveal_path': {
        const target = String(msg.path ?? '');
        if (target) {
          void vscode.commands.executeCommand('revealFileInOS', vscode.Uri.file(target)).then(
            () => undefined,
            (err: unknown) => vscode.window.showErrorMessage(`Kōdo: Cannot show ${target} — ${String(err)}`),
          );
        }
        break;
      }
      case 'open_file_preview': {
        const filePath = String(msg.path ?? '');
        if (filePath) {
          void vscode.commands.executeCommand('markdown.showPreview', vscode.Uri.file(filePath)).then(
            () => undefined,
            (err: unknown) => vscode.window.showErrorMessage(`Kōdo: Cannot open file — ${String(err)}`),
          );
        }
        break;
      }
      case 'open_diff': {
        const prevPath = String(msg.prevPath ?? '');
        const newPath = String(msg.newPath ?? '');
        if (prevPath && newPath) {
          void this._openLinkDiff(prevPath, newPath, String(msg.label ?? ''));
        }
        break;
      }
    }
  }

  /**
   * Submit a prompt. Guided and Problem Solver mode both ride whatever roots
   * are already bound (VS Code workspace folders, or projects created via
   * `create_new_project`/`init_project`) — there is no separate binding step.
   */
  private async _submitPrompt(text: string): Promise<void> {
    // The webview already echoed this prompt into its own transcript
    // optimistically (App.tsx's sendPrompt/'prompt_sent'), before the host
    // ever sees this message — so a cancel here leaves that echo in place
    // with nothing sent; tell the user explicitly rather than let it look
    // like a silent hang.
    if (!(await this.deps.confirmLocalLaunch())) {
      void vscode.window.showWarningMessage('Kōdo: prompt not sent — llama.cpp was not started.');
      return;
    }
    this.lastPrompt = text;
    this.activity.resetForSubmit();
    this.gates.clearAll();
    this.review.clear();
    this._sendStamped(makeRequest('prompt.submit', { text: this.attachments.composePrompt(text) }));
    this.attachments.clear();
  }

  /**
   * Move the entire project's checkpoint state after a yes/no confirmation —
   * shared by the "Rollback to this state" / "Roll forward to this state"
   * links in {@link SessionEntryView}. Nothing is sent to the server until the
   * user confirms the native modal.
   */
  private async _confirmCheckpointMove(
    direction: 'rollback' | 'roll_forward',
    root: string,
    sha: string,
  ): Promise<void> {
    const isRollback = direction === 'rollback';
    const choice = await vscode.window.showWarningMessage(
      isRollback ? 'Rollback the project to this state?' : 'Roll the project forward to this state?',
      {
        modal: true,
        detail: isRollback
          ? 'This restores the entire project to its state right after this step ran, discarding any ' +
            'later changes from the working tree. Nothing is lost — you can roll forward again afterwards.'
          : 'This moves the entire project forward to its state right after this step ran.',
      },
      'Yes',
    );
    if (choice !== 'Yes') {
      return;
    }
    this._sendStamped(makeRequest(isRollback ? 'checkpoint.rollback' : 'checkpoint.roll_forward', { root, sha }));
  }

  /**
   * Delete this session after a yes/no confirmation. On confirm: show a ~5s
   * progress notification, clear the webview, and ask the server to delete the
   * session's files. The server closes the socket on success (→ close the tab)
   * or replies `session.delete.error` (→ hide the progress, show the error).
   */
  private async _confirmAndDelete(): Promise<void> {
    const choice = await vscode.window.showWarningMessage(
      'Delete this Kōdo session?',
      {
        modal: true,
        detail:
          'This is a destructive action that cannot be undone. All agent history ' +
          'associated with this session will be permanently deleted.\n\n' +
          'The project this session was working on will not be affected.',
      },
      'Yes',
    );
    if (choice !== 'Yes') {
      return;
    }

    if (!this.sessionId) {
      // Nothing persisted on the server yet — just close the tab.
      this.host.close();
      return;
    }

    this.deleting = true;
    // (1) Progress notification, shown for ~5s (resolved early on a server error).
    void vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: 'Deleting this session…',
        cancellable: false,
      },
      () =>
        new Promise<void>((resolve) => {
          this.resolveDeleteProgress = resolve;
          setTimeout(resolve, 5000);
        }),
    );
    // (2) Clear the webview content.
    this._post({ type: 'session_cleared' });
    // (3) Ask the server to delete the session's files.
    this._sendStamped(makeRequest('session.delete', { session_id: this.sessionId }));
  }

  /**
   * The webview's reconnect-workspace button (shown only while
   * `!workspaceConnected`, doc/WS_PROTOCOL.md §7.1b) — confirms, then
   * delegates the actual reload to `deps.reconnectWorkspace`, which reuses
   * the same reload/continuity plumbing `_resumeSessionIntoWorkspace` uses
   * for a mismatched picked session.
   */
  private async _confirmAndReconnectWorkspace(): Promise<void> {
    const choice = await vscode.window.showWarningMessage(
      'Do you want to load the workspace associated with the current Kōdo session?',
      { modal: true },
      'Yes',
    );
    if (choice !== 'Yes' || !this.sessionId) {
      return;
    }
    await this.deps.reconnectWorkspace(this.sessionId);
  }

  /**
   * A checkpoint undo/redo/rollback/roll-forward was blocked because the work
   * tree has edits Kōdo didn't make (it would otherwise silently overwrite
   * them). Ask the user how to proceed and resubmit the same request with a
   * `resolution`; the server retries with that decision applied.
   */
  private async _confirmCheckpointDirtyTree(env: Envelope): Promise<void> {
    const requestType = String(env.payload.type ?? '').replace(/\.needs_confirmation$/, '');
    const root = String(env.payload.root ?? '');
    const sha = String(env.payload.sha ?? '');
    const choice = await vscode.window.showWarningMessage(
      "This project has changes Kōdo didn't make",
      {
        modal: true,
        detail:
          "There are edits here that weren't made through Kōdo (e.g. typed directly into the " +
          'editor). Continuing would overwrite them.\n\n' +
          '"Stash & Continue" keeps those edits — they are re-applied afterwards. "Discard & ' +
          'Continue" proceeds without keeping them.',
      },
      'Stash & Continue',
      'Discard & Continue',
    );
    if (choice !== 'Stash & Continue' && choice !== 'Discard & Continue') {
      return;
    }
    const resolution = choice === 'Stash & Continue' ? 'stash' : 'discard';
    this._sendStamped(makeRequest(requestType, { root, sha, resolution }));
  }

  private _rehydrate(): void {
    // Re-persist the session id now that the webview is provably listening (it
    // just posted 'ready'). The live `persist_session_id` from _onHelloAck can
    // fire before the webview attaches its message listener — the hello round-
    // trip to the localhost server routinely beats the first React mount — and
    // is then lost. Without this, the id is never written to VS Code webview
    // state, so on the next window restore the panel deserializes with no id
    // and the server mints a brand-new session instead of resuming this one.
    if (this.sessionId) {
      this._post({ type: 'persist_session_id', sessionId: this.sessionId });
    }
    this._post({ type: 'workspace_status', hasWorkspace: this.deps.hasWorkspace() });
    this._postWorkingDir();
    this._post({ type: 'status', connected: this.connected });
    this.activity.rehydrateStage();
    this.modeToggle.postModeState();
    this._postSamplingState();
    this._postLlmState();
    this._post({ type: 'ui_settings', ...this.uiSettings });
    this.activity.rehydrateHistoryAndName();
    if (this.benchmark.snapshot() !== null) {
      this._postBenchmark();
      for (const chunk of activityChunks(this.benchmarkActivity)) {
        this._post({ type: 'benchmark_activity', chunk });
      }
    }
    if (this.lastPrompt) {
      this._post({ type: 'restore_prompt', text: this.lastPrompt });
    }
    this.modeToggle.rehydrateAwaitingLlm();
    this.activity.rehydrateTail();
    // Before the gates: an open permission prompt replaces the stage line.
    this.screening.rehydrate();
    this.gates.rehydrate();
    this.review.rehydrate();
    this.activity.rehydrateResumeOffer();
    // Staged attachments live on the host, so restore their chips on reload.
    this.attachments.rehydrate();
  }

  // ------------------------------------------------------------------
  // Server → controller cache → WebView
  // ------------------------------------------------------------------

  private _onEnvelope(env: Envelope): void {
    if (env.kind === 'stream_chunk') {
      this.activity.appendToken(String(env.payload.text ?? ''));
      return;
    }
    if (env.kind === 'thinking_chunk') {
      this._post({ type: 'thinking_token', text: String(env.payload.text ?? '') });
      return;
    }
    if (env.kind === 'toolgen_chunk') {
      this._post({
        type: 'toolgen_token',
        toolName: String(env.payload.tool_name ?? ''),
        text: String(env.payload.text ?? ''),
      });
      return;
    }
    if (env.kind === 'stream_end') {
      this._post({ type: 'stream_end' });
      return;
    }

    if (env.kind === 'response' && env.correlation_id) {
      const resolver = this._pendingProjectCreate.get(env.correlation_id);
      if (resolver) {
        this._pendingProjectCreate.delete(env.correlation_id);
        resolver(env.payload);
        return;
      }
    }

    const evtType = String(env.payload.type ?? '');

    if (this.screening.handleEnvelope(env, evtType)) {
      return;
    }

    if (env.kind === 'response' && evtType === 'pong') {
      this._post({ type: 'pong' });
      return;
    }

    if (env.kind === 'response' && evtType === 'hello.ack') {
      this._onHelloAck(env);
      return;
    }

    if (env.kind === 'response' && evtType === 'error') {
      // A refused `agent.run`, or a request the server turned down because
      // this session is locked (doc/WS_PROTOCOL.md §7.4h).
      const code = String(env.payload.code ?? '');
      if (code === 'agent_run_refused' || code === 'session_locked' || code === 'agent_run_only') {
        void vscode.window.showWarningMessage(`Kōdo: ${String(env.payload.message ?? code)}`);
        return;
      }
      if (code === 'harbor_run_refused') {
        // Nothing changed server-side: this is an ordinary blank session again.
        void vscode.window.showErrorMessage(
          `Kōdo: the benchmark was not started — ${String(env.payload.message ?? code)}`,
        );
        this.modeToggle.applyNewSessionDefaults();
        return;
      }
    }

    if (env.kind === 'response' && evtType === 'top_agents.list.ack') {
      // The Agent button's popup opened (`agents_refresh`) and asked for a
      // fresh catalog — see doc/WS_PROTOCOL.md §7.4g.
      this.modeToggle.applyTopAgentsList(env.payload);
      return;
    }

    if (env.kind === 'response' && evtType === 'session.delete.error') {
      // The server could not delete the session: hide the progress, keep the
      // tab open, and surface the error. (Nothing else happens.)
      this.deleting = false;
      if (this.resolveDeleteProgress) {
        this.resolveDeleteProgress();
        this.resolveDeleteProgress = null;
      }
      const message = String(env.payload.message ?? 'Unknown error');
      void vscode.window.showErrorMessage(`Kōdo: failed to delete this session — ${message}`);
      return;
    }

    if (env.kind === 'event' && evtType === 'state') {
      this.activity.setStage(String(env.payload.stage ?? 'IDLE'), env.payload.agent ? String(env.payload.agent) : null);
      const phase = String(env.payload.phase ?? '');
      // "stopped" only ever follows an explicit user Stop (FR-LLM-07) — unlike
      // a normal turn ending (which lands on "awaiting_user"/"done"/"error"),
      // so it's the one unambiguous signal to tell the webview to silence every
      // "waiting" indicator (thinking/toolgen/awaiting-LLM/run_command progress)
      // and drop an "Interrupted by user" callout into the feed.
      if (phase === 'stopped') {
        this._post({ type: 'interrupted' });
      }
      const wasRunning = this.modeToggle.isRunning;
      this.modeToggle.applyStateEvent(env.payload);
      // An `agent.run` session's turn just ended. The Model Importer writes
      // user catalog files from inside the session, which pushes no registry
      // update of its own — re-read it so the Local LLMs list shows them.
      if (wasRunning && !this.modeToggle.isRunning && !this.modeToggle.interactive) {
        this.deps.refreshLocalRegistry();
      }
      this._adoptSamplingValues(env.payload.sampling);
      this._adoptLlm(env.payload.llm);
      this._adoptWorkingDir(env.payload);
      this.screening.applyState(env.payload);
      this._adoptBenchmarkJob(env.payload.job);
      return;
    }

    // The user agreed to fix an Agent Review's concerns in Agent Builder
    // (kodo/doc/AGENT_BUILDER.md §5.3): open that session in a tab of its own.
    // Live only — the server never replays it, so a reload opens nothing.
    if (env.kind === 'event' && evtType === 'agent.handoff') {
      const name = String(env.payload.name ?? '');
      const prompt = String(env.payload.prompt ?? '');
      if (name && prompt) {
        this.deps.openAgentSession({ name, prompt });
      }
      return;
    }

    if (env.kind === 'event' && evtType === 'session.history') {
      const entries = env.payload.entries;
      if (Array.isArray(entries)) {
        if (this.benchmark.adoptHistory(entries as Record<string, unknown>[])) {
          this._postBenchmark();
        }
        this.activity.setSessionHistory(entries as Record<string, unknown>[], env.payload.subsessions);
      }
      return;
    }

    if (env.kind === 'event' && evtType === 'harbor.trial') {
      if (this.benchmark.addTrial(env.payload)) {
        this._postBenchmark();
      }
      return;
    }

    if (env.kind === 'event' && evtType === 'harbor.activity') {
      const merged = mergeActivity(this.benchmarkActivity, env.payload);
      if (merged !== null) {
        this.benchmarkActivity = merged;
        // The webview folds the same chunk the same way.
        this._post({ type: 'benchmark_activity', chunk: env.payload });
      }
      return;
    }

    if (env.kind === 'event' && evtType === 'harbor.finished') {
      this.benchmark.finish(env.payload);
      this._postBenchmark();
      this._notifyBenchmarkFinished(String(env.payload.outcome ?? ''));
      return;
    }

    if (env.kind === 'event' && evtType === 'session.name') {
      this.activity.setSessionName(String(env.payload.name ?? ''));
      return;
    }

    if (env.kind === 'event' && evtType === 'agent.started') {
      this.activity.setAgentStarted(String(env.payload.agent ?? ''));
      return;
    }

    if (env.kind === 'event' && evtType === 'file.change') {
      this.activity.addFileEvent({
        path: String(env.payload.path ?? ''),
        kind: String(env.payload.kind ?? 'modify'),
      });
      return;
    }

    if (env.kind === 'request' && evtType === 'prompt.approval') {
      this.gates.handleApproval(env);
      return;
    }

    if (env.kind === 'request' && evtType === 'prompt.permission') {
      this.gates.handlePermission(env);
      return;
    }

    if (env.kind === 'request' && evtType === 'prompt.stuck_alert') {
      this.gates.handleStuckAlert(env);
      return;
    }

    if (env.kind === 'request' && evtType === 'prompt.edit_review') {
      this.review.handleEditReviewRequest(env);
      return;
    }

    if (env.kind === 'request' && evtType === 'prompt.question') {
      this.gates.handleQuestion(env);
      return;
    }

    if (env.kind === 'event' && evtType === 'autonomous.changed') {
      const autonomous = Boolean(env.payload.autonomous ?? false);
      this.modeToggle.applyAutonomousChanged(autonomous);
      if (!autonomous) {
        void vscode.window.showInformationMessage('Kōdo: Autonomous mode has been turned off.');
      }
      return;
    }

    // llama.cpp is auto-started inside this session's engine run, so its state
    // events land here rather than on the control connection. Hand them to the
    // host's window-global handler (sidebar mirror + "starting…" progress).
    if (env.kind === 'event' && evtType === 'llama.state') {
      this.deps.onLlamaState(env.payload);
      return;
    }

    // Every remaining agent/tool-call narration and diagnostic event that
    // touches no controller state at all — see agent-event-translation.ts.
    if (handleStatelessEnvelope(env, evtType, (m) => this._post(m))) {
      return;
    }

    if (env.kind === 'event' && evtType === 'usage.update') {
      const cumulativeInputTokens = Number(env.payload.cumulative_input_tokens ?? 0);
      const cumulativeInputTokensUncached = Number(env.payload.cumulative_input_tokens_uncached ?? 0);
      const cumulativeOutputTokens = Number(env.payload.cumulative_output_tokens ?? 0);
      const durationSeconds = Number(env.payload.duration_seconds ?? 0);
      const raw = env.payload.last_call_tokens;
      const lastCallTokens =
        raw && typeof raw === 'object'
          ? {
              input: Number((raw as Record<string, unknown>).input ?? 0),
              output: Number((raw as Record<string, unknown>).output ?? 0),
              cache_write: Number((raw as Record<string, unknown>).cache_write ?? 0),
              cache_read: Number((raw as Record<string, unknown>).cache_read ?? 0),
            }
          : null;
      this.activity.setUsage(
        cumulativeInputTokens,
        cumulativeInputTokensUncached,
        cumulativeOutputTokens,
        lastCallTokens,
        durationSeconds,
      );
      return;
    }

    if (env.kind === 'event' && evtType === 'context.stats') {
      const rawSub = env.payload.subsession;
      const subsession =
        rawSub && typeof rawSub === 'object'
          ? {
              currentTokens: Number((rawSub as Record<string, unknown>).current_tokens ?? 0),
              limitTokens: Number((rawSub as Record<string, unknown>).limit_tokens ?? 0),
              percent: Number((rawSub as Record<string, unknown>).percent ?? 0),
            }
          : null;
      this.activity.setContextStats(
        {
          currentTokens: Number(env.payload.current_tokens ?? 0),
          limitTokens: Number(env.payload.limit_tokens ?? 0),
          percent: Number(env.payload.percent ?? 0),
          canCompact: Boolean(env.payload.can_compact ?? false),
        },
        subsession,
      );
      return;
    }

    if (env.kind === 'event' && evtType === 'context.compacting') {
      this.activity.setCompacting(Boolean(env.payload.active ?? false));
      return;
    }

    if (
      env.kind === 'response' &&
      evtType.startsWith('checkpoint.') &&
      evtType.endsWith('.needs_confirmation')
    ) {
      void this._confirmCheckpointDirtyTree(env);
      return;
    }

    if (env.kind === 'event' && evtType === 'resume_offer') {
      this.activity.setResumeOffer(String(env.payload.session_id ?? ''));
      return;
    }

    // Server-initiated API-key request for THIS session's LLM call. Reply on
    // this session's connection via the shared SecretStorage-backed handler.
    if (env.kind === 'request' && evtType === 'api_key.request') {
      this.deps.handleApiKeyRequest(String(env.payload.vendor ?? ''), env.id, (e) => this._sendStamped(e));
      return;
    }

    // Server-initiated folder-picker request for `scaffold_new_project`'s
    // interactive bootstrap path (no project/workspace bound yet). Host-native
    // dialog only, no webview UI involved.
    if (env.kind === 'request' && evtType === 'prompt.choose_project_folder') {
      this.deps.chooseProjectFolder(env.id, (e) => this._sendStamped(e));
      return;
    }

    if (env.kind === 'event' && evtType === 'api_key.revoke') {
      const vendor = String(env.payload.vendor ?? '');
      if (vendor) {
        this.deps.revokeApiKey(vendor);
      }
      return;
    }
  }

  /** Forwarded to the review gate — see its doc comment. */
  tryAddFeedback(requestId: string): boolean {
    return this.review.tryAddFeedback(requestId);
  }

  /**
   * A tool call's diff link (`open_diff`): read the before/after files the
   * server kept for it and hand their text to the webview's own DiffPanel
   * (`diff_view_open`) — no editor tab. A file that cannot be read, or that
   * holds a NUL byte (binary), is reported instead of shown.
   */
  private async _openLinkDiff(prevPath: string, newPath: string, label: string): Promise<void> {
    const decoder = new TextDecoder('utf-8');
    try {
      const [oldBytes, newBytes] = await Promise.all([
        vscode.workspace.fs.readFile(vscode.Uri.file(prevPath)),
        vscode.workspace.fs.readFile(vscode.Uri.file(newPath)),
      ]);
      const oldText = decoder.decode(oldBytes);
      const newText = decoder.decode(newBytes);
      if (oldText.includes('\0') || newText.includes('\0')) {
        void vscode.window.showWarningMessage(`Kōdo: ${label || newPath} is a binary file — there is no text diff to show.`);
        return;
      }
      this._post({ type: 'diff_view_open', label, oldText, newText });
    } catch (err) {
      void vscode.window.showErrorMessage(`Kōdo: Cannot open diff — ${String(err)}`);
    }
  }

  private _onHelloAck(env: Envelope): void {
    if (env.payload.error === 'session_in_use') {
      // A restored/resumed tab whose session is now held by another window.
      void vscode.window.showWarningMessage(
        'This Kōdo session is open in another window. Close it there first to reopen it here.',
      );
      this.host.close();
      return;
    }

    const assigned = env.payload.session_id;
    if (typeof assigned === 'string' && assigned) {
      this.sessionId = assigned;
      this.deps.onSessionAssigned(this, assigned);
      // Persist the id INTO the webview so the panel serializer can resume this
      // exact session after a window reload / workspace reopen.
      this._post({ type: 'persist_session_id', sessionId: assigned });
    }

    // Per-session syncs now that the id is confirmed.
    this._sendStamped(
      makeRequest('workspace.folders', {
        physical_root: this.deps.getPhysicalRoot(),
        folders: this.deps.buildFolderMap(),
        code_workspace_file: this.deps.getCodeWorkspaceFile(),
      }),
    );

    // thinking_level is server-owned and always present in `state` regardless
    // of new-vs-resumed (a new session is seeded server-side from the active
    // model's family default — doc/SESSIONS.md) — hydrate it uniformly.
    const state = env.payload.state as Record<string, unknown> | undefined;
    this.modeToggle.setThinkingLevelFromHello(String(state?.thinking_level ?? ''));
    // Fetch the agent catalog eagerly, once per connection, rather than
    // waiting for the Agent button's popup to be opened: without this, the
    // button shows the raw wire name ("kodo_problem_solver") until the user
    // clicks it, since `topAgent` itself arrives with `state` independently of
    // the catalog that resolves it to a label ("Problem Solver"). The popup
    // still re-requests on every open (AgentButton.tsx) to pick up
    // installs/deletions mid-session; this call only removes the initial gap.
    this.modeToggle.requestAgents();
    // Same uniform-hydration reasoning as thinking_level: `sampling` is always
    // present in `state` (empty `{}` for a session that never tuned anything),
    // for both a new and a resumed session.
    this._adoptSamplingValues(state?.sampling);
    this._adoptLlm(state?.llm);
    if (state) {
      this._adoptWorkingDir(state);
      this.screening.applyState(state);
    }
    // A restored tab that is already in front fires no view-state change, so
    // put its LLM into the sidebar now (a no-op while it is unbound).
    if (this.host.active) {
      this.deps.onActivated(this);
    }

    this._adoptBenchmarkJob(state?.job);
    if (this.isNewSession && this.launch?.kind === 'agent_run') {
      void this._startAgentRun(this.launch.run);
    } else if (this.isNewSession && this.launch?.kind === 'agent_start') {
      void this._startAgentSession(this.launch.run);
    } else if (this.isNewSession && this.launch?.kind === 'benchmark') {
      this._startBenchmark(this.launch.run);
    } else if (this.isNewSession) {
      this.modeToggle.applyNewSessionDefaults();
    } else if (state) {
      this.modeToggle.applyResumedState(state);
    }
  }

  /**
   * Run this brand-new session's one prompt on a non-interactive agent
   * (`agent.run`, doc/WS_PROTOCOL.md §7.4h). Same llama.cpp launch confirmation
   * as a typed prompt; a declined launch leaves an ordinary blank session.
   */
  private async _startAgentRun(run: AgentRunRequest): Promise<void> {
    if (!(await this.deps.confirmLocalLaunch())) {
      void vscode.window.showWarningMessage('Kōdo: the agent was not started — llama.cpp was not started.');
      this.modeToggle.applyNewSessionDefaults();
      return;
    }
    this.lastPrompt = run.prompt;
    this.activity.resetForSubmit();
    this.modeToggle.startAgentRun(run.name, run.prompt);
    this._post({ type: 'agent_run_started', text: run.prompt });
  }

  /**
   * Start this brand-new, interactive session on *run.name* with *run.prompt*
   * as its first prompt (`agent.handoff`, kodo/doc/AGENT_BUILDER.md §5.3). The
   * prompt goes through the ordinary submit path — same llama.cpp launch
   * confirmation, same bubble — so it reads and runs like one the user typed.
   * A declined launch leaves the session open on that agent, with the prompt
   * shown but not sent, as a declined typed prompt is.
   */
  private async _startAgentSession(run: AgentStartRequest): Promise<void> {
    this.modeToggle.applyNewSessionDefaults(run.name);
    this._post({ type: 'agent_run_started', text: run.prompt });
    await this._submitPrompt(run.prompt);
  }

  /**
   * Make this brand-new session a benchmark session (`harbor.run`,
   * kodo/doc/WS_PROTOCOL.md §7.4j). No llama.cpp launch confirmation: the
   * user chose the model in the Benchmark modal, and the server loads it.
   * The tab locks at once; a refusal unlocks it again (`_onEnvelope`).
   */
  private _startBenchmark(run: BenchmarkRunRequest): void {
    this.modeToggle.lockForJob();
    this._sendStamped(
      makeRequest('harbor.run', {
        agent: run.agent,
        model: run.model,
        suite: run.suite,
        attempts: run.attempts,
        control: run.control,
        thinking_level: run.thinkingLevel,
      }),
    );
  }

  /** Adopt `state.job`; push the benchmark view when it changed. */
  private _adoptBenchmarkJob(raw: unknown): void {
    if (this.benchmark.adoptJob(raw)) {
      this._postBenchmark();
    }
  }

  private _postBenchmark(): void {
    this._post({ type: 'benchmark', view: this.benchmark.snapshot() });
  }

  /** A run can take hours: say when it ends, unless its tab is in front. */
  private _notifyBenchmarkFinished(outcome: string): void {
    if (this.host.active) {
      return;
    }
    const ended: Record<string, string> = {
      completed: 'finished',
      failed: 'failed',
      stopped: 'was stopped',
      interrupted: 'was interrupted',
    };
    const message = `Kōdo: ${this.host.label} ${ended[outcome] ?? 'ended'}.`;
    const show = outcome === 'failed' ? vscode.window.showWarningMessage : vscode.window.showInformationMessage;
    void show(message, 'Show').then((choice) => {
      if (choice === 'Show') {
        this.reveal();
      }
    });
  }

  /** Re-push the folder map (e.g. after onDidChangeWorkspaceFolders). */
  pushWorkspaceFolders(): void {
    if (!this.connected || !this.sessionId) {
      return;
    }
    this._sendStamped(
      makeRequest('workspace.folders', {
        physical_root: this.deps.getPhysicalRoot(),
        folders: this.deps.buildFolderMap(),
        code_workspace_file: this.deps.getCodeWorkspaceFile(),
      }),
    );
  }

  /** Notify the webview of a workspace folder change: the open/close gate,
   *  and whether the session's working directory is now one of the folders. */
  postWorkspaceStatus(hasWorkspace: boolean): void {
    this._post({ type: 'workspace_status', hasWorkspace });
    this._postWorkingDir();
  }

  /** Adopt the server's `state.working_dir` (the directory the session last
   *  scaffolded, else its first root — kodo/doc/WS_PROTOCOL.md §5.1). */
  private _adoptWorkingDir(payload: Record<string, unknown>): void {
    const workingDir = typeof payload.working_dir === 'string' ? payload.working_dir : '';
    const workingDirName = typeof payload.working_dir_name === 'string' ? payload.working_dir_name : '';
    if (workingDir === this.workingDir && workingDirName === this.workingDirName) {
      return;
    }
    this.workingDir = workingDir;
    this.workingDirName = workingDirName;
    this._postWorkingDir();
  }

  /** The header line under the session name, and the "open in workspace"
   *  buttons' visibility. `open` is decided here, not by the server: only this
   *  window knows its folders, and a scaffold never adds one. */
  private _postWorkingDir(): void {
    this._post({
      type: 'working_dir',
      path: this.workingDir,
      open: this.workingDir === '' || this.deps.isWorkspaceFolderOpen(this.workingDir),
    });
  }

  /** The selection this tab's contexts describe: its pending one once bound,
   *  `null` (the sidebar's) while unbound. */
  private _contextSelection(): LlmSelection | null {
    return this.llm.bound ? this.llm.selection : null;
  }

  /** Adopt the server's `state.llm`; re-derive the contexts when what they
   *  describe moved, else just re-post the header line. */
  private _adoptLlm(raw: unknown): void {
    const before = this._contextSelection();
    const wasBound = this.llm.bound;
    this.llm = parseSessionLlm(raw);
    if (this.llm.bound !== wasBound || !sameLlmSelection(before, this._contextSelection())) {
      this.refreshLlmContexts();
    } else {
      this._postLlmState();
    }
  }

  /** Push the header line's LLM half, plus the family map that names the
   *  thinking tiers in a `session_params` entry. */
  private _postLlmState(): void {
    this._post({
      type: 'llm_state',
      bound: this.llm.bound,
      label: this.llm.label,
      nextLabel: this.llm.nextLabel,
      families: this.deps.getThinkingFamilies(),
    });
  }

  /** Adopt the server's `state.sampling` map (all quants) and re-push. */
  private _adoptSamplingValues(raw: unknown): void {
    const next: Record<string, SamplingValues> = {};
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      for (const [model, values] of Object.entries(raw as Record<string, unknown>)) {
        next[model] = parseSamplingValues(values);
      }
    }
    this.samplingValues = next;
    this._postSamplingState();
  }

  /** Push both halves the footer button and its modal need. `model: ''`
   *  (cloud) means the webview renders no button at all. */
  private _postSamplingState(): void {
    const model = this.samplingContext.model;
    this._post({
      type: 'sampling_state',
      model,
      specs: this.samplingContext.specs,
      defaults: this.samplingContext.defaults,
      values: model ? (this.samplingValues[model] ?? {}) : {},
    });
  }

  /**
   * Apply new "Show Timestamps" flags (the host calls this on every open
   * session tab right after the user changes them in Kōdo Settings) and push
   * them to the webview immediately, without waiting for a reload.
   */
  updateUiSettings(settings: UiSettings): void {
    this.uiSettings = settings;
    this._post({ type: 'ui_settings', ...settings });
  }
}
