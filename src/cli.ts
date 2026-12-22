import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildApp, doctorApp } from './builder.js';
import { DEFAULT_CONFIG_PATH, expandPath, loadConfig } from './config.js';

const MANIFEST_URL =
  'https://antigravity-hub-auto-updater-974169037036.us-central1.run.app/manifest/latest-arm64-mac.yml';

function printHelp(): void {
  console.log(`antigravity-extras

Usage:
  antigravity-extras init [--config <path>]         Create a starter config.json
  antigravity-extras check [--config <path>]        Validate config.json without building
  antigravity-extras doctor [--app <path>] [--json] Inspect app bundle compatibility
  antigravity-extras check-update [--json]          Check latest official Antigravity version
  antigravity-extras build [options]                Build customized Antigravity Extras app
    --config <path>                                 Path to config.json (default: ~/.gemini/antigravity-extras/config.json)
    --source <path>                                 Override source .app bundle
    --dest <path>                                   Override destination .app bundle
    --display-name <name>                           Override app display name
    --dry-run                                       Validate and patch ASAR in memory only
    --install                                       Verify staged bundle, back up existing destination, and install
    --allow-downgrade                               Allow installing an older app version over a newer destination
    --no-icon                                       Skip re-rendering icon (keeps source app icon)
    --stage-dir <path>                              Directory for staged build output
`);
}

function getFlagValue(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx === -1) return undefined;
  const value = args[idx + 1];
  if (!value || value.startsWith('--')) {
    throw new Error(`Flag ${flag} requires a value`);
  }
  return value;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const command = args[0];
  if (!command || command === '-h' || command === '--help') {
    printHelp();
    return;
  }

  const configPath = expandPath(getFlagValue(args, '--config') ?? DEFAULT_CONFIG_PATH);

  if (command === 'init') {
    if (fs.existsSync(configPath)) {
      throw new Error(`Config already exists: ${configPath}`);
    }
    const examplePath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'config.example.json');
    fs.mkdirSync(path.dirname(configPath), { recursive: true });
    fs.copyFileSync(examplePath, configPath);
    console.log(`Created config template at ${configPath}`);
    return;
  }

  if (command === 'check') {
    const { config, path: resolvedPath } = loadConfig(configPath);
    console.log(`Config OK: ${resolvedPath}`);
    console.log(JSON.stringify(config, null, 2));
    return;
  }

  if (command === 'doctor') {
    const appPath = expandPath(getFlagValue(args, '--app') ?? '/Applications/Antigravity.app');
    const report = doctorApp(appPath);
    if (args.includes('--json')) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(`App:        ${report.appPath} (v${report.version})`);
      console.log(`ASAR hash:  ${report.headerChecksumValid ? 'OK' : 'FAIL'}`);
      console.log(`Preload:    ${report.hasPreloadFile ? 'OK' : 'FAIL'}`);
      console.log(`IPC hooks:  ${report.ipcAnchorsOk ? 'OK' : 'FAIL'}`);
      console.log(`Assets.car: ${report.assetsCarStatus}`);
      console.log(`Entitlements: ${report.entitlementsPresent === 'skipped' ? 'skipped (non-macOS)' : report.entitlementsPresent ? 'present' : 'empty'}`);
      console.log(`Markers:    avatar=${report.patchedMarkers.avatar}, notice=${report.patchedMarkers.notice}, bridge=${report.patchedMarkers.bridge}`);
    }
    if (!report.headerChecksumValid || !report.hasPreloadFile || !report.ipcAnchorsOk || report.assetsCarStatus === 'unexpected-assets') {
      process.exitCode = 1;
    }
    return;
  }

  if (command === 'check-update') {
    const res = await fetch(MANIFEST_URL);
    if (!res.ok) throw new Error(`Failed to fetch manifest: HTTP ${res.status}`);
    const text = await res.text();
    const version = /^version:\s*(.+)$/m.exec(text)?.[1]?.trim() ?? '';
    const url = /^\s*-\s*url:\s*(.+)$/m.exec(text)?.[1]?.trim() ?? '';
    const sha512 = /^\s*sha512:\s*(.+)$/m.exec(text)?.[1]?.trim() ?? '';
    const info = { version, url, sha512 };
    if (args.includes('--json')) {
      console.log(JSON.stringify(info, null, 2));
    } else {
      console.log(`Latest Antigravity (macOS arm64): ${version}`);
      console.log(`URL: ${url}`);
    }
    return;
  }

  if (command === 'build') {
    const { config, path: resolvedPath } = loadConfig(configPath);
    const sourceOverride = getFlagValue(args, '--source');
    const destOverride = getFlagValue(args, '--dest');
    const nameOverride = getFlagValue(args, '--display-name');
    if (sourceOverride) config.app.source = expandPath(sourceOverride);
    if (destOverride) config.app.destination = expandPath(destOverride);
    if (nameOverride) config.app.displayName = nameOverride;
    if (args.includes('--no-icon')) config.icon.enabled = false;
    const result = buildApp(config, {
      dryRun: args.includes('--dry-run'),
      install: args.includes('--install'),
      allowDowngrade: args.includes('--allow-downgrade'),
      stageDir: getFlagValue(args, '--stage-dir'),
      configPath: resolvedPath,
    });
    console.log(`Version: ${result.version}`);
    console.log(`Patched: ${result.patchedFiles.join(', ') || '(none)'}`);
    console.log(`Staged:  ${result.stagedApp}`);
    if (result.installedApp) console.log(`Installed: ${result.installedApp}`);
    if (result.backupApp) console.log(`Backup:    ${result.backupApp}`);
    return;
  }

  throw new Error(`Unknown command: ${command}`);
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
