import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { transformWithEsbuild } from 'vite';

const source = await readFile(new URL('../src/lib/tenantQuota.ts', import.meta.url), 'utf8');
const { code } = await transformWithEsbuild(source, 'tenantQuota.ts', { loader: 'ts' });
const { usesSharedTaskQuota, taskAllocationRange } = await import(
  `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`
);

test('an explicitly assigned zero quota is distinct from a legacy pooled tenant', () => {
  assert.equal(usesSharedTaskQuota({ id: 3, maxTasks: 0 }), true);
  assert.equal(usesSharedTaskQuota({ id: 3, maxTasks: 0, quotaVersion: 1 }), false);
  assert.equal(usesSharedTaskQuota({ id: 3, maxTasks: 5 }), false);
  assert.equal(usesSharedTaskQuota({ id: 0, maxTasks: 0 }), false);
});

test('an allocation can reuse only its own reservation plus the remaining instance slots', () => {
  const capacity = {
    limits: { maxTasks: 20 }, remainingTasks: 3,
    tenants: [{ id: 7, usedTasks: 5, reservedTasks: 9 }],
  };
  assert.deepEqual(taskAllocationRange(capacity, 0), { used: 0, max: 3 });
  assert.deepEqual(taskAllocationRange(capacity, 7), { used: 5, max: 12 });
  assert.deepEqual(taskAllocationRange({ ...capacity, remainingTasks: 0 }, 7), { used: 5, max: 9 });
  const downgraded = { ...capacity, remainingTasks: 0, limits: { maxTasks: 8 } };
  assert.deepEqual(taskAllocationRange(downgraded, 7), { used: 5, max: 8 });
});
