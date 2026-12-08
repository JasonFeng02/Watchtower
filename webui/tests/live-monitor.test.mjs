import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { transformWithEsbuild } from "vite";

const source = await readFile(new URL("../src/lib/live-monitor.ts", import.meta.url), "utf8");
const { code } = await transformWithEsbuild(source, "live-monitor.ts", { loader: "ts" });
const { appendMonitorPoint, containerTrends, formatMemory, LIVE_WINDOW_MS } = await import(
  `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`
);

const snapshot = { containers: { status: "ok", items: [] } };

test("the rolling window deduplicates shared snapshots and breaks across missed intervals", () => {
  let points = appendMonitorPoint([], { time: 1000, snapshot });
  assert.equal(appendMonitorPoint(points, { time: 1000, snapshot }), points);
  points = appendMonitorPoint(points, { time: 6000, snapshot });
  points = appendMonitorPoint(points, { time: 26000, snapshot });
  assert.deepEqual(points.map(({ time, snapshot }) => [time, snapshot === null]), [
    [1000, false], [6000, false], [11000, true], [26000, false],
  ]);
  points = appendMonitorPoint(points, { time: 26000 + LIVE_WINDOW_MS + 1, snapshot });
  assert.equal(points.length, 1);
});

test("container metrics preserve true zero, missing stats, and a recreated instance", () => {
  const a = { id: "a", name: "database", cpuPercent: 0, memoryBytes: 4096 };
  const b = { ...a, id: "b", cpuPercent: 147, memoryBytes: null };
  const points = [
    { time: 0, snapshot: { containers: { status: "ok", items: [a] } } },
    { time: 1, snapshot: { containers: { status: "unavailable", items: [] } } },
    { time: 2, snapshot: { containers: { status: "partial", items: [b] } } },
  ];
  const [first, second] = containerTrends(points);
  assert.deepEqual(first.cpu, [[0, 0], [1, null], [2, null]]);
  assert.deepEqual(first.memory, [[0, 4096], [1, null], [2, null]]);
  assert.deepEqual(second.cpu, [[0, null], [1, null], [2, 147]]);
  assert.deepEqual(second.memory, [[0, null], [1, null], [2, null]]);
  assert.equal(formatMemory(null), "—");
  assert.equal(formatMemory(0), "0 MiB");
  assert.equal(formatMemory(1024 ** 3), "1 GiB");
});
