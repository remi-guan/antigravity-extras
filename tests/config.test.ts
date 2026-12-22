import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { DEFAULT_CONFIG, expandPath, resolveConfig, toNoticeRuntimeConfig } from '../src/config.js';

test('expandPath expands ~ and relative paths against baseDir', () => {
  assert.equal(expandPath('~/foo/bar.png'), path.join(os.homedir(), 'foo/bar.png'));
  assert.equal(expandPath('./avatar.png', '/tmp/cfg'), '/tmp/cfg/avatar.png');
  assert.equal(expandPath('/abs/path.png', '/tmp/cfg'), '/abs/path.png');
  assert.equal(expandPath('   '), '');
});

test('resolveConfig inherits avatar source for icon when icon.source is omitted', () => {
  const cfg = resolveConfig({ avatar: { source: './me.png' } }, '/tmp/work');
  assert.equal(cfg.avatar.source, '/tmp/work/me.png');
  assert.equal(cfg.icon.source, '/tmp/work/me.png');
  assert.equal(cfg.avatar.size, DEFAULT_CONFIG.avatar.size);
  assert.equal(cfg.notice.sidecar.enabled, false);
});

test('resolveConfig rejects invalid regex patterns and unsafe iconFileName', () => {
  assert.throws(
    () => resolveConfig({ notice: { sidecar: { suppressPatterns: ['[unclosed'] } } }),
    /Invalid regular expression/,
  );
  assert.throws(
    () => resolveConfig({ app: { iconFileName: '../evil.icns' } }),
    /iconFileName/,
  );
  assert.throws(
    () => resolveConfig({ avatar: { size: 4 } }),
    /avatar\.size/,
  );
});

test('toNoticeRuntimeConfig omits sidecar when disabled or missing stateFile', () => {
  const disabled = resolveConfig({ notice: { sidecar: { enabled: false, stateFile: '/tmp/state.json' } } });
  assert.equal(toNoticeRuntimeConfig(disabled.notice).sidecar, undefined);

  const enabled = resolveConfig({
    notice: {
      sidecar: {
        enabled: true,
        stateFile: '/tmp/state.json',
        title: 'Custom',
        bodyPrefixPattern: '^Agent finished: Custom',
        maxLength: 60,
        suppressPatterns: ['\\.tmp$'],
      },
    },
  });
  assert.deepEqual(toNoticeRuntimeConfig(enabled.notice).sidecar, {
    stateFile: '/tmp/state.json',
    title: 'Custom',
    bodyPrefixPattern: '^Agent finished: Custom',
    maxLength: 60,
    suppressPatterns: ['\\.tmp$'],
  });
});
