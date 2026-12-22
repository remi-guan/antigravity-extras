import assert from 'node:assert/strict';
import test from 'node:test';
import { compareVersions, patchIpcHandlersSource, patchPreloadSource } from '../src/builder.js';

test('compareVersions compares dotted numeric versions', () => {
  assert.equal(compareVersions('2.39.0', '2.42.0'), -1);
  assert.equal(compareVersions('2.42.0', '2.42.0'), 0);
  assert.equal(compareVersions('2.42.1', '2.42.0'), 1);
  assert.equal(compareVersions('2.10', '2.9.9'), 1);
});

test('patchPreloadSource is idempotent and migrates legacy avatar patch', () => {
  const legacy = 'const base = 1;\n;// Static avatar port of 016/Antigravity-Better\n(() => {})();';
  const once = patchPreloadSource(legacy, 'var __abmAvatarRuntime = { mountAvatar() {} };', '{"size":40}');
  const twice = patchPreloadSource(once, 'var __abmAvatarRuntime = { mountAvatar() {} };', '{"size":44}');

  assert.ok(once.startsWith('const base = 1;'));
  assert.ok(!twice.includes('Static avatar port'));
  assert.equal(twice.split('__ABM_AVATAR_START__').length - 1, 1);
  assert.ok(twice.includes('"size":44'));
  assert.ok(!twice.includes('"size":40'));
});

test('patchIpcHandlersSource is idempotent and migrates legacy notice patch', () => {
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
  const once = patchIpcHandlersSource(legacy, 'var __abmNoticeRuntime = { createNoticeHandler() {} };', '{"maxLength":100}');
  const twice = patchIpcHandlersSource(once, 'var __abmNoticeRuntime = { createNoticeHandler() {} };', '{"maxLength":200}');

  assert.ok(!twice.includes('geminiNotice'));
  assert.ok(!twice.includes('geminiLastReply'));
  assert.equal(twice.split('__abmHandleNotice(options)').length - 1, 1);
  assert.equal(twice.split('__ABM_NOTICE_START__').length - 1, 1);
  assert.ok(twice.includes('"maxLength":200'));
  assert.ok(!twice.includes('"maxLength":100'));
});
