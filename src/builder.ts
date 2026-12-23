import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AsarArchive } from './asar.js';
import { type ExtrasConfig, toExtrasRuntimeState, toNoticeRuntimeConfig } from './config.js';
import { archiveStockAssetCatalog, buildIcnsFromPng, renderMaskedAppIcon } from './icon.js';

export interface BuildOptions {
  dryRun?: boolean;
  install?: boolean;
  allowDowngrade?: boolean;
  stageDir?: string;
  configPath?: string;
}

export interface BuildResult {
  version: string;
  stagedApp: string;
  installedApp?: string;
  backupApp?: string;
  patchedFiles: string[];
}

export interface DoctorReport {
  appPath: string;
  version: string;
  headerChecksumValid: boolean;
  ipcAnchorsOk: boolean;
  hasPreloadFile: boolean;
  assetsCarStatus: 'missing' | 'icons-only' | 'unexpected-assets' | 'skipped';
  entitlementsPresent: boolean | 'skipped';
  patchedMarkers: {
    avatar: boolean;
    notice: boolean;
    bridge: boolean;
  };
}

const AVATAR_START = '/* __ABM_AVATAR_START__ */';
const AVATAR_END = '/* __ABM_AVATAR_END__ */';
const NOTICE_START = '/* __ABM_NOTICE_START__ */';
const NOTICE_END = '/* __ABM_NOTICE_END__ */';

function repoRoot(): string {
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
}

function readRuntimeBundle(name: 'avatar' | 'notice' | 'preload-bridge' | 'ipc-extras'): string {
  const file = path.join(path.dirname(fileURLToPath(import.meta.url)), 'runtime', `${name}.js`);
  if (!fs.existsSync(file)) {
    throw new Error(`Missing runtime bundle ${file}. Run "npm run build" first.`);
  }
  return fs.readFileSync(file, 'utf8');
}

function readPlistJson(plistPath: string): Record<string, unknown> {
  if (process.platform === 'darwin') {
    const xml = execFileSync('plutil', ['-convert', 'json', '-o', '-', plistPath], { encoding: 'utf8' });
    return JSON.parse(xml) as Record<string, unknown>;
  }
  // Minimal XML plist reader for CI checks on non-macOS runners.
  const xml = fs.readFileSync(plistPath, 'utf8');
  const versionMatch = /<key>CFBundleShortVersionString<\/key>\s*<string>([^<]+)<\/string>/.exec(xml);
  const asarHashMatch =
    /<key>Resources\/app\.asar<\/key>\s*<dict>[\s\S]*?<key>hash<\/key>\s*<string>([0-9a-fA-F]{64})<\/string>/.exec(xml);
  return {
    CFBundleShortVersionString: versionMatch?.[1] ?? 'unknown',
    ElectronAsarIntegrity: asarHashMatch?.[1]
      ? { 'Resources/app.asar': { algorithm: 'SHA256', hash: asarHashMatch[1] } }
      : undefined,
  };
}

function writePlistFromJson(plistPath: string, data: Record<string, unknown>): void {
  const tempJson = path.join(os.tmpdir(), `ae-info-${process.pid}-${Date.now()}.json`);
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
  if (legacyIdx !== -1) clean = clean.slice(0, legacyIdx);
  return clean;
}

export function stripExistingNoticePatch(text: string): string {
  let clean = stripMarkedBlock(text, NOTICE_START, NOTICE_END);

  const asyncAnchor = "ipcMain.handle('notification:send', async (event, options) => {";
  const syncAnchor = "ipcMain.handle('notification:send', (event, options) => {";
  if (clean.includes(asyncAnchor)) {
    clean = clean.replace(asyncAnchor, syncAnchor);
  }

  for (const fnName of ['__abmHandleNotice', 'geminiNotice']) {
    const hookBlock = `        if (!remote) {\n            options = await ${fnName}(options);\n            if (!options) return;\n        }\n`;
    if (clean.includes(hookBlock)) clean = clean.replace(hookBlock, '');
  }

  const legacyNoticeStart = clean.indexOf('\n// Read only the final model response of the current turn');
  if (legacyNoticeStart !== -1) {
    clean = clean.slice(0, legacyNoticeStart);
  } else {
    const legacyFnStart = clean.indexOf('\nfunction geminiLastReply(');
    if (legacyFnStart !== -1) clean = clean.slice(0, legacyFnStart);
  }
  return clean;
}

