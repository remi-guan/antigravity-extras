import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { compareVersions, patchIpcHandlersSource, patchPreloadSource, pruneBackups } from '../src/builder.js';

test('compareVersions compares dotted numeric versions', () => {
  assert.equal(compareVersions('2.39.0', '2.42.0'), -1);
  assert.equal(compareVersions('2.42.0', '2.42.0'), 0);
  assert.equal(compareVersions('2.42.1', '2.42.0'), 1);
  assert.equal(compareVersions('2.10', '2.9.9'), 1);
});

test('patchPreloadSource is idempotent, migrates legacy patch, and mounts bridge', () => {
  const legacy = 'const base = 1;\n;// Static avatar port of 016/Antigravity-Better\n(() => {})();';
  const bridge = 'var __aePreloadBridge = { exposeExtrasBridge() {} };';
  const avatar = 'var __aeAvatarRuntime = { mountExtras() {} };';

  const once = patchPreloadSource(legacy, avatar, bridge, '{"avatar":{"size":40}}');
  const twice = patchPreloadSource(once, avatar, bridge, '{"avatar":{"size":44}}');

  assert.ok(once.startsWith('const base = 1;'));
  assert.ok(!twice.includes('Static avatar port'));
  assert.equal(twice.split('__ABM_AVATAR_START__').length - 1, 1);
  assert.ok(twice.includes('__aePreloadBridge.exposeExtrasBridge()'));
  assert.ok(twice.includes('"size":44'));
  assert.ok(!twice.includes('"size":40'));
});

test('patchIpcHandlersSource is idempotent, migrates legacy patch, and registers extras IPC', () => {
  const legacy = `ipcMain.handle('notification:send', async (event, options) => {
        if (!remote) {
            options = await geminiNotice(options);
            if (!options) return;
        }
        const notification = new electron_1.Notification({ title: options.title });
});
// Read only the final model response of the current turn
function geminiLastReply() { return null; }
`;
  const notice = 'var __abmNoticeRuntime = { createNoticeHandler() {} };';
  const ipcExtras = 'var __aeIpcExtras = { registerExtrasIpcHandlers() {} };';

  const once = patchIpcHandlersSource(legacy, notice, '{"maxLength":100}', ipcExtras, '"/tmp/config.json"');
  const twice = patchIpcHandlersSource(once, notice, '{"maxLength":200}', ipcExtras, '"/tmp/config.json"');

  assert.ok(!twice.includes('geminiNotice'));
  assert.ok(!twice.includes('geminiLastReply'));
  assert.equal(twice.split('__abmHandleNotice(options)').length - 1, 1);
  assert.equal(twice.split('__ABM_NOTICE_START__').length - 1, 1);
  assert.ok(twice.includes('__aeIpcExtras.registerExtrasIpcHandlers'));
  assert.ok(twice.includes('"maxLength":200'));
  assert.ok(!twice.includes('"maxLength":100'));
});

test('pruneBackups keeps only the newest timestamped backups', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ae-prune-'));
  try {
    for (const name of ['20261223-070454', '20261223-070547', '20261223-070906', '20261223-071400', 'notes']) {
      fs.mkdirSync(path.join(tmp, name));
    }
    const removed = pruneBackups(tmp, 2);
    assert.equal(removed.length, 2);
    assert.deepEqual(
      fs.readdirSync(tmp).sort(),
      ['20261223-070906', '20261223-071400', 'notes'],
    );
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
