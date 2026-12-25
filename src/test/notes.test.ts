import * as assert from 'assert';

import { noteChipTitle, parseNoteRefs } from '../note-refs';
import type { NoteRef } from '../note-refs';
import { reducer, initial } from '../webview/reducer';
import type { SessionEntry, State } from '../webview/types';

const NOTE: NoteRef = {
  name: 'Upload tests need the fake S3 server',
  category: 'testing',
  scope: 'project',
  path: '/proj/.kodo/notes/20261224-150211-upload-tests.md',
};
const GLOBAL_NOTE: NoteRef = {
  name: 'Prefers short commit messages',
  category: 'user_preference',
  scope: 'global',
  path: '/home/u/.kodo/notes/20261220-101500-commit-messages.md',
};

function userMessages(state: State): Extract<SessionEntry, { type: 'user_message' }>[] {
  return state.session.flatMap((e) => (e.type === 'user_message' ? [e] : []));
}

suite('parseNoteRefs', () => {
  test('reads the notes of the wire list', () => {
    assert.deepStrictEqual(parseNoteRefs([NOTE, GLOBAL_NOTE]), [NOTE, GLOBAL_NOTE]);
  });

  test('anything that is not a list yields no notes', () => {
    assert.deepStrictEqual(parseNoteRefs(undefined), []);
    assert.deepStrictEqual(parseNoteRefs({ notes: [NOTE] }), []);
  });

  test('an entry without a path is left out', () => {
    assert.deepStrictEqual(parseNoteRefs([null, 'x', { name: 'No path' }, NOTE]), [NOTE]);
  });

  test('missing fields fall back, and the path stands in for a missing name', () => {
    assert.deepStrictEqual(parseNoteRefs([{ path: '/n.md' }]), [
      { name: '/n.md', category: '', scope: 'project', path: '/n.md' },
    ]);
  });
});

suite('noteChipTitle', () => {
  test('names the scope, the category and the file', () => {
    assert.strictEqual(
      noteChipTitle(NOTE), `Note for this project\nCategory: testing\nOpen ${NOTE.path}`,
    );
    assert.strictEqual(
      noteChipTitle(GLOBAL_NOTE),
      `Note for all projects\nCategory: user_preference\nOpen ${GLOBAL_NOTE.path}`,
    );
  });
});

suite('reducer — notes attached to a prompt', () => {
  test('sent_notes lands on the latest user message only', () => {
    let state = reducer(initial, { type: 'prompt_sent', text: 'first' });
    state = reducer(state, { type: 'prompt_sent', text: 'second' });
    state = reducer(state, { type: 'sent_notes', notes: [NOTE] });
    assert.deepStrictEqual(userMessages(state).map((m) => m.notes), [[], [NOTE]]);
  });

  test('sent_notes and sent_attachments keep each other on the bubble', () => {
    const attachments = [{ name: 'a.txt', path: '/s/a.txt' }];
    let state = reducer(initial, { type: 'prompt_sent', text: 'hi' });
    state = reducer(state, { type: 'sent_attachments', attachments });
    state = reducer(state, { type: 'sent_notes', notes: [NOTE] });
    state = reducer(state, { type: 'sent_attachments', attachments });
    const [message] = userMessages(state);
    assert.deepStrictEqual(message.attachments, attachments);
    assert.deepStrictEqual(message.notes, [NOTE]);
  });

  test('sent_notes without a user message changes nothing', () => {
    const state = reducer(initial, { type: 'sent_notes', notes: [NOTE] });
    assert.deepStrictEqual(state.session, []);
  });

  test('a replayed user message carries its notes, and one without the field has none', () => {
    const state = reducer(initial, {
      type: 'session_history',
      entries: [
        { type: 'user_message', content: 'fix the upload test', notes: [NOTE, GLOBAL_NOTE] },
        { type: 'user_message', content: 'thanks' },
      ],
      subsessions: {},
    });
    assert.deepStrictEqual(userMessages(state).map((m) => m.notes), [[NOTE, GLOBAL_NOTE], []]);
  });
});
