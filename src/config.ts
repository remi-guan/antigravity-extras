import { existsSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface AppConfig {
  source: string;
  destination: string;
  displayName: string;
  bundleIdentifier: string;
  iconFileName: string;
  backupDir: string;
}

export interface AvatarConfig {
  enabled: boolean;
  source: string;
  size: number;
  gap: number;
  borderRadius: number;
  background: string;
  borderColor: string;
}

export interface AvatarSideRuntimeConfig {
  enabled: boolean;
  dataUrl: string;
  size: number;
  gap: number;
  borderRadius: number;
  background: string;
  borderColor: string;
}

export interface ExtrasRuntimeState {
  avatar: AvatarSideRuntimeConfig;
  userAvatar: AvatarSideRuntimeConfig;
  notice: {
    enabled: boolean;
    fallbackBody: string;
  };
  configPath: string;
}

export interface IconConfig {
  enabled: boolean;
  source: string;
  inset: number;
}

export interface SidecarNoticeConfig {
  enabled: boolean;
  stateFile: string;
  title: string;
  bodyPrefixPattern: string;
  maxLength: number;
  suppressPatterns: string[];
}

export interface NoticeConfig {
  enabled: boolean;
  fallbackBody: string;
  maxLength: number;
  retryDelaysMs: number[];
  staleTranscriptMs: number;
  sidecar: SidecarNoticeConfig;
}

export interface NoticeRuntimeConfig {
  enabled?: boolean;
  configPath?: string;
  fallbackBody: string;
  maxLength: number;
  retryDelaysMs: number[];
  staleTranscriptMs: number;
  sidecar?: {
    stateFile: string;
    title: string;
    bodyPrefixPattern?: string;
    maxLength: number;
    suppressPatterns: string[];
  };
}

export interface ExtrasConfig {
  app: AppConfig;
  avatar: AvatarConfig;
  userAvatar: AvatarConfig;
  icon: IconConfig;
  notice: NoticeConfig;
}

export const DEFAULT_CONFIG: ExtrasConfig = {
  app: {
    source: '/Applications/Antigravity.app',
    destination: '~/Applications/Antigravity Extras.app',
    displayName: 'Antigravity Extras',
    bundleIdentifier: 'local.antigravity-extras',
    iconFileName: 'CustomApp.icns',
    backupDir: '~/.gemini/antigravity-extras/backups',
  },
  avatar: {
    enabled: true,
    source: '',
    size: 40,
    gap: 12,
    borderRadius: 6,
    background: '#eeeaff',
    borderColor: 'rgb(126 108 203 / 24%)',
  },
  userAvatar: {
    enabled: false,
    source: '',
    size: 32,
    gap: 10,
    borderRadius: 999,
    background: 'transparent',
    borderColor: 'rgb(148 163 184 / 35%)',
  },
  icon: {
    enabled: true,
    source: '',
    inset: 90,
  },
  notice: {
    enabled: true,
    fallbackBody: 'Task finished. Click to view the reply.',
    maxLength: 1000,
    retryDelaysMs: [0, 150, 300, 600, 1200, 2000],
    staleTranscriptMs: 30_000,
    sidecar: {
      enabled: false,
      stateFile: '',
      title: 'Assistant',
      bodyPrefixPattern: '',
      maxLength: 48,
      suppressPatterns: [],
    },
  },
};

export const DEFAULT_CONFIG_PATH = path.join(os.homedir(), '.gemini', 'antigravity-extras', 'config.json');

export function expandPath(input: string, baseDir?: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  if (trimmed === '~') return os.homedir();
  if (trimmed.startsWith('~/')) return path.join(os.homedir(), trimmed.slice(2));
  if (path.isAbsolute(trimmed)) return trimmed;
  return baseDir ? path.resolve(baseDir, trimmed) : path.resolve(trimmed);
}

function asObject(value: unknown, label: string): Record<string, unknown> {
  if (value === undefined) return {};
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`Invalid config section "${label}": expected an object`);
  }
  return value as Record<string, unknown>;
}

function asString(value: unknown, fallback: string, label: string): string {
  if (value === undefined) return fallback;
  if (typeof value !== 'string') throw new Error(`Invalid "${label}": expected a string`);
  return value;
}

function asBoolean(value: unknown, fallback: boolean, label: string): boolean {
  if (value === undefined) return fallback;
  if (typeof value !== 'boolean') throw new Error(`Invalid "${label}": expected a boolean`);
  return value;
}

function asNumber(value: unknown, fallback: number, label: string, min = 0, max = 1_000_000): number {
  if (value === undefined) return fallback;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw new Error(`Invalid "${label}": expected a number between ${min} and ${max}`);
  }
  return value;
}

