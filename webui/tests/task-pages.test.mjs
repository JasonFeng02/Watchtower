import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createRootRoute, createRouter, RouterContextProvider } from '@tanstack/react-router';
import { createServer } from 'vite';

const vite = await createServer({
  server: { middlewareMode: true, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
after(() => vite.close());
await vite.ssrLoadModule('/src/lib/i18n.ts');
const { TooltipProvider } = await vite.ssrLoadModule('/src/components/ui/tooltip.tsx');
const { TaskScheduledPage } = await vite.ssrLoadModule('/src/pages/task-config/TaskScheduledPage.tsx');
const { TaskOnetimePage } = await vite.ssrLoadModule('/src/pages/task-config/TaskOnetimePage.tsx');
const { createWorkspaceTask } = await vite.ssrLoadModule('/src/hooks/use-task-creation.ts');
const { createIdempotentSubmit } = await vite.ssrLoadModule('/src/lib/api.ts');
const router = createRouter({ routeTree: createRootRoute() });

for (const [mode, Page] of [['Scheduled', TaskScheduledPage], ['OneTime', TaskOnetimePage]]) {
  test(`${mode} task list renders with null dimensions, bindings and cached probes`, () => {
    const client = new QueryClient();
    client.setQueryData(['tasks', 'admin'], [{ id: 1, name: 'example-check', taskType: 'ping', mode }]);
    client.setQueryData(['dimensions', 'admin'], null);
    client.setQueryData(['task-dimensions'], null);
    client.setQueryData(['probes', 'tenant'], null);
    const html = renderToStaticMarkup(
      h(QueryClientProvider, { client }, h(RouterContextProvider, { router }, h(TooltipProvider, null, h(Page)))),
    );
    assert.match(html, /example-check/);
  });

  test(`${mode} creation keeps platform, delegated and tenant requests separate`, async t => {
    const storage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => null } });
    t.after(() => {
      if (storage) Object.defineProperty(globalThis, 'localStorage', storage);
      else delete globalThis.localStorage;
    });
    const requests = [];
    t.mock.method(globalThis, 'fetch', async (url, { method, body, headers }) => {
      requests.push({ url, method, body: body && JSON.parse(body), key: headers['Idempotency-Key'] });
      return Response.json({ code: 201, data: { id: 42 } });
    });
    const submit = createIdempotentSubmit();
    const payload = {
      name: 'check', mode, taskType: 'ping', params: { url: 'example.org' },
      ...(mode === 'Scheduled' && { cron: '@every 120s', statusPageIds: [3], statusPageName: 'Service' }),
    };
    const draft = { ...payload, dimensionIds: [9], schedulePolicy: { mode: 'bound' } };
    await createWorkspaceTask('', draft, submit);
    await createWorkspaceTask('/tenants/7', draft, submit);
    await createWorkspaceTask('/tenants/7', draft, submit);
    await createWorkspaceTask('/tenant', { ...payload, dimensionIds: [9] }, submit);
    assert.deepEqual(requests.map(r => `${r.method} ${r.url}`), [
      'POST /api/v1/tasks', 'POST /api/v1/tenants/7/tasks', 'POST /api/v1/tenants/7/tasks',
      'POST /api/v1/tenant/tasks', 'PUT /api/v1/tenant/dimensions/9/tasks/42',
    ]);
    assert.deepEqual(requests[0].body, draft);
    assert.deepEqual(requests[1].body, payload);
    assert.ok(requests[1].key);
    assert.equal(requests[1].key, requests[2].key);
    assert.notEqual(requests[2].key, requests[3].key);
  });
}
