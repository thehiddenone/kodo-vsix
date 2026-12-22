import * as assert from 'assert';

import { reloadWipesSerializerState } from '../reconcile-policy';
import { reducer, initial } from '../webview/reducer';
import { workspaceButtonAction } from '../webview/workingDir';

// Kōdo never adds a scaffolded project to the window by itself: the project
// becomes the session's working directory, shown under the session name, and
// the user opens it with the header's button or the 📂 below Send.
suite('workspace-attach', () => {
  suite('reload prediction', () => {
    test('the transitions that restart the extension host are the ones we arm for', () => {
      // `addFolderToWorkspace` arms window-id continuity and the
      // dead-serializer marker off this same predicate. If this ever stopped
      // being true for index 0/1, those markers would go unarmed and the
      // reloaded window would lose its sessions.
      assert.strictEqual(reloadWipesSerializerState(0), true);
      assert.strictEqual(reloadWipesSerializerState(1), true);
      assert.strictEqual(reloadWipesSerializerState(2), false);
    });
  });

  suite('workspaceButtonAction (the 📂 below Send)', () => {
    test('hidden when the working dir is open and the workspace is connected', () => {
      assert.strictEqual(
        workspaceButtonAction({ workspaceConnected: true, workingDir: '/p/app', workingDirOpen: true }),
        null,
      );
    });

    test('opens the working dir when it is not one of the window folders', () => {
      assert.strictEqual(
        workspaceButtonAction({ workspaceConnected: true, workingDir: '/p/app', workingDirOpen: false }),
        'open_working_dir',
      );
    });

    test('opening the working dir wins over reconnecting', () => {
      assert.strictEqual(
        workspaceButtonAction({ workspaceConnected: false, workingDir: '/p/app', workingDirOpen: false }),
        'open_working_dir',
      );
    });

    test('reconnects a disconnected session whose working dir is open', () => {
      assert.strictEqual(
        workspaceButtonAction({ workspaceConnected: false, workingDir: '/p/app', workingDirOpen: true }),
        'reconnect',
      );
    });

    test('no working dir: only a disconnected session shows the button', () => {
      assert.strictEqual(
        workspaceButtonAction({ workspaceConnected: true, workingDir: '', workingDirOpen: false }),
        null,
      );
      assert.strictEqual(
        workspaceButtonAction({ workspaceConnected: false, workingDir: '', workingDirOpen: true }),
        'reconnect',
      );
    });
  });

  suite('working_dir reducer', () => {
    test('starts with no working dir, nothing to open', () => {
      assert.strictEqual(initial.workingDir, '');
      assert.strictEqual(initial.workingDirOpen, true);
    });

    test('adopts the path and whether the window has it open', () => {
      const next = reducer(initial, { type: 'working_dir', path: '/p/app', open: false });
      assert.strictEqual(next.workingDir, '/p/app');
      assert.strictEqual(next.workingDirOpen, false);
    });
  });
});
