import * as assert from 'assert';

import type { Envelope } from '../envelope';
import { handleStatelessEnvelope } from '../session/agent-event-translation';

function translate(evtType: string, payload: Record<string, unknown>): Record<string, unknown>[] {
  const posted: Record<string, unknown>[] = [];
  const env = { v: 1, id: 'e1', kind: 'event', payload } as unknown as Envelope;
  assert.strictEqual(handleStatelessEnvelope(env, evtType, (msg) => posted.push(msg)), true);
  return posted;
}

suite('agent event translation — user.notes', () => {
  test('the attached notes are posted to the webview', () => {
    const notes = [
      { name: 'Fake S3', category: 'testing', scope: 'project', path: '/proj/.kodo/notes/a.md' },
      { name: 'Style', category: 'writing', scope: 'global', path: '/home/u/.kodo/notes/b.md' },
    ];
    assert.deepStrictEqual(translate('user.notes', { notes }), [{ type: 'sent_notes', notes }]);
  });

  test('a malformed payload posts an empty list', () => {
    assert.deepStrictEqual(translate('user.notes', {}), [{ type: 'sent_notes', notes: [] }]);
  });
});
