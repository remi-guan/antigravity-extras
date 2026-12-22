import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

export interface SidecarNoticeRuntimeConfig {
  stateFile: string;
  title: string;
  bodyPrefixPattern?: string;
  maxLength: number;
  suppressPatterns: string[];
}

export interface NoticeRuntimeConfig {
  enabled?: boolean;
  configPath?: string;
  fallbackBody: string;
  maxLength: number;
  retryDelaysMs: number[];
  staleTranscriptMs: number;
  sidecar?: SidecarNoticeRuntimeConfig;
}

export interface NotificationOptions {
  id?: string;
  title?: string;
  body?: string;
  silent?: boolean;
  payload?: {
    cascadeId?: unknown;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export interface TranscriptRow {
  type?: string;
  status?: string;
  step_index?: number;
  content?: string;
  tool_calls?: unknown[];
}

export interface SidecarState {
  pending?: { conversation?: string };
  latest?: { conversation?: string; id?: string; message?: string };
  history?: Array<{ conversation?: string }>;
}

export interface NoticeDeps {
  readFile: (filePath: string, encoding: 'utf8') => Promise<string>;
  stat: (filePath: string) => Promise<{ mtimeMs: number }>;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
  homedir: () => string;
}

const UUID_RE = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const COMPLETION_ID_RE = /^agent-finished-([\da-f-]{36})-(\d+)$/i;
const COMPLETION_BODY_RE = /^Agent finished(?:\s*[:：]|\s*$)/i;

/**
 * Extract only the final completed model response of the current turn.
 * Reasoning traces and intermediate tool calls are never surfaced.
 */
export function parseLastReply(
  log: string,
  silentReportId: string | null,
  stepCount: number,
): TranscriptRow | null {
  const lines = log.trimEnd().split('\n');
  let reply: TranscriptRow | null = null;

  for (let index = lines.length - 1; index >= 0; index--) {
    const rawLine = lines[index];
    if (!rawLine || !rawLine.trim()) continue;
    if (silentReportId && rawLine.includes(`${silentReportId}.json`)) return null;

    const row = JSON.parse(rawLine) as TranscriptRow;
    if (row.type === 'USER_INPUT') break;
    if (row.type !== 'PLANNER_RESPONSE' || reply) continue;
    if (row.status !== 'DONE' || row.tool_calls?.length) return null;
    // The renderer emits a 1-based step count; transcript indices are 0-based.
    if (stepCount && typeof row.step_index === 'number' && row.step_index + 1 !== stepCount) return null;
    reply = row;
    if (!silentReportId) break;
  }

  return reply;
}

export function formatExcerpt(
  message: string,
  maxLength: number,
  suppressRegexes: RegExp[] = [],
): string | null {
  const clean = message
    .replace(/<\/?agent-embed\b[^>]*>/gi, '')
    .replace(/!?\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/^\s*(?:>|#{1,6})\s+/gm, '')
    .replace(/\*\*|`/g, '')
    .replace(/\s+/gu, ' ')
    .trim();

  const chars = Array.from(clean);
  const preview = chars.slice(0, maxLength).join('');
  if (!preview) return null;
  if (suppressRegexes.some(regex => regex.test(preview))) return null;
  return preview + (chars.length > maxLength ? '…' : '');
}

export function createNoticeHandler(config: NoticeRuntimeConfig, overrides?: Partial<NoticeDeps>) {
  const deps: NoticeDeps = {
    readFile: overrides?.readFile ?? ((filePath, encoding) => fs.readFile(filePath, encoding)),
    stat: overrides?.stat ?? (filePath => fs.stat(filePath)),
    sleep: overrides?.sleep ?? (ms => delay(ms)),
    now: overrides?.now ?? (() => Date.now()),
    homedir: overrides?.homedir ?? (() => os.homedir()),
  };

  const sidecarPrefixRe = config.sidecar?.bodyPrefixPattern
    ? new RegExp(config.sidecar.bodyPrefixPattern, 'i')
    : null;
  const sidecarSuppressRes = (config.sidecar?.suppressPatterns ?? []).map(pattern => new RegExp(pattern));

  return async function handleNotice(options: NotificationOptions): Promise<NotificationOptions | null> {
    let enabled = config.enabled ?? true;
    let fallbackBody = config.fallbackBody;

    if (config.configPath) {
      try {
        const live = JSON.parse(await deps.readFile(config.configPath, 'utf8')) as {
          notice?: { enabled?: boolean; fallbackBody?: string };
        };
        if (typeof live.notice?.enabled === 'boolean') enabled = live.notice.enabled;
        if (typeof live.notice?.fallbackBody === 'string' && live.notice.fallbackBody.trim()) {
          fallbackBody = live.notice.fallbackBody;
        }
      } catch {
        // Fall back to baked-in runtime config.
      }
    }

    if (!enabled) return options;

    const completion = COMPLETION_ID_RE.exec(options?.id ?? '');
    if (!completion && !COMPLETION_BODY_RE.test(options?.body ?? '')) {
      return options;
    }

    const root = path.join(deps.homedir(), '.gemini', 'antigravity');
    const id = options.payload?.cascadeId ?? completion?.[1];
    const fromSidecarPrefix = Boolean(sidecarPrefixRe && sidecarPrefixRe.test(options.body ?? ''));
    const fallback: NotificationOptions = { ...options, body: fallbackBody };

    if (
      typeof id !== 'string' ||
      !UUID_RE.test(id) ||
      (completion?.[1] && completion[1].toLowerCase() !== id.toLowerCase())
    ) {
      return fromSidecarPrefix ? null : fallback;
    }

    const started = deps.now();
    let isSidecar = fromSidecarPrefix;
    let silentReportId: string | null = null;

    if (config.sidecar?.stateFile) {
      try {
        const state = (JSON.parse(await deps.readFile(config.sidecar.stateFile, 'utf8')) ?? {}) as SidecarState;
        const known = [state.pending, state.latest, ...(Array.isArray(state.history) ? state.history : [])];
        isSidecar = fromSidecarPrefix || known.some(item => item?.conversation === id);
        if (state.latest?.conversation === id && !state.latest.message) {
          silentReportId = state.latest.id ?? null;
        }
      } catch {
        // Ordinary conversations have no dependency on any sidecar state file.
      }
    }

    const transcriptFile = path.join(
      root,
      'brain',
      id.toLowerCase(),
      '.system_generated',
      'logs',
      'transcript.jsonl',
    );
    const stepCount = Number(completion?.[2]) || 0;
    const maxLen = isSidecar && config.sidecar ? config.sidecar.maxLength : config.maxLength;
    const suppressRes = isSidecar ? sidecarSuppressRes : [];

    // Completion IPC can arrive before transcript.jsonl finishes flushing.
    for (const waitMs of config.retryDelaysMs) {
      if (waitMs > 0) await deps.sleep(waitMs);
      try {
        const stat = await deps.stat(transcriptFile);
        if (stat.mtimeMs < started - config.staleTranscriptMs) continue;
        const raw = await deps.readFile(transcriptFile, 'utf8');
        const row = parseLastReply(raw, silentReportId, stepCount);
        if (!row?.content) continue;
        const body = formatExcerpt(row.content, maxLen, suppressRes);
        if (!body) return isSidecar ? null : fallback;
        return {
          ...options,
          title: isSidecar && config.sidecar ? config.sidecar.title : options.title,
          body,
        };
      } catch (error) {
        const err = error as NodeJS.ErrnoException;
        if (err.code !== 'ENOENT' && !(error instanceof SyntaxError)) break;
      }
    }

    return isSidecar ? null : fallback;
  };
}
