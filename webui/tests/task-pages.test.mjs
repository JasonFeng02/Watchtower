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
}
