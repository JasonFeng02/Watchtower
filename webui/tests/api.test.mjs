import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { transformWithEsbuild } from 'vite';

const moduleURL = code => `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
const permissionSource = await readFile(new URL('../src/lib/permission.ts', import.meta.url), 'utf8');
const permission = await transformWithEsbuild(permissionSource, 'permission.ts', { loader: 'ts' });
const apiSource = (await readFile(new URL('../src/lib/api.ts', import.meta.url), 'utf8')).replace('@/lib/permission', moduleURL(permission.code));
const compiled = await transformWithEsbuild(apiSource, 'api.ts', { loader: 'ts', define: { 'import.meta.env.VITE_API_BASE': '"/api/v1"' } });
const { api, apiPost, apiPut, apiGet } = await import(moduleURL(compiled.code));
let calls;
beforeEach(() => {
  const stored = new Map([
    ['wt_token', 'expired-token'],
    ['wt-auth', JSON.stringify({ state: { user: { roleType: 'auditor' } } })],
  ]);
  globalThis.localStorage = { getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value), removeItem: key => stored.delete(key) };
  globalThis.window = { location: { href: '/status/example-a' } };
  calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    return new Response(JSON.stringify({ code: 200, data: { token: 'new-token' } }), { status: 200 });
  };
});

test('auditor with a stale session can log in without sending the old token', async () => {
  assert.equal((await apiPost('/auth/login', { username: 'auditor', password: 'test' })).token, 'new-token');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].options.headers.Authorization, undefined);
});
test('auditor still cannot create tasks but can change own password and read entitlements', async () => {
  await assert.rejects(apiPost('/tasks', {}), /只读/);
  assert.equal(calls.length, 0);
  await apiPut('/users/me/password', {});
  await apiGet('/auth/entitlements');
  assert.equal(calls.length, 2);
});
test('invalid login displays server error without a redirect', async () => {
  globalThis.fetch = async () => new Response(JSON.stringify({ code: 401, message: '用户名或密码错误' }), { status: 401 });
  await assert.rejects(apiPost('/auth/login', {}), /用户名或密码错误/);
  assert.equal(window.location.href, '/status/example-a');
});
test('anonymous status requests ignore stale credentials', async () => {
  await api('/public/status/example-a', { anonymous: true });
  assert.equal(calls[0].options.headers.Authorization, undefined);
  globalThis.fetch = async () => new Response(JSON.stringify({ code: 401, message: 'unavailable' }), { status: 401 });
  await assert.rejects(api('/public/status/example-a', { anonymous: true }));
  assert.equal(window.location.href, '/status/example-a');
});
test('authenticated 401 clears both persisted session stores', async () => {
  globalThis.fetch = async () => new Response('{}', { status: 401 });
  await assert.rejects(apiGet('/auth/me'), /Unauthorized/);
  assert.equal(localStorage.getItem('wt_token'), null);
  assert.equal(localStorage.getItem('wt-auth'), null);
  assert.equal(window.location.href, '/');
});