function asStringArray(value: unknown, fallback: string[], label: string): string[] {
  if (value === undefined) return [...fallback];
  if (!Array.isArray(value) || value.some(item => typeof item !== 'string')) {
    throw new Error(`Invalid "${label}": expected an array of strings`);
  }
  return [...value];
}

function asNumberArray(value: unknown, fallback: number[], label: string): number[] {
  if (value === undefined) return [...fallback];
  if (!Array.isArray(value) || value.some(item => typeof item !== 'number' || !Number.isFinite(item) || item < 0)) {
    throw new Error(`Invalid "${label}": expected an array of non-negative numbers`);
  }
  return [...value];
}

function resolveAvatarSection(
  rawSection: unknown,
  defaults: AvatarConfig,
  label: string,
  baseDir?: string,
): AvatarConfig {
  const section = asObject(rawSection, label);
  return {
    enabled: asBoolean(section.enabled, defaults.enabled, `${label}.enabled`),
    source: expandPath(asString(section.source, defaults.source, `${label}.source`), baseDir),
    size: asNumber(section.size, defaults.size, `${label}.size`, 16, 128),
    gap: asNumber(section.gap, defaults.gap, `${label}.gap`, 0, 64),
    borderRadius: asNumber(section.borderRadius, defaults.borderRadius, `${label}.borderRadius`, 0, 999),
    background: asString(section.background, defaults.background, `${label}.background`),
    borderColor: asString(section.borderColor, defaults.borderColor, `${label}.borderColor`),
  };
}

export function resolveConfig(raw: unknown, baseDir?: string): ExtrasConfig {
  const root = asObject(raw, 'root');
  const app = asObject(root.app, 'app');
  const icon = asObject(root.icon, 'icon');
  const notice = asObject(root.notice, 'notice');
  const sidecar = asObject(notice.sidecar, 'notice.sidecar');

  const resolvedAvatar = resolveAvatarSection(root.avatar, DEFAULT_CONFIG.avatar, 'avatar', baseDir);
  const resolvedUserAvatar = resolveAvatarSection(root.userAvatar, DEFAULT_CONFIG.userAvatar, 'userAvatar', baseDir);

  const rawIconSource = asString(icon.source, DEFAULT_CONFIG.icon.source, 'icon.source');
  const resolvedIconSource = expandPath(rawIconSource, baseDir) || resolvedAvatar.source;

  const sidecarEnabled = asBoolean(sidecar.enabled, DEFAULT_CONFIG.notice.sidecar.enabled, 'notice.sidecar.enabled');
  const sidecarBodyPrefix = asString(
    sidecar.bodyPrefixPattern,
    DEFAULT_CONFIG.notice.sidecar.bodyPrefixPattern,
    'notice.sidecar.bodyPrefixPattern',
  );
  const suppressPatterns = asStringArray(
    sidecar.suppressPatterns,
    DEFAULT_CONFIG.notice.sidecar.suppressPatterns,
    'notice.sidecar.suppressPatterns',
  );

  // Validate regex patterns up front so broken config fails fast before patching.
  if (sidecarBodyPrefix) new RegExp(sidecarBodyPrefix, 'i');
  for (const pattern of suppressPatterns) new RegExp(pattern);

  const iconFileName = asString(app.iconFileName, DEFAULT_CONFIG.app.iconFileName, 'app.iconFileName');
  if (!iconFileName || iconFileName.includes('/') || !iconFileName.endsWith('.icns')) {
    throw new Error('Invalid "app.iconFileName": must be a bare filename ending with .icns');
  }

  return {
    app: {
      source: expandPath(asString(app.source, DEFAULT_CONFIG.app.source, 'app.source'), baseDir),
      destination: expandPath(asString(app.destination, DEFAULT_CONFIG.app.destination, 'app.destination'), baseDir),
      displayName: asString(app.displayName, DEFAULT_CONFIG.app.displayName, 'app.displayName'),
      bundleIdentifier: asString(app.bundleIdentifier, DEFAULT_CONFIG.app.bundleIdentifier, 'app.bundleIdentifier'),
      iconFileName,
      backupDir: expandPath(asString(app.backupDir, DEFAULT_CONFIG.app.backupDir, 'app.backupDir'), baseDir),
    },
    avatar: resolvedAvatar,
    userAvatar: resolvedUserAvatar,
    icon: {
      enabled: asBoolean(icon.enabled, DEFAULT_CONFIG.icon.enabled, 'icon.enabled'),
      source: resolvedIconSource,
      inset: asNumber(icon.inset, DEFAULT_CONFIG.icon.inset, 'icon.inset', 0, 320),
    },
    notice: {
      enabled: asBoolean(notice.enabled, DEFAULT_CONFIG.notice.enabled, 'notice.enabled'),
      fallbackBody: asString(notice.fallbackBody, DEFAULT_CONFIG.notice.fallbackBody, 'notice.fallbackBody'),
      maxLength: asNumber(notice.maxLength, DEFAULT_CONFIG.notice.maxLength, 'notice.maxLength', 16, 5000),
      retryDelaysMs: asNumberArray(notice.retryDelaysMs, DEFAULT_CONFIG.notice.retryDelaysMs, 'notice.retryDelaysMs'),
      staleTranscriptMs: asNumber(
        notice.staleTranscriptMs,
        DEFAULT_CONFIG.notice.staleTranscriptMs,
        'notice.staleTranscriptMs',
        1000,
        600_000,
      ),
      sidecar: {
        enabled: sidecarEnabled,
        stateFile: expandPath(
          asString(sidecar.stateFile, DEFAULT_CONFIG.notice.sidecar.stateFile, 'notice.sidecar.stateFile'),
          baseDir,
        ),
        title: asString(sidecar.title, DEFAULT_CONFIG.notice.sidecar.title, 'notice.sidecar.title'),
        bodyPrefixPattern: sidecarBodyPrefix,
        maxLength: asNumber(sidecar.maxLength, DEFAULT_CONFIG.notice.sidecar.maxLength, 'notice.sidecar.maxLength', 8, 500),
        suppressPatterns,
      },
    },
  };
}

