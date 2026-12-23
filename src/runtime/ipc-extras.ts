import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

interface IpcMainLike {
  handle: (channel: string, listener: (event: unknown, ...args: unknown[]) => unknown) => void;
  removeHandler?: (channel: string) => void;
}

interface DialogLike {
  showOpenDialog: (options: {
    title?: string;
    properties?: string[];
    filters?: Array<{ name: string; extensions: string[] }>;
  }) => Promise<{ canceled: boolean; filePaths: string[] }>;
}

const MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

const MAX_IMAGE_BYTES = 6 * 1024 * 1024;

function expandTilde(input: string): string {
  if (!input) return '';
  if (input === '~') return os.homedir();
  if (input.startsWith('~/')) return path.join(os.homedir(), input.slice(2));
  return input;
}

function readJsonSafe(filePath: string): Record<string, unknown> {
  try {
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function toDataUrl(filePath: string): string {
  if (!filePath) return '';
  const resolved = expandTilde(filePath);
  if (!fs.existsSync(resolved)) return '';
  const ext = path.extname(resolved).toLowerCase();
  const mime = MIME_BY_EXT[ext];
  if (!mime) return '';
  try {
    const stat = fs.statSync(resolved);
    if (stat.size > MAX_IMAGE_BYTES) return '';
    return `data:${mime};base64,${fs.readFileSync(resolved).toString('base64')}`;
  } catch {
    return '';
  }
}

function clamp(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

function str(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback;
}

function cssToken(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const cleaned = value.replace(/[;{}\\/"'<>\n\r]/g, '').trim().slice(0, 80);
  return cleaned || fallback;
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function buildState(configPath: string) {
  const cfg = readJsonSafe(configPath);
  const avatar = (cfg.avatar as Record<string, unknown> | undefined) ?? {};
  const userAvatar = (cfg.userAvatar as Record<string, unknown> | undefined) ?? {};
  const notice = (cfg.notice as Record<string, unknown> | undefined) ?? {};
  const baseDir = path.dirname(configPath);

  const resolveSrc = (value: unknown): string => {
    const s = str(value, '');
    if (!s) return '';
    const expanded = expandTilde(s);
    return path.isAbsolute(expanded) ? expanded : path.resolve(baseDir, expanded);
  };

  return {
    avatar: {
      enabled: bool(avatar.enabled, true),
      dataUrl: toDataUrl(resolveSrc(avatar.source)),
      size: clamp(avatar.size, 40, 16, 128),
      gap: clamp(avatar.gap, 12, 0, 64),
      borderRadius: clamp(avatar.borderRadius, 6, 0, 999),
      background: str(avatar.background, 'transparent'),
      borderColor: str(avatar.borderColor, 'rgb(126 108 203 / 24%)'),
    },
    userAvatar: {
      enabled: bool(userAvatar.enabled, false),
      dataUrl: toDataUrl(resolveSrc(userAvatar.source)),
      size: clamp(userAvatar.size, 40, 16, 128),
      gap: clamp(userAvatar.gap, 10, 0, 64),
      borderRadius: clamp(userAvatar.borderRadius, 6, 0, 999),
      background: str(userAvatar.background, 'transparent'),
      borderColor: str(userAvatar.borderColor, 'rgb(148 163 184 / 30%)'),
    },
    notice: {
      enabled: bool(notice.enabled, true),
    },
    configPath,
  };
}

function writeConfig(configPath: string, data: Record<string, unknown>): void {
  fs.mkdirSync(path.dirname(configPath), { recursive: true });
  const tmpPath = `${configPath}.tmp`;
  fs.writeFileSync(tmpPath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  fs.renameSync(tmpPath, configPath);
}

export function registerExtrasIpcHandlers(
  ipcMain: IpcMainLike,
  dialog: DialogLike,
  defaultConfigPath: string,
): void {
  const configPath = expandTilde(defaultConfigPath || path.join(os.homedir(), '.gemini', 'antigravity-extras', 'config.json'));

  const handle = (channel: string, fn: (event: unknown, ...args: unknown[]) => unknown) => {
    try {
      ipcMain.removeHandler?.(channel);
    } catch {
      // Ignore missing handler
    }
    ipcMain.handle(channel, fn);
  };

  handle('extras:getState', async () => buildState(configPath));

  handle('extras:saveState', async (_event, rawPatch) => {
    if (!rawPatch || typeof rawPatch !== 'object' || Array.isArray(rawPatch)) {
      return buildState(configPath);
    }
    const patch = rawPatch as Record<string, unknown>;
    const current = readJsonSafe(configPath);

    for (const key of ['avatar', 'userAvatar'] as const) {
      const p = patch[key];
      if (!p || typeof p !== 'object' || Array.isArray(p)) continue;
      const incoming = p as Record<string, unknown>;
      const existing = (current[key] as Record<string, unknown> | undefined) ?? {};
      const defaults = key === 'avatar'
        ? { size: 40, gap: 12, borderRadius: 6, background: 'transparent', borderColor: 'rgb(126 108 203 / 24%)', enabled: true }
        : { size: 40, gap: 10, borderRadius: 6, background: 'transparent', borderColor: 'rgb(148 163 184 / 30%)', enabled: false };
      current[key] = {
        ...existing,
        enabled: bool(incoming.enabled, bool(existing.enabled, defaults.enabled)),
        size: clamp(incoming.size, clamp(existing.size, defaults.size, 16, 128), 16, 128),
        gap: clamp(incoming.gap, clamp(existing.gap, defaults.gap, 0, 64), 0, 64),
        borderRadius: clamp(incoming.borderRadius, clamp(existing.borderRadius, defaults.borderRadius, 0, 999), 0, 999),
        background: cssToken(incoming.background, cssToken(existing.background, defaults.background)),
        borderColor: cssToken(incoming.borderColor, cssToken(existing.borderColor, defaults.borderColor)),
      };
    }

    if (patch.notice && typeof patch.notice === 'object' && !Array.isArray(patch.notice)) {
      const incoming = patch.notice as Record<string, unknown>;
      const existing = (current.notice as Record<string, unknown> | undefined) ?? {};
      const nextNotice: Record<string, unknown> = {
        ...existing,
        enabled: bool(incoming.enabled, bool(existing.enabled, true)),
      };
      delete nextNotice.fallbackBody;
      current.notice = nextNotice;
    }

    writeConfig(configPath, current);
    return buildState(configPath);
  });

  handle('extras:pickImage', async (_event, targetArg) => {
    const target = targetArg === 'userAvatar' ? 'userAvatar' : 'avatar';
    const result = await dialog.showOpenDialog({
      title: target === 'userAvatar' ? 'Choose your avatar image' : 'Choose assistant avatar image',
      properties: ['openFile'],
      filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
    });
    if (result.canceled || !result.filePaths[0]) {
      return buildState(configPath);
    }
    const picked = result.filePaths[0];
    const ext = path.extname(picked).toLowerCase();
    if (!MIME_BY_EXT[ext]) {
      throw new Error(`Unsupported image extension: ${ext}`);
    }
    const stat = fs.statSync(picked);
    if (stat.size > MAX_IMAGE_BYTES) {
      throw new Error('Image is larger than 6 MB. Please choose a smaller file.');
    }

    const storeDir = path.dirname(configPath);
    fs.mkdirSync(storeDir, { recursive: true });
    const destName = target === 'userAvatar' ? `user-avatar${ext}` : `assistant-avatar${ext}`;
    const destPath = path.join(storeDir, destName);
    fs.copyFileSync(picked, destPath);

    const current = readJsonSafe(configPath);
    const existing = (current[target] as Record<string, unknown> | undefined) ?? {};
    current[target] = {
      ...existing,
      enabled: true,
      source: destPath,
    };
    writeConfig(configPath, current);
    return buildState(configPath);
  });

  handle('extras:clearImage', async (_event, targetArg) => {
    const target = targetArg === 'userAvatar' ? 'userAvatar' : 'avatar';
    const current = readJsonSafe(configPath);
    const existing = (current[target] as Record<string, unknown> | undefined) ?? {};
    current[target] = {
      ...existing,
      enabled: false,
      source: '',
    };
    writeConfig(configPath, current);
    return buildState(configPath);
  });
}
