import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildApp } from './builder.js';
import { DEFAULT_CONFIG_PATH, expandPath, loadConfig } from './config.js';

function printHelp(): void {
  console.log(`antigravity-better-mac (abm)

Usage:
  abm init [--config <path>]            Create a starter config.json
  abm build [options]                   Build customized Antigravity app
    --config <path>                     Path to config.json (default: ~/.gemini/antigravity-better/config.json)
    --source <path>                     Override source .app bundle
    --dry-run                           Validate and patch ASAR in memory without writing an app bundle
    --install                           Verify staged bundle, back up existing destination, and install
    --allow-downgrade                   Allow installing an older app version over a newer destination
    --no-icon                           Skip re-rendering icon (keeps source app icon)
    --stage-dir <path>                  Directory for staged build output
  abm check [--config <path>]           Validate config.json without building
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

function main(): void {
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

  if (command === 'build') {
    const { config } = loadConfig(configPath);
    const sourceOverride = getFlagValue(args, '--source');
    if (sourceOverride) config.app.source = expandPath(sourceOverride);
    if (args.includes('--no-icon')) config.icon.enabled = false;
    const result = buildApp(config, {
      dryRun: args.includes('--dry-run'),
      install: args.includes('--install'),
      allowDowngrade: args.includes('--allow-downgrade'),
      stageDir: getFlagValue(args, '--stage-dir'),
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

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
