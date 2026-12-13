import * as assert from 'assert';

import { dockEnabled, routePlacement, supportsSecondarySideBar } from '../secondary-side-bar';

suite('supportsSecondarySideBar', () => {
  test('1.106 and later host the docked view', () => {
    assert.strictEqual(supportsSecondarySideBar('1.106.0'), true);
    assert.strictEqual(supportsSecondarySideBar('1.138.2'), true);
    assert.strictEqual(supportsSecondarySideBar('2.0.0'), true);
  });

  test('anything older does not', () => {
    assert.strictEqual(supportsSecondarySideBar('1.105.9'), false);
    assert.strictEqual(supportsSecondarySideBar('1.90.0'), false);
  });

  test('a pre-release suffix still parses', () => {
    assert.strictEqual(supportsSecondarySideBar('1.106.0-insider'), true);
  });

  test('an unparsable version counts as unsupported', () => {
    assert.strictEqual(supportsSecondarySideBar(''), false);
    assert.strictEqual(supportsSecondarySideBar('next'), false);
  });
});

suite('dockEnabled', () => {
  test('the dock is used only once the user clears "sessions in tabs"', () => {
    assert.strictEqual(dockEnabled('1.106.0', false), true);
    assert.strictEqual(dockEnabled('1.106.0', true), false);
  });

  test('a VS Code without a Secondary Side Bar never uses it, whatever the option', () => {
    assert.strictEqual(dockEnabled('1.105.9', false), false);
    assert.strictEqual(dockEnabled('1.105.9', true), false);
  });
});

suite('routePlacement', () => {
  test('a dock placement stays in the dock while the dock is enabled', () => {
    assert.strictEqual(routePlacement('dock', true), 'dock');
  });

  test('a dock placement opens a tab while the dock is off', () => {
    assert.strictEqual(routePlacement('dock', false), 'tab');
  });

  test('a tab placement always opens a tab', () => {
    assert.strictEqual(routePlacement('tab', true), 'tab');
    assert.strictEqual(routePlacement('tab', false), 'tab');
  });
});
