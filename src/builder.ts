import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AsarArchive } from './asar.js';
import { type BetterConfig, imageFileToDataUrl, toNoticeRuntimeConfig } from './config.js';
import { archiveStockAssetCatalog, buildIcnsFromPng, renderMaskedAppIcon } from './icon.js';

export interface BuildOptions {
  dryRun?: boolean;
  install?: boolean;
  allowDowngrade?: boolean;
  stageDir?: string;
}

export interface BuildResult {
  version: string;
  stagedApp: string;
  installedApp?: string;
  backupApp?: string;
  patchedFiles: string[];
}

const AVATAR_START = '/* __ABM_AVATAR_START__ */';
const AVATAR_END = '/* __ABM_AVATAR_END__ */';
const NOTICE_START = '/* __ABM_NOTICE_START__ */';
const NOTICE_END = '/* __ABM_NOTICE_END__ */';

function repoRoot(): string {
  // dist/cli.js sits one level below the package root.
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
}

function readRuntimeBundle(name: 'avatar' | 'notice'): string {
  const file = path.join(path.dirname(fileURLToPath(import.meta.url)), 'runtime', `${name}.js`);
  if (!fs.existsSync(file)) {
    throw new Error(`Missing runtime bundle ${file}. Run "npm run build" first.`);
  }
  return fs.readFileSync(file, 'utf8');
}

function readPlistJson(plistPath: string): Record<string, unknown> {
  const xml = execFileSync('plutil', ['-convert', 'json', '-o', '-', plistPath], { encoding: 'utf8' });
  return JSON.parse(xml) as Record<string, unknown>;
}

function writePlistFromJson(plistPath: string, data: Record<string, unknown>): void {
  const tempJson = path.join(os.tmpdir(), `abm-info-${process.pid}-${Date.now()}.json`);
  fs.writeFileSync(tempJson, JSON.stringify(data), 'utf8');
  try {
    execFileSync('plutil', ['-convert', 'xml1', '-o', plistPath, tempJson], { stdio: 'inherit' });
  } finally {
    fs.rmSync(tempJson, { force: true });
  }
}

export function compareVersions(a: string, b: string): number {
  const parse = (v: string) => v.split('.').map(part => Number.parseInt(part, 10) || 0);
  const pa = parse(a);
  const pb = parse(b);
  const maxLen = Math.max(pa.length, pb.length);
  for (let i = 0; i < maxLen; i++) {
    const da = pa[i] ?? 0;
    const db = pb[i] ?? 0;
    if (da !== db) return da < db ? -1 : 1;
  }
  return 0;
}

function stripMarkedBlock(text: string, startMarker: string, endMarker: string): string {
  const start = text.indexOf(startMarker);
  if (start === -1) return text;
  const end = text.indexOf(endMarker, start);
  if (end === -1) {
    throw new Error(`Found ${startMarker} without matching ${endMarker}`);
  }
  return text.slice(0, start).trimEnd() + text.slice(end + endMarker.length);
}

export function stripExistingAvatarPatch(text: string): string {
  let clean = stripMarkedBlock(text, AVATAR_START, AVATAR_END);
  const legacyMarker = '\n;// Static avatar port of 016/Antigravity-Better';
  const legacyIdx = clean.indexOf(legacyMarker);
  if (legacyIdx !== -1) {
    clean = clean.slice(0, legacyIdx);
  }
  return clean;
}

export function stripExistingNoticePatch(text: string): string {
  let clean = stripMarkedBlock(text, NOTICE_START, NOTICE_END);

  // Restore both new-style (__abmHandleNotice) and legacy (geminiNotice) handler hooks.
  const asyncAnchor = "ipcMain.handle('notification:send', async (event, options) => {";
  const syncAnchor = "ipcMain.handle('notification:send', (event, options) => {";
  if (clean.includes(asyncAnchor)) {
    clean = clean.replace(asyncAnchor, syncAnchor);
  }

  for (const fnName of ['__abmHandleNotice', 'geminiNotice']) {
    const hookBlock = `        if (!remote) {\n            options = await ${fnName}(options);\n            if (!options) return;\n        }\n`;
    if (clean.includes(hookBlock)) {
      clean = clean.replace(hookBlock, '');
    }
  }

  const legacyNoticeStart = clean.indexOf('\n// Read only the final model response of the current turn');
  if (legacyNoticeStart !== -1) {
    clean = clean.slice(0, legacyNoticeStart);
  } else {
    const legacyFnStart = clean.indexOf('\nfunction geminiLastReply(');
    if (legacyFnStart !== -1) {
      clean = clean.slice(0, legacyFnStart);
    }
  }
  return clean;
}

