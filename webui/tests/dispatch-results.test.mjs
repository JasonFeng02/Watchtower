import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { transformWithEsbuild } from 'vite';

const source = await readFile(new URL('../src/hooks/use-dispatch-results.ts', import.meta.url), 'utf8');
const compiled = await transformWithEsbuild(source.replace(/^import .*;$/gm, ''), 'use-dispatch-results.ts', { loader: 'ts' });
const { isDispatchComplete } = await import(`data:text/javascript;base64,${Buffer.from(compiled.code).toString('base64')}`);

test('one-time results wait for every target in the submitted batch to reach a terminal state', () => {
  const targets = [2, 8];
  const measured = { probeId: 2, status: 'finished', success: false };
  const pending = { probeId: 8, status: 'dispatched' };
  assert.equal(isDispatchComplete(targets, []), false);
  assert.equal(isDispatchComplete(targets, [measured, pending]), false);
  assert.equal(isDispatchComplete(targets, [measured, measured]), false);
  assert.equal(isDispatchComplete(targets, [measured, { probeId: 42, status: 'finished' }]), false);
  assert.equal(isDispatchComplete(targets, [measured, { ...pending, status: 'failed' }]), true);
});
