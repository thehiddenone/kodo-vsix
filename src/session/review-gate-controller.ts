/**
 * The Edit Control review gate (WS_PROTOCOL.md §6.5b): `prompt.edit_review`
 * requests and their `prompt.edit_review.response`. The proposed change is
 * shown by the webview itself, in its `DiffPanel` overlay — this controller
 * opens no editor tab, so closing the diff is never a decision (only the
 * review box's Approve / Reject / Submit Feedback answer the request). One
 * outstanding review at a time per session.
 */

import type { Envelope } from '../envelope';
import { makeResponse } from '../envelope';
import type { FileReviewData } from './types';

type Post = (msg: Record<string, unknown>) => void;
type Send = (env: Envelope) => void;

export class ReviewGateController {
  private pending: FileReviewData | null = null;

  constructor(private readonly post: Post) {}

  /** Null the pending request without responding (a new prompt supersedes it). */
  clear(): void {
    this.pending = null;
  }

  handleEditReviewRequest(env: Envelope): void {
    this.pending = {
      requestId: env.id,
      toolCallId: String(env.payload.tool_call_id ?? ''),
      toolName: String(env.payload.tool_name ?? ''),
      path: String(env.payload.path ?? ''),
      mode: env.payload.mode === 'modification' ? 'modification' : 'new_file',
      oldContent: String(env.payload.old_content ?? ''),
      newContent: String(env.payload.new_content ?? ''),
    };
    this.post({ type: 'file_review_request', ...this.pending });
  }

  respond(msg: Record<string, unknown>, send: Send): void {
    const rawFeedback = Array.isArray(msg.feedback) ? msg.feedback : [];
    const feedback = rawFeedback.map((f) => {
      const r = f as Record<string, unknown>;
      if (r.generalFeedback === true) {
        return { general_feedback: true, feedback: String(r.feedback ?? '') };
      }
      return {
        general_feedback: false,
        line_from: Number(r.lineFrom ?? 0),
        line_to: Number(r.lineTo ?? 0),
        targeted_code: String(r.targetedCode ?? ''),
        feedback: String(r.feedback ?? ''),
      };
    });
    send(
      makeResponse(String(msg.requestId ?? ''), {
        type: 'prompt.edit_review.response',
        action: String(msg.action ?? 'reject'),
        feedback,
      }),
    );
    this.pending = null;
  }

  /**
   * Backs the DiffPanel's right-click "Add Feedback" item (package.json
   * `webview/context` → `kodo.addFeedback`, whose argument carries the
   * panel's `data-vscode-context`): if `requestId` is this session's pending
   * review, tell the webview to open the feedback composer off the selection
   * it already holds — the exact action the in-panel "+ Add feedback" button
   * triggers — and report success so `extension.ts` stops looking.
   */
  tryAddFeedback(requestId: string): boolean {
    if (this.pending === null || requestId === '' || this.pending.requestId !== requestId) {
      return false;
    }
    this.post({ type: 'add_feedback_draft' });
    return true;
  }

  rehydrate(): void {
    if (this.pending !== null) {
      this.post({ type: 'file_review_request', ...this.pending });
    }
  }
}