export function patchIpcHandlersSource(originalText: string, noticeRuntimeBundle: string, configJson: string): string {
  const baseText = stripExistingNoticePatch(originalText);
  const handlerAnchor = "ipcMain.handle('notification:send', (event, options) => {";
  const notifyAnchor = '        const notification = new electron_1.Notification({';

  const handlerCount = baseText.split(handlerAnchor).length - 1;
  const notifyCount = baseText.split(notifyAnchor).length - 1;
  if (handlerCount !== 1 || notifyCount !== 1) {
    throw new Error(
      `Unexpected ipcHandlers.js layout (handlerAnchor=${handlerCount}, notifyAnchor=${notifyCount}). Refusing to patch.`,
    );
  }

  let updated = baseText.replace(
    handlerAnchor,
    handlerAnchor.replace('(event, options)', 'async (event, options)'),
  );
  updated = updated.replace(
    notifyAnchor,
    `        if (!remote) {\n            options = await __abmHandleNotice(options);\n            if (!options) return;\n        }\n${notifyAnchor}`,
  );
  return `${updated}\n${NOTICE_START}\n;const __abmHandleNotice = (() => {\n${noticeRuntimeBundle}\nreturn __abmNoticeRuntime.createNoticeHandler(${configJson});\n})();\n${NOTICE_END}\n`;
}

export function patchPreloadSource(originalText: string, avatarRuntimeBundle: string, configJson: string): string {
  const baseText = stripExistingAvatarPatch(originalText);
  return `${baseText}\n${AVATAR_START}\n;(() => {\n${avatarRuntimeBundle}\n__abmAvatarRuntime.mountAvatar(${configJson});\n})();\n${AVATAR_END}\n`;
}

function formatTimestamp(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
}

