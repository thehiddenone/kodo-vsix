import * as assert from 'assert';

import type { UiSettingsPatch } from '../settings-panel/types';
import { applyUiSettingsPatch, DEFAULT_UI_SETTINGS, parseUiSettings } from '../ui-settings-parse';

suite('parseUiSettings', () => {
  test('sessions open in editor tabs by default', () => {
    assert.strictEqual(DEFAULT_UI_SETTINGS.sessionsInTabs, true);
  });

  test('a file written before sessionsInTabs existed reads it as on', () => {
    const settings = parseUiSettings({ showTimestamps: true, showAllLocalLlmQuants: true });
    assert.strictEqual(settings.sessionsInTabs, true);
    assert.strictEqual(settings.showTimestamps, true);
    assert.strictEqual(settings.showAllLocalLlmQuants, true);
  });

  test('an explicit false turns docked sessions back on', () => {
    assert.strictEqual(parseUiSettings({ sessionsInTabs: false }).sessionsInTabs, false);
    assert.strictEqual(parseUiSettings({ sessionsInTabs: true }).sessionsInTabs, true);
  });

  test('a malformed value reads as the default', () => {
    assert.strictEqual(parseUiSettings({ sessionsInTabs: 'no' }).sessionsInTabs, true);
    assert.strictEqual(parseUiSettings({ sessionsInTabs: 0 }).sessionsInTabs, true);
  });

  test('anything that is not a JSON object yields the defaults', () => {
    assert.deepStrictEqual(parseUiSettings(null), DEFAULT_UI_SETTINGS);
    assert.deepStrictEqual(parseUiSettings([]), DEFAULT_UI_SETTINGS);
    assert.deepStrictEqual(parseUiSettings('{}'), DEFAULT_UI_SETTINGS);
  });

  test('the other keys keep their own defaults and validation', () => {
    const settings = parseUiSettings({
      autoScroll: 'sometimes',
      pinnedLocalModels: ['a', 3, 'b'],
      timezone: '',
    });
    assert.strictEqual(settings.autoScroll, DEFAULT_UI_SETTINGS.autoScroll);
    assert.deepStrictEqual(settings.pinnedLocalModels, ['a', 'b']);
    assert.strictEqual(settings.timezone, DEFAULT_UI_SETTINGS.timezone);
    assert.strictEqual(settings.showAllLocalLlmQuants, false);
  });
});

suite('applyUiSettingsPatch', () => {
  const onDisk = { ...DEFAULT_UI_SETTINGS, sessionsInTabs: false, pinnedLocalModels: ['q4'], lastAttachDir: '/tmp' };

  test('a stale panel toggling another key keeps the file\'s sessionsInTabs', () => {
    // Another window cleared the option; this panel still shows it set and
    // toggles Show Timestamps — only that key may change.
    const merged = applyUiSettingsPatch(onDisk, { showTimestamps: true });
    assert.strictEqual(merged.sessionsInTabs, false);
    assert.strictEqual(merged.showTimestamps, true);
  });

  test('the changed key is written', () => {
    assert.strictEqual(applyUiSettingsPatch(onDisk, { sessionsInTabs: true }).sessionsInTabs, true);
    assert.strictEqual(applyUiSettingsPatch(onDisk, { autoScroll: 'always' }).autoScroll, 'always');
  });

  test('keys the panel does not own are never taken from the patch', () => {
    const patch = { pinnedLocalModels: [], lastAttachDir: '' } as unknown as UiSettingsPatch;
    assert.deepStrictEqual(applyUiSettingsPatch(onDisk, patch), onDisk);
  });

  test('an empty patch changes nothing', () => {
    assert.deepStrictEqual(applyUiSettingsPatch(onDisk, {}), onDisk);
  });
});
