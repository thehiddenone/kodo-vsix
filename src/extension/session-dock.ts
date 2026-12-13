/**
 * The docked session view: one Kōdo session at a time in VS Code's Secondary
 * Side Bar, next to Chat and the other agents' views. The view is
 * `kodo.sessionView` in the `kodo-session` `secondarySidebar` container
 * (package.json), and needs VS Code 1.106+. It is off by default: sessions open
 * in editor tabs, and the view shows only once the user clears Kōdo Settings ›
 * General › "Open Kōdo sessions in editor tabs instead of the Secondary Side
 * Bar" (`UiSettings.sessionsInTabs`) — the positive context key
 * `kodo.dockEnabled`, set by `applySessionPlacement` (window-sessions.ts),
 * gates it, and older hosts never get it. Turning the option back on hands
 * the docked session off into a tab (`evacuateToTab`), and a docked session
 * remembered from before opens in a tab once the control connection is up
 * (`adoptRememberedIntoTab`) — the reconcile pass never reopens it, since it
 * lives on its own key. While the dock is off, nothing here loads a session.
 *
 * The view outlives the sessions shown in it. Each session gets a
 * {@link DockSessionHost} lease on the view, and switching sessions ends one
 * lease and starts the next (`load`). Which session the view shows:
 *   - on resolve (first open, a window reload, the view re-shown after VS Code
 *     disposed it): the one this window last docked — remembered per window id
 *     in globalState, like the open-tab list in window-sessions.ts but on a
 *     key of its own, so the reconcile pass never reopens it as a tab — and
 *     a new session when there is none;
 *   - "New Session" — the view's own button, and every new session the user
 *     starts elsewhere (`startBlankSession` in window-sessions.ts): a new
 *     session; the previous one is released into history;
 *   - "Open Session from History…": the picked one (`pickSession('dock')`). A
 *     session open in an editor tab here is moved into the dock;
 *   - "Move to Editor Tab": the docked session moves out into a tab and the
 *     dock starts a new one;
 *   - a session that closes itself (deleted, or held by another window): a
 *     new one.
 *
 * Moves use `SessionController.handOff`, which drops the connection without
 * releasing the session, so the server keeps it reserved for this window and
 * the next host reclaims it mid-turn, exactly as across a reload. Loads run one
 * at a time (`queue`) because a move awaits the old host's hand-off before
 * the next host may exist.
 */

import * as path from 'path';
import * as vscode from 'vscode';
import { kodoDiagnostics } from '../diagnostics';
import { reconcileSessionAction } from '../reconcile-policy';
import { SessionController } from '../session/controller';
import { DockSessionHost } from '../session/session-host';
import type { SessionDeps } from '../session/types';
import { sendControlAwait } from './control-send';
import { reconnectSessionWorkspace } from './session-resume';
import { state } from './state';
import { dockEnabledHere, findBySessionId, newSession, openExistingSession, sessionDeps } from './window-sessions';

export const SESSION_VIEW_ID = 'kodo.sessionView';

function dockedSessionKey(id: string = state.windowId): string {
  return `kodo.dockedSession.${id}`;
}

function rememberedDockedSession(): string {
  const raw = state.extensionContext?.globalState.get<string>(dockedSessionKey());
  return typeof raw === 'string' ? raw : '';
}

function rememberDockedSession(sessionId: string): void {
  void state.extensionContext?.globalState.update(dockedSessionKey(), sessionId || undefined);
}

