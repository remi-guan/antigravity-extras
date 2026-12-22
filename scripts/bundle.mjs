import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

fs.rmSync('dist', { recursive: true, force: true });
fs.mkdirSync(path.join('dist', 'runtime'), { recursive: true });
fs.mkdirSync(path.join('dist', 'tests'), { recursive: true });

await Promise.all([
  build({
    entryPoints: ['src/cli.ts'],
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node22',
    outfile: 'dist/cli.js',
    banner: { js: '#!/usr/bin/env node' },
  }),
  build({
    entryPoints: ['src/runtime/avatar.ts'],
    bundle: true,
    platform: 'browser',
    format: 'iife',
    globalName: '__aeAvatarRuntime',
    target: 'es2022',
    outfile: 'dist/runtime/avatar.js',
  }),
  build({
    entryPoints: ['src/runtime/preload-bridge.ts'],
    bundle: true,
    platform: 'node',
    format: 'iife',
    globalName: '__aePreloadBridge',
    external: ['electron'],
    target: 'node22',
    outfile: 'dist/runtime/preload-bridge.js',
  }),
  build({
    entryPoints: ['src/runtime/notice.ts'],
    bundle: true,
    platform: 'node',
    format: 'iife',
    globalName: '__abmNoticeRuntime',
    target: 'node22',
    outfile: 'dist/runtime/notice.js',
  }),
  build({
    entryPoints: ['src/runtime/ipc-extras.ts'],
    bundle: true,
    platform: 'node',
    format: 'iife',
    globalName: '__aeIpcExtras',
    target: 'node22',
    outfile: 'dist/runtime/ipc-extras.js',
  }),
  build({
    entryPoints: ['tests/config.test.ts', 'tests/asar.test.ts', 'tests/notice.test.ts', 'tests/builder.test.ts'],
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node22',
    outdir: 'dist/tests',
  }),
]);
