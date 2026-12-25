/**
 * Command screening for one session (kodo doc/COMMAND_SCREENING.md): the stage
 * of the command being screened, whether screening is available here, the
 * security expert's decisions, and the "always allow" choices on them.
 * Keeps what a reloaded webview needs to show again.
 */

import type { ActiveScreening, ScreeningInfo } from '../command-screening';
import {
  parseActiveScreening,
  parseScreeningInfo,
  parseScreeningStage,
  parseSecurityReview,
} from '../command-screening';
import type { Envelope } from '../envelope';
import { makeRequest } from '../envelope';

type Post = (msg: Record<string, unknown>) => void;
type Send = (env: Envelope) => void;

interface RuleRequest {
  toolCallId: string;
  part: number;
  scope: 'session' | 'global';
}

export class ScreeningController {
  private info: ScreeningInfo | null = null;
  private active: ActiveScreening | null = null;
  private connected = false;
  /** `security.add_rule` requests still without an answer, by envelope id. */
  private readonly pendingRules = new Map<string, RuleRequest>();

  constructor(
    private readonly post: Post,
    private readonly send: Send,
  ) {}

  /** The screening slice of a `state` event or of `hello.ack`'s state. */
  applyState(payload: Record<string, unknown>): void {
    if (!('screening' in payload) && !('screening_active' in payload)) {
      return;
    }
    if ('screening' in payload) {
      this.info = parseScreeningInfo(payload.screening);
    }
    if ('screening_active' in payload) {
      this.active = parseActiveScreening(payload.screening_active);
    }
    this.rehydrate();
  }

  /** Attempt to handle `env`; `true` when it was a screening message. */
  handleEnvelope(env: Envelope, evtType: string): boolean {
    if (env.kind === 'event' && evtType === 'security.screening') {
      const toolCallId = String(env.payload.tool_call_id ?? '');
      const stage = parseScreeningStage(env.payload.stage);
      if (stage !== null) {
        if (stage !== 'done') {
          this.active = { toolCallId, stage };
        } else if (this.active?.toolCallId === toolCallId) {
          this.active = null;
        }
        this.post({ type: 'security_screening', toolCallId, stage });
      }
      return true;
    }
    if (env.kind === 'event' && evtType === 'security.review') {
      this.post({ type: 'security_review', review: parseSecurityReview(env.payload) });
      return true;
    }
    const request = env.kind === 'response' ? this.pendingRules.get(env.correlation_id ?? '') : undefined;
    if (request !== undefined) {
      this.pendingRules.delete(env.correlation_id ?? '');
      const refused = String(env.payload.error ?? env.payload.message ?? '') || 'Kōdo could not add the rule.';
      this.answer(request, env.payload.ok === true ? '' : refused);
      return true;
    }
    return false;
  }

  /** The `security_add_rule` webview message: an "always allow" choice on one
   *  part of a review. The server looks the rule up in its own record. */
  addRule(msg: Record<string, unknown>): void {
    const request: RuleRequest = {
      toolCallId: String(msg.toolCallId ?? ''),
      part: Number(msg.part ?? 0),
      scope: msg.scope === 'global' ? 'global' : 'session',
    };
    if (!this.connected) {
      this.answer(request, 'Not connected to the Kōdo server.');
      return;
    }
    const env = makeRequest('security.add_rule', {
      tool_call_id: request.toolCallId,
      part: request.part,
      scope: request.scope,
    });
    this.pendingRules.set(env.id, request);
    this.send(env);
  }

  /** The session's connection opened or closed. No answer can arrive for a
   *  request sent on a connection that is gone. */
  setConnected(connected: boolean): void {
    this.connected = connected;
    if (!connected) {
      const lost = [...this.pendingRules.values()];
      this.pendingRules.clear();
      for (const request of lost) {
        this.answer(request, 'The connection to the Kōdo server was lost before it answered.');
      }
    }
  }

  /** Show the current snapshot; also replayed on a fresh webview mount. */
  rehydrate(): void {
    this.post({ type: 'screening_state', info: this.info, active: this.active });
  }

  private answer(request: RuleRequest, error: string): void {
    this.post({ type: 'security_rule_result', ...request, error });
  }
}