export function patchIpcHandlersSource(
  originalText: string,
  noticeRuntimeBundle: string,
  noticeConfigJson: string,
  extrasIpcBundle: string,
  configPathJson: string,
): string {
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

  return `${updated}\n${NOTICE_START}
;const __abmHandleNotice = (() => {
${noticeRuntimeBundle}
return __abmNoticeRuntime.createNoticeHandler(${noticeConfigJson});
})();
;(() => {
${extrasIpcBundle}
__aeIpcExtras.registerExtrasIpcHandlers(electron_1.ipcMain, electron_1.dialog, ${configPathJson});
})();
${NOTICE_END}\n`;
}

export function patchPreloadSource(
  originalText: string,
  avatarRuntimeBundle: string,
  preloadBridgeBundle: string,
  initialStateJson: string,
): string {
  const baseText = stripExistingAvatarPatch(originalText);
  return `${baseText}\n${AVATAR_START}
;(() => {
${preloadBridgeBundle}
const __aeBridge = __aePreloadBridge.exposeExtrasBridge();
${avatarRuntimeBundle}
__aeAvatarRuntime.mountExtras(${initialStateJson}, __aeBridge);
})();
${AVATAR_END}\n`;
}

function formatTimestamp(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
}

export function pruneBackups(backupDir: string, keep = 2): string[] {
  if (!fs.existsSync(backupDir) || keep < 0) return [];
  const entries = fs
    .readdirSync(backupDir, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && /^\d{8}-\d{6}$/.test(entry.name))
    .map(entry => entry.name)
    .sort()
    .reverse();

  const removed: string[] = [];
  for (const name of entries.slice(keep)) {
    const target = path.join(backupDir, name);
    fs.rmSync(target, { recursive: true, force: true });
    removed.push(target);
  }
  return removed;
}

export function doctorApp(appPath: string): DoctorReport {
  const contents = path.join(appPath, 'Contents');
  const asarPath = path.join(contents, 'Resources', 'app.asar');
  const plistPath = path.join(contents, 'Info.plist');
  if (!fs.existsSync(asarPath) || !fs.existsSync(plistPath)) {
    throw new Error(`Antigravity app bundle not found or incomplete: ${appPath}`);
  }

  const info = readPlistJson(plistPath);
  const version = String(info.CFBundleShortVersionString ?? 'unknown');
  const integrityMap = info.ElectronAsarIntegrity as Record<string, { hash: string }> | undefined;
  const expectedHash = integrityMap?.['Resources/app.asar']?.hash;

  let headerChecksumValid = false;
  let archive: AsarArchive;
  try {
    archive = new AsarArchive(fs.readFileSync(asarPath), expectedHash);
    headerChecksumValid = true;
  } catch {
    archive = new AsarArchive(fs.readFileSync(asarPath));
  }

  let hasPreloadFile = false;
  let preloadText = '';
  try {
    preloadText = archive.readFile(['dist', 'preload.js']).toString('utf8');
    hasPreloadFile = true;
  } catch {
    hasPreloadFile = false;
  }

  let ipcAnchorsOk = false;
  let ipcText = '';
  try {
    ipcText = archive.readFile(['dist', 'ipcHandlers.js']).toString('utf8');
    const cleanIpc = stripExistingNoticePatch(ipcText);
    const hCount = cleanIpc.split("ipcMain.handle('notification:send', (event, options) => {").length - 1;
    const nCount = cleanIpc.split('        const notification = new electron_1.Notification({').length - 1;
    ipcAnchorsOk = hCount === 1 && nCount === 1;
  } catch {
    ipcAnchorsOk = false;
  }

  let assetsCarStatus: DoctorReport['assetsCarStatus'] = 'missing';
  const catalogPath = path.join(contents, 'Resources', 'Assets.car');
  if (fs.existsSync(catalogPath)) {
    if (process.platform !== 'darwin') {
      assetsCarStatus = 'skipped';
    } else {
      const raw = execFileSync('assetutil', ['--info', catalogPath], { encoding: 'utf8' });
      const entries = JSON.parse(raw) as Array<{ AssetType?: string; Name?: string }>;
      const unexpected = entries.filter(
        item =>
          item.AssetType &&
          !String(item.Name ?? '').startsWith('AppIcon') &&
          !String(item.Name ?? '').startsWith('ZZZZPackedAsset'),
      );
      assetsCarStatus = unexpected.length > 0 ? 'unexpected-assets' : 'icons-only';
    }
  }

  let entitlementsPresent: DoctorReport['entitlementsPresent'] = false;
  if (process.platform !== 'darwin') {
    entitlementsPresent = 'skipped';
  } else {
    try {
      const ent = execFileSync('codesign', ['-d', '--entitlements', '-', '--xml', appPath]);
      entitlementsPresent = ent.length > 0;
    } catch {
      entitlementsPresent = false;
    }
  }

  return {
    appPath,
    version,
    headerChecksumValid,
    ipcAnchorsOk,
    hasPreloadFile,
    assetsCarStatus,
    entitlementsPresent,
    patchedMarkers: {
      avatar: preloadText.includes(AVATAR_START) || preloadText.includes('ab-gemini-avatar'),
      notice: ipcText.includes(NOTICE_START) || ipcText.includes('geminiNotice'),
      bridge: preloadText.includes('__aePreloadBridge'),
    },
  };
}