export class SessionDock implements vscode.WebviewViewProvider {
  private view: vscode.WebviewView | null = null;
  private controller: SessionController | null = null;
  /** What to load once the view resolves (a session id, `''` for a new
   *  session); `null` loads the remembered one. */
  private pending: string | null = null;
  private queue: Promise<void> = Promise.resolve();

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    view.webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.file(path.join(state.extensionContext!.extensionPath, 'dist'))],
    };
    view.onDidDispose(() => this.onViewDisposed(view));
    const sessionId = this.pending ?? this.resumableDockedSession();
    this.pending = null;
    if (!dockEnabledHere()) {
      // Shown while another window turned docked sessions off; this window
      // catches up (and hides the view) on its next focus.
      return;
    }
    this.enqueue(sessionId);
  }

  /** Docked sessions were turned back on: a view VS Code kept resolved while
   *  it was hidden loads the remembered docked session, or a new one, as on a
   *  first resolve. An unresolved view does that when VS Code resolves it. */
  resume(): void {
    if (this.view && !this.controller) {
      this.enqueue(this.resumableDockedSession());
    }
  }

  /** The remembered docked session — unless it was opened in a tab meanwhile
   *  (the view was not shown since the reload): only an explicit pick moves a
   *  tab into the dock, so the view starts a new session instead. */
  private resumableDockedSession(): string {
    const remembered = rememberedDockedSession();
    return remembered && findBySessionId(remembered) ? '' : remembered;
  }

  /** Show *sessionId* in the dock (`''`: a new session), revealing the view.
   *  With docked sessions off, opens it in an editor tab instead, so nothing
   *  ever targets the hidden view. */
  openSession(sessionId: string): void {
    if (!dockEnabledHere()) {
      if (sessionId) {
        openExistingSession(sessionId);
      } else {
        newSession();
      }
      return;
    }
    if (!this.view) {
      // Resolving the view loads it; `<view id>.focus` is the command VS Code
      // registers for every contributed view.
      this.pending = sessionId;
      void vscode.commands.executeCommand(`${SESSION_VIEW_ID}.focus`);
      return;
    }
    this.view.show(false);
    this.enqueue(sessionId);
  }

  /** Reveal the view, keeping the session it shows. Resolving the view the
   *  first time loads the remembered docked session, or a new one. */
  show(): void {
    if (!dockEnabledHere()) {
      return;
    }
    if (this.view) {
      this.view.show(false);
    } else {
      void vscode.commands.executeCommand(`${SESSION_VIEW_ID}.focus`);
    }
  }

  /** Move the docked session into an editor tab, and start a new one here. */
  moveToTab(): void {
    void this.run(async () => {
      const current = this.controller;
      if (!current) {
        return;
      }
      const sessionId = current.sessionId;
      if (!sessionId) {
        void vscode.window.showInformationMessage('Kōdo: this session is still starting — try again in a moment.');
        return;
      }
      this.controller = null;
      await current.handOff();
      openExistingSession(sessionId);
      await this.load('');
    });
  }

  /**
   * Docked sessions were turned off: hand the docked session off into an
   * editor tab WITHOUT releasing it — like Move to Editor Tab, so a turn in
   * flight carries on in the tab — and forget it here; nothing new loads in
   * the dock. A session still starting (no id yet) is closed instead.
   * Resolves once done, so the caller can hide the view only afterwards.
   */
  evacuateToTab(): Promise<void> {
    return this.run(async () => {
      this.pending = null;
      const current = this.controller;
      if (!current) {
        return;
      }
      this.controller = null;
      rememberDockedSession('');
      const sessionId = current.sessionId;
      if (!sessionId) {
        current.close();
        return;
      }
      await current.handOff();
      openExistingSession(sessionId);
    });
  }

  /**
   * With docked sessions off, open the session this window last docked in an
   * editor tab, unless it is open here already, gone from the server, or held
   * by another window — the same rule the reconcile pass applies to
   * remembered tabs (`reconcileSessionAction`) — and forget it either way.
   * This is how a session docked before the option existed (or before a
   * reload, or while the view was never shown) comes back. Keeps it
   * remembered when the server cannot be reached, for the next `hello.ack`.
   */
  adoptRememberedIntoTab(): Promise<void> {
    return this.run(async () => {
      const remembered = rememberedDockedSession();
      if (!remembered || dockEnabledHere()) {
        return;
      }
      if (findBySessionId(remembered)) {
        rememberDockedSession('');
        return;
      }
      let resp: Record<string, unknown>;
      try {
        resp = await sendControlAwait('session.list');
      } catch {
        return;
      }
      if (dockEnabledHere() || rememberedDockedSession() !== remembered) {
        return; // turned back on, or replaced, while session.list was in flight
      }
      rememberDockedSession('');
      const list = Array.isArray(resp.sessions) ? (resp.sessions as Record<string, unknown>[]) : [];
      const info = list.find((s) => String(s.id ?? '') === remembered);
      if (findBySessionId(remembered) || reconcileSessionAction(Boolean(info), Boolean(info?.taken)) === 'forget') {
        return;
      }
      openExistingSession(remembered);
    });
  }

  private enqueue(sessionId: string): void {
    void this.run(() => this.load(sessionId));
  }

  /** Queue *step* after every earlier one; the returned promise settles when
   *  it is done (never rejects — a failure is logged). */
  private run(step: () => Promise<void>): Promise<void> {
    this.queue = this.queue.then(step).catch((err: unknown) => {
      kodoDiagnostics().appendLine(`[kodo] docked session view: ${String(err)}`);
    });
    return this.queue;
  }

  private async load(sessionId: string): Promise<void> {
    if (!dockEnabledHere()) {
      this.pending = null; // docked sessions were turned off meanwhile
      return;
    }
    const view = this.view;
    if (!view) {
      this.pending = sessionId;
      return;
    }
    const current = this.controller;
    if (current && sessionId !== '' && current.sessionId === sessionId) {
      current.reveal();
      return;
    }
    this.controller = null;
    current?.close();
    const inTab = sessionId ? findBySessionId(sessionId) : undefined;
    if (inTab) {
      await inTab.handOff();
    }
    if (this.view !== view) {
      this.pending = sessionId; // the view went away during the hand-off
      return;
    }
    const controller = new SessionController(this.deps(), new DockSessionHost(view), sessionId);
    this.controller = controller;
    state.sessions.set(controller.key, controller);
  }

  private deps(): SessionDeps {
    return sessionDeps({
      onSessionAssigned: (_c, sessionId) => rememberDockedSession(sessionId),
      onClosed: (c) => this.onControllerClosed(c),
      reconnectWorkspace: (sessionId) => reconnectSessionWorkspace(sessionId, 'dock'),
    });
  }

  private onControllerClosed(c: SessionController): void {
    state.sessions.delete(c.key);
    if (c !== this.controller) {
      return; // the dock replaced or moved it itself
    }
    // The session closed itself — deleted, or held by another window.
    this.controller = null;
    if (!state.deactivating) {
      rememberDockedSession('');
      if (dockEnabledHere()) {
        this.enqueue('');
      }
    }
  }

  /** VS Code disposed the view (e.g. the user hid it). The session is released
   *  like a closed tab but stays remembered, so showing the view again
   *  resumes it. */
  private onViewDisposed(view: vscode.WebviewView): void {
    if (this.view !== view) {
      return;
    }
    this.view = null;
    const c = this.controller;
    this.controller = null;
    c?.close();
  }
}