export function loadConfig(configPath = DEFAULT_CONFIG_PATH): { config: ExtrasConfig; path: string } {
  const resolvedPath = expandPath(configPath);
  if (!existsSync(resolvedPath)) {
    throw new Error(
      `Config file not found: ${resolvedPath}\nRun "node dist/cli.js init" to create a starter config, or pass --config <path>.`,
    );
  }
  const parsed: unknown = JSON.parse(readFileSync(resolvedPath, 'utf8'));
  return {
    config: resolveConfig(parsed, path.dirname(resolvedPath)),
    path: resolvedPath,
  };
}

export function toNoticeRuntimeConfig(notice: NoticeConfig, configPath?: string): NoticeRuntimeConfig {
  const base: NoticeRuntimeConfig = {
    enabled: notice.enabled,
    configPath,
    fallbackBody: notice.fallbackBody,
    maxLength: notice.maxLength,
    retryDelaysMs: notice.retryDelaysMs,
    staleTranscriptMs: notice.staleTranscriptMs,
  };
  if (notice.sidecar.enabled && notice.sidecar.stateFile) {
    base.sidecar = {
      stateFile: notice.sidecar.stateFile,
      title: notice.sidecar.title,
      bodyPrefixPattern: notice.sidecar.bodyPrefixPattern || undefined,
      maxLength: notice.sidecar.maxLength,
      suppressPatterns: notice.sidecar.suppressPatterns,
    };
  }
  return base;
}

const MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

export function imageFileToDataUrl(filePath: string): string {
  if (!filePath || !existsSync(filePath)) return '';
  const ext = path.extname(filePath).toLowerCase();
  const mime = MIME_BY_EXT[ext];
  if (!mime) {
    throw new Error(`Unsupported avatar image format "${ext}". Use .png, .jpg, .jpeg, or .webp.`);
  }
  const data = readFileSync(filePath);
  return `data:${mime};base64,${data.toString('base64')}`;
}

export function toExtrasRuntimeState(config: ExtrasConfig, configPath: string): ExtrasRuntimeState {
  return {
    avatar: {
      enabled: config.avatar.enabled,
      dataUrl: config.avatar.source ? imageFileToDataUrl(config.avatar.source) : '',
      size: config.avatar.size,
      gap: config.avatar.gap,
      borderRadius: config.avatar.borderRadius,
      background: config.avatar.background,
      borderColor: config.avatar.borderColor,
    },
    userAvatar: {
      enabled: config.userAvatar.enabled,
      dataUrl: config.userAvatar.source ? imageFileToDataUrl(config.userAvatar.source) : '',
      size: config.userAvatar.size,
      gap: config.userAvatar.gap,
      borderRadius: config.userAvatar.borderRadius,
      background: config.userAvatar.background,
      borderColor: config.userAvatar.borderColor,
    },
    notice: {
      enabled: config.notice.enabled,
      fallbackBody: config.notice.fallbackBody,
    },
    configPath,
  };
}
