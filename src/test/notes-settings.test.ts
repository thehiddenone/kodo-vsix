import * as assert from 'assert';

import { DEFAULT_NOTES_SETTINGS, parseNotesSettings } from '../extension/notes-settings';

suite('parseNotesSettings', () => {
  test('each delivery choice is read as sent', () => {
    for (const delivery of ['on_demand', 'match_prompt', 'list_all']) {
      assert.deepStrictEqual(parseNotesSettings({ type: 'notes_settings.get.ack', delivery }), { delivery });
    }
  });

  test('an unknown or missing value reads as the default', () => {
    assert.strictEqual(DEFAULT_NOTES_SETTINGS.delivery, 'on_demand');
    assert.deepStrictEqual(parseNotesSettings({ delivery: 'always' }), DEFAULT_NOTES_SETTINGS);
    assert.deepStrictEqual(parseNotesSettings({ delivery: 3 }), DEFAULT_NOTES_SETTINGS);
    assert.deepStrictEqual(parseNotesSettings({}), DEFAULT_NOTES_SETTINGS);
  });
});
