import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { transformWithEsbuild } from 'vite';

// The validators are exported from the shared form; render-only UI imports are
// unnecessary here. Exercise the same exports used by both task editors.
const source = (await readFile(new URL('../src/components/task/TaskParamsForm.tsx', import.meta.url), 'utf8'))
  .replace(/^import[\s\S]*?;\r?\n/gm, '');
const compiled = await transformWithEsbuild(source, 'TaskParamsForm.tsx', {
  loader: 'tsx', jsx: 'transform', jsxFactory: 'createElement',
});
const { defaultParams, validateTaskParams, normalizeTaskParams } = await import(
  `data:text/javascript;base64,${Buffer.from(compiled.code).toString('base64')}`
);

test('WebSocket defaults and all three modes produce valid editable task parameters', () => {
  assert.equal(defaultParams.websocket.timeoutMs, 10000);
  assert.equal(defaultParams.websocket.sslVerify, true);
  for (const mode of ['handshake', 'ping', 'message']) {
    assert.deepEqual(validateTaskParams('websocket', {
      ...defaultParams.websocket, url: 'wss://[2001:db8::1]:8443/events', mode,
      message: '{"event":"health"}', matchType: 'none', subprotocols: ['events.v1'],
    }), []);
  }
});

test('saving edited JSON headers uses an object and preserves message/response bytes', () => {
  const params = {
    ...defaultParams.websocket, url: 'wss://example.com/ws', mode: 'message',
    headers: '{"Authorization":"Bearer worker-a","X-Tenant":"one"}',
    message: '  {"event":"ping"}\n', matchType: 'exact', expectedResponse: ' pong\n',
    subprotocols: 'events.v1, events.v2,',
  };
  const normalized = normalizeTaskParams('websocket', params);
  assert.deepEqual(normalized.headers, { Authorization: 'Bearer worker-a', 'X-Tenant': 'one' });
  assert.equal(normalized.message, params.message);
  assert.equal(normalized.expectedResponse, params.expectedResponse);
  assert.deepEqual(normalized.subprotocols, ['events.v1', 'events.v2']);
  assert.equal(typeof params.headers, 'string');
  assert.deepEqual(validateTaskParams('websocket', normalized), []);
});

test('invalid WebSocket targets, unsafe handshake headers and invalid ranges cannot submit', () => {
  const base = { ...defaultParams.websocket, url: 'wss://example.com/ws' };
  for (const url of ['https://example.com/ws', 'ws://user:pass@example.com/ws', 'wss://example.com/ws#fragment', 'invalid']) {
    assert.ok(validateTaskParams('websocket', { ...base, url }).length, url);
  }
  for (const headers of ['{broken', '[]', '{"Upgrade":"websocket"}', '{"X-Test":"a\\r\\nb"}']) {
    assert.ok(validateTaskParams('websocket', { ...base, headers }).length, headers);
  }
  for (const timeoutMs of [0, -1, 120001, 1.5, 'invalid']) {
    assert.ok(validateTaskParams('websocket', { ...base, timeoutMs }).length, String(timeoutMs));
  }
  assert.ok(validateTaskParams('websocket', { ...base, subprotocols: ['not a token'] }).length);
  assert.ok(validateTaskParams('websocket', { ...base, mode: 'message', message: '界'.repeat(350000) }).length);
});

test('response matching allows an empty message and leaves Go regex dialect to the server', () => {
  const base = { ...defaultParams.websocket, url: 'ws://example.com/ws', mode: 'message' };
  assert.deepEqual(validateTaskParams('websocket', { ...base, matchType: 'exact', expectedResponse: '' }), []);
  assert.ok(validateTaskParams('websocket', { ...base, matchType: 'unsupported' }).length);
  assert.ok(validateTaskParams('websocket', { ...base, mode: 'ping', matchType: 'exact' }).length);
  const handshake = normalizeTaskParams('websocket', { ...base, mode: 'handshake', matchType: 'exact', message: 'private message', expectedResponse: 'private response' });
  assert.equal(handshake.matchType, 'none');
  assert.equal('message' in handshake, false);
  assert.equal('expectedResponse' in handshake, false);
  assert.deepEqual(validateTaskParams('websocket', { ...base, matchType: 'regex', expectedResponse: '(?i)^ok$' }), []);
  const http = { ...defaultParams.http, url: 'https://example.com' };
  assert.equal(normalizeTaskParams('http', http), http);
});
