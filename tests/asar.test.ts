import assert from 'node:assert/strict';
import test from 'node:test';
import { AsarArchive, computeIntegrity, createSimpleAsar, sha256 } from '../src/asar.js';

test('AsarArchive patches nested files, shifts offsets, and keeps integrity valid', () => {
  const raw = createSimpleAsar({
    'icon.png': Buffer.from('OLD_ICON'),
    'dist/preload.js': Buffer.from('console.log("hi");'),
    'dist/ipcHandlers.js': Buffer.from('module.exports = {};'),
  });

  const archive = new AsarArchive(raw);
  archive.patchText(['dist', 'preload.js'], text => `${text}\n// injected ${'x'.repeat(256)}`);
  archive.patchFile(['icon.png'], () => Buffer.from('NEW_LARGER_ICON_DATA_123456'));

  const { buffer, headerHash } = archive.pack();
  const reopened = new AsarArchive(buffer, headerHash);

  assert.equal(reopened.readFile(['icon.png']).toString('utf8'), 'NEW_LARGER_ICON_DATA_123456');
  assert.ok(reopened.readFile(['dist', 'preload.js']).toString('utf8').includes('// injected'));
  assert.equal(reopened.readFile(['dist', 'ipcHandlers.js']).toString('utf8'), 'module.exports = {};');
});

test('AsarArchive supports multi-block integrity hashes', () => {
  const big = Buffer.alloc(1024 * 1024 + 37, 0xab);
  const integrity = computeIntegrity(big, 512 * 1024);
  assert.equal(integrity.blocks.length, 3);
  assert.equal(integrity.hash, sha256(big));
});

test('AsarArchive rejects tampered header hash', () => {
  const raw = createSimpleAsar({ 'a.txt': Buffer.from('ok') });
  assert.throws(() => new AsarArchive(raw, '0'.repeat(64)), /checksum mismatch/);
});