export function buildApp(config: BetterConfig, options: BuildOptions = {}): BuildResult {
  const sourceApp = config.app.source;
  const sourceContents = path.join(sourceApp, 'Contents');
  const sourceAsarPath = path.join(sourceContents, 'Resources', 'app.asar');
  const sourcePlistPath = path.join(sourceContents, 'Info.plist');

  if (!fs.existsSync(sourceAsarPath) || !fs.existsSync(sourcePlistPath)) {
    throw new Error(`Source Antigravity app not found or incomplete at: ${sourceApp}`);
  }
  if (config.avatar.enabled && (!config.avatar.source || !fs.existsSync(config.avatar.source))) {
    throw new Error(`Avatar image not found: ${config.avatar.source || '(empty avatar.source)'}`);
  }
  if (config.icon.enabled && (!config.icon.source || !fs.existsSync(config.icon.source))) {
    throw new Error(`Icon source image not found: ${config.icon.source || '(empty icon.source)'}`);
  }

  const info = readPlistJson(sourcePlistPath);
  const version = String(info.CFBundleShortVersionString ?? 'unknown');

  if (options.install && !options.allowDowngrade && fs.existsSync(config.app.destination)) {
    const destPlist = path.join(config.app.destination, 'Contents', 'Info.plist');
    if (fs.existsSync(destPlist)) {
      const destVersion = String(readPlistJson(destPlist).CFBundleShortVersionString ?? '0.0.0');
      if (compareVersions(version, destVersion) < 0) {
        throw new Error(
          `Refusing to downgrade destination from ${destVersion} to ${version}. Update ${sourceApp}, pass --source <newer.app>, or pass --allow-downgrade.`,
        );
      }
    }
  }

  const integrityMap = info.ElectronAsarIntegrity as Record<string, { hash: string }> | undefined;
  const asarIntegrity = integrityMap?.['Resources/app.asar'];
  if (!asarIntegrity?.hash) {
    throw new Error('Missing ElectronAsarIntegrity["Resources/app.asar"] in source Info.plist');
  }

  const archive = new AsarArchive(fs.readFileSync(sourceAsarPath), asarIntegrity.hash);
  const patchedFiles: string[] = [];

  if (config.avatar.enabled) {
    const avatarBundle = readRuntimeBundle('avatar');
    const avatarConfigJson = JSON.stringify({
      dataUrl: imageFileToDataUrl(config.avatar.source),
      size: config.avatar.size,
      gap: config.avatar.gap,
      borderRadius: config.avatar.borderRadius,
      background: config.avatar.background,
      borderColor: config.avatar.borderColor,
    });
    archive.patchText(['dist', 'preload.js'], text => patchPreloadSource(text, avatarBundle, avatarConfigJson));
    patchedFiles.push('dist/preload.js');
  }

  if (config.notice.enabled) {
    const noticeBundle = readRuntimeBundle('notice');
    const noticeConfigJson = JSON.stringify(toNoticeRuntimeConfig(config.notice));
    archive.patchText(['dist', 'ipcHandlers.js'], text => patchIpcHandlersSource(text, noticeBundle, noticeConfigJson));
    patchedFiles.push('dist/ipcHandlers.js');
  }

  const tempWork = options.stageDir
    ? path.resolve(options.stageDir)
    : fs.mkdtempSync(path.join(os.tmpdir(), 'abm-build-'));
  fs.mkdirSync(tempWork, { recursive: true });

  let iconPngPath: string | null = null;
  if (config.icon.enabled) {
    iconPngPath = path.join(tempWork, 'app-icon.png');
    const swiftScript = path.join(repoRoot(), 'swift', 'app-icon.swift');
    renderMaskedAppIcon({
      swiftScript,
      maskIcns: path.join(sourceContents, 'Resources', 'icon.icns'),
      portraitPath: config.icon.source,
      outputPng: iconPngPath,
      inset: config.icon.inset,
    });
    const renderedIcon = fs.readFileSync(iconPngPath);
    archive.patchFile(['icon.png'], () => renderedIcon);
    patchedFiles.push('icon.png');
  }

  const { buffer: rebuiltAsar, headerHash } = archive.pack();
  asarIntegrity.hash = headerHash;
  info.CFBundleDisplayName = config.app.displayName;
  info.CFBundleIdentifier = config.app.bundleIdentifier;
  delete info.CFBundleURLTypes;
  delete info.CFBundleDocumentTypes;
  if (config.icon.enabled) {
    delete info.CFBundleIconName;
    info.CFBundleIconFile = config.app.iconFileName;
  }

  if (options.dryRun) {
    return { version, stagedApp: '(dry-run)', patchedFiles };
  }

  const stagedApp = path.join(tempWork, `${config.app.displayName}.app`);
  const stagedContents = path.join(stagedApp, 'Contents');
  const stagedResources = path.join(stagedContents, 'Resources');
  fs.rmSync(stagedApp, { recursive: true, force: true });
  execFileSync('ditto', [sourceApp, stagedApp], { stdio: 'inherit' });

  if (config.icon.enabled && iconPngPath) {
    const icnsPath = path.join(stagedResources, config.app.iconFileName);
    buildIcnsFromPng(iconPngPath, icnsPath);
    fs.copyFileSync(icnsPath, path.join(stagedResources, 'icon.icns'));
    archiveStockAssetCatalog(stagedResources);
  }

  fs.writeFileSync(path.join(stagedResources, 'app.asar'), rebuiltAsar);
  writePlistFromJson(path.join(stagedContents, 'Info.plist'), info);

  let entitlements = execFileSync('codesign', ['-d', '--entitlements', '-', '--xml', sourceApp]);
  if (entitlements.length === 0) {
    const stockApp = '/Applications/Antigravity.app';
    if (sourceApp !== stockApp && fs.existsSync(stockApp)) {
      entitlements = execFileSync('codesign', ['-d', '--entitlements', '-', '--xml', stockApp]);
    }
  }
  const codesignArgs = ['--force', '--sign', '-'];
  if (entitlements.length > 0) {
    const entPath = path.join(tempWork, 'entitlements.plist');
    fs.writeFileSync(entPath, entitlements);
    codesignArgs.push('--entitlements', entPath);
  }
  codesignArgs.push(stagedApp);

  execFileSync('codesign', codesignArgs, { stdio: 'inherit' });
  execFileSync('codesign', ['--verify', '--strict', '--deep', stagedApp], { stdio: 'inherit' });

  if (!options.install) {
    return { version, stagedApp, patchedFiles };
  }

  const destination = config.app.destination;
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  let backupApp: string | undefined;

  if (fs.existsSync(destination)) {
    fs.mkdirSync(config.app.backupDir, { recursive: true });
    backupApp = path.join(config.app.backupDir, `${path.basename(destination, '.app')}-${formatTimestamp()}.app`);
    fs.renameSync(destination, backupApp);
  }

  try {
    execFileSync('ditto', [stagedApp, destination], { stdio: 'inherit' });
    execFileSync('codesign', ['--verify', '--strict', '--deep', destination], { stdio: 'inherit' });
  } catch (error) {
    if (backupApp && fs.existsSync(backupApp) && !fs.existsSync(destination)) {
      fs.renameSync(backupApp, destination);
    }
    throw error;
  }

  return { version, stagedApp, installedApp: destination, backupApp, patchedFiles };
}
