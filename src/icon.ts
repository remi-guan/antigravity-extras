import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

interface AssetCatalogEntry {
  AssetType?: string;
  Name?: string;
}

export function renderMaskedAppIcon(options: {
  swiftScript: string;
  maskIcns: string;
  portraitPath: string;
  outputPng: string;
  inset: number;
}): void {
  execFileSync(
    '/usr/bin/swift',
    [options.swiftScript, options.maskIcns, options.portraitPath, options.outputPng, String(options.inset)],
    { stdio: 'inherit' },
  );
}

export function buildIcnsFromPng(sourcePng: string, outputIcns: string): void {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'abm-iconset-'));
  const iconsetDir = path.join(tempRoot, 'App.iconset');
  fs.mkdirSync(iconsetDir);

  try {
    for (const size of [16, 32, 128, 256, 512]) {
      for (const scale of [1, 2]) {
        const suffix = scale === 2 ? '@2x' : '';
        const dim = String(size * scale);
        const target = path.join(iconsetDir, `icon_${size}x${size}${suffix}.png`);
        execFileSync('sips', ['-z', dim, dim, sourcePng, '--out', target], { stdio: 'ignore' });
      }
    }
    execFileSync('iconutil', ['-c', 'icns', iconsetDir, '-o', outputIcns], { stdio: 'inherit' });
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
}

/**
 * macOS Assets.car holds the stock adaptive icon (including dark mode).
 * Bail out if Google adds non-icon assets so we never break UI resources silently.
 */
export function archiveStockAssetCatalog(resourcesDir: string): boolean {
  const catalogPath = path.join(resourcesDir, 'Assets.car');
  if (!fs.existsSync(catalogPath)) return false;

  const raw = execFileSync('assetutil', ['--info', catalogPath], { encoding: 'utf8' });
  const entries = JSON.parse(raw) as AssetCatalogEntry[];
  const unexpected = entries.filter(
    item => item.AssetType && !String(item.Name ?? '').startsWith('AppIcon') && !String(item.Name ?? '').startsWith('ZZZZPackedAsset'),
  );
  if (unexpected.length > 0) {
    const names = unexpected.slice(0, 5).map(item => item.Name ?? item.AssetType).join(', ');
    throw new Error(`Refusing to archive Assets.car with unexpected non-icon assets: ${names}`);
  }
  fs.renameSync(catalogPath, path.join(resourcesDir, 'Antigravity-original.car'));
  return true;
}
