import assert from 'node:assert/strict';
import test from 'node:test';
import { createNoticeHandler, type NoticeRuntimeConfig } from '../src/runtime/notice.js';

const id = '01234567-1234-1234-1234-123456789abc';
const baseConfig: NoticeRuntimeConfig = {
  fallbackBody: 'Task finished. Click to view the reply.',
  maxLength: 1000,
  retryDelaysMs: [0, 10, 20, 30],
  staleTranscriptMs: 30_000,
};

const event = {
  id: `agent-finished-${id}-4`,
  title: 'Antigravity',
  body: 'Agent finished: Old title',
  silent: true,
  payload: { cascadeId: id, type: 'request_action' },
};

const reply = { type: 'PLANNER_RESPONSE', status: 'DONE', step_index: 3, content: 'Actual **reply**', thinking: 'hidden' };
const user = { type: 'USER_INPUT', step_index: 2 };
const prev = { ...reply, step_index: 1, content: 'Previous turn' };
const log = (...rows: unknown[]) => rows.map(row => JSON.stringify(row)).join('\n');

function createMockHandler(
  options: { logs: string[]; state?: unknown; ageMs?: number; config?: NoticeRuntimeConfig },
) {
  const queue = [...options.logs];
  const cfg = options.config ?? baseConfig;
  return createNoticeHandler(cfg, {
    now: () => 100_000,
    homedir: () => '/home/tester',
    sleep: async () => {},
    stat: async () => ({ mtimeMs: 100_000 - (options.ageMs ?? 0) }),
    readFile: async filePath => {
      if (filePath.endsWith('state.json')) {
        if (!options.state) throw Object.assign(new Error('missing'), { code: 'ENOENT' });
        return JSON.stringify(options.state);
      }
      assert.equal(filePath, `/home/tester/.gemini/antigravity/brain/${id}/.system_generated/logs/transcript.jsonl`);
      return queue.length > 1 ? queue.shift()! : queue[0]!;
    },
  });
}

test('ordinary chat shows final reply without requiring sidecar state', async () => {
  const handler = createMockHandler({ logs: [log(prev, user, reply)] });
  const result = await handler(event);
  assert.deepEqual(result, { ...event, body: 'Actual reply' });
  assert.equal(result?.payload, event.payload);
});

test('retries partial JSON lines and waits for the matching turn', async () => {
  const handler = createMockHandler({ logs: [log(prev), log(prev, user), '{', log(prev, user, reply)] });
  const result = await handler(event);
  assert.equal(result?.body, 'Actual reply');
});

test('never leaks old turns, tool calls, thinking, or stale transcripts', async () => {
  for (const rows of [
    [prev],
    [prev, user],
    [prev, user, { ...reply, tool_calls: [{}] }],
    [{ ...reply, content: '' }],
    [{ ...reply, status: 'RUNNING' }],
  ]) {
    const result = await createMockHandler({ logs: [log(...rows)] })(event);
    assert.equal(result?.body, baseConfig.fallbackBody);
  }
  const stale = await createMockHandler({ logs: [log(reply)], ageMs: 60_000 })(event);
  assert.equal(stale?.body, baseConfig.fallbackBody);
});

test('sidecar suppression and custom title apply only when configured', async () => {
  const sidecarConfig: NoticeRuntimeConfig = {
    ...baseConfig,
    sidecar: {
      stateFile: '/tmp/sidecar/state.json',
      title: 'Companion',
      bodyPrefixPattern: '^Agent finished\\s*[:：]\\s*Companion\\s*·',
      maxLength: 20,
      suppressPatterns: ['\\.json\\b', 'saved to'],
    },
  };
  const state = { latest: { conversation: id, id: 'report', message: '' } };

  const silent = log(user, { type: 'GENERIC', content: 'report.json' }, reply);
  assert.equal(await createMockHandler({ logs: [silent], state, config: sidecarConfig })(event), null);

  const filtered = log(user, { ...reply, content: 'saved to out.txt' });
  assert.equal(await createMockHandler({ logs: [filtered], state, config: sidecarConfig })(event), null);

  const visible = await createMockHandler({ logs: [log(user, reply)], state, config: sidecarConfig })(event);
  assert.equal(visible?.title, 'Companion');
  assert.equal(visible?.body, 'Actual reply');

  // Ordinary chats are not suppressed by sidecar patterns.
  const longText = `saved to test.json ${'a'.repeat(80)}`;
  const ordinary = await createMockHandler({ logs: [log({ ...reply, content: longText })], config: sidecarConfig })({
    ...event,
    body: 'Agent finished',
  });
  assert.equal(ordinary?.body, longText);
});

test('unrelated notifications pass through and mismatched cascadeId falls back safely', async () => {
  const other = { ...event, id: 'permission', body: 'Approval needed' };
  const handler = createMockHandler({ logs: [log(reply)] });
  assert.equal(await handler(other), other);

  const mismatched = await handler({ ...event, payload: { cascadeId: id.replace('0', '1') } });
  assert.equal(mismatched?.body, baseConfig.fallbackBody);
});