export function buildApp(config: ExtrasConfig, options: BuildOptions = {}): BuildResult {
  const sourceApp = config.app.source;
  const sourceContents = path.join(sourceApp, 'Contents');
  const sourceAsarPath = path.join(sourceContents, 'Resources', 'app.asar');
  const sourcePlistPath = path.join(sourceContents, 'Info.plist');

  if (!fs.existsSync(sourceAsarPath) || !fs.existsSync(sourcePlistPath)) {
    throw new Error(`Source Antigravity app not found or incomplete at: ${sourceApp}`);
  }
  const shouldPatchIcon = Boolean(config.icon.enabled && config.icon.source && fs.existsSync(config.icon.source));
  if (config.icon.enabled && !shouldPatchIcon) {
    console.warn(
      `Skipping custom icon: image not found at ${config.icon.source || '(empty icon.source)'}. Choose an image in Settings > Appearance and re-run install.sh.`,
    );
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
  const resolvedConfigPath =
    options.configPath ?? path.join(os.homedir(), '.gemini', 'antigravity-extras', 'config.json');

  const avatarBundle = readRuntimeBundle('avatar');
  const preloadBridgeBundle = readRuntimeBundle('preload-bridge');
  const initialStateJson = JSON.stringify(toExtrasRuntimeState(config, resolvedConfigPath));
  archive.patchText(['dist', 'preload.js'], text =>
    patchPreloadSource(text, avatarBundle, preloadBridgeBundle, initialStateJson),
  );
  patchedFiles.push('dist/preload.js');

  const noticeBundle = readRuntimeBundle('notice');
  const extrasIpcBundle = readRuntimeBundle('ipc-extras');
  const noticeConfigJson = JSON.stringify(toNoticeRuntimeConfig(config.notice, resolvedConfigPath));
  archive.patchText(['dist', 'ipcHandlers.js'], text =>
    patchIpcHandlersSource(text, noticeBundle, noticeConfigJson, extrasIpcBundle, JSON.stringify(resolvedConfigPath)),
  );
  patchedFiles.push('dist/ipcHandlers.js');

  const tempWork = options.stageDir
    ? path.resolve(options.stageDir)
    : fs.mkdtempSync(path.join(os.tmpdir(), 'ae-build-'));
  fs.mkdirSync(tempWork, { recursive: true });

  let iconPngPath: string | null = null;
  if (shouldPatchIcon) {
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
  if (shouldPatchIcon) {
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

  if (shouldPatchIcon && iconPngPath) {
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
    const backupFolder = path.join(config.app.backupDir, formatTimestamp());
    fs.mkdirSync(backupFolder, { recursive: true });
    backupApp = path.join(backupFolder, path.basename(destination));
    fs.renameSync(destination, backupApp);
  }

  try {
    execFileSync('ditto', [stagedApp, destination], { stdio: 'inherit' });
    execFileSync('codesign', ['--verify', '--strict', '--deep', destination], { stdio: 'inherit' });
    pruneBackups(config.app.backupDir, 2);
  } catch (error) {
    if (backupApp && fs.existsSync(backupApp) && !fs.existsSync(destination)) {
      fs.renameSync(backupApp, destination);
    }
    throw error;
  }

  return { version, stagedApp, installedApp: destination, backupApp, patchedFiles };
}
