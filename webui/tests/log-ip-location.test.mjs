import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { transformWithEsbuild } from "vite";

const source = await readFile(new URL("../src/pages/logs/ipLocation.ts", import.meta.url), "utf8");
const { code } = await transformWithEsbuild(source, "ipLocation.ts", { loader: "ts" });
const { parseDnsRecords } = await import(
  `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`
);

test("DNS answers retain their own IP location in wire order", () => {
  const source = [
    { ip: "2001:db8::1", ipCountry: "日本", ipCity: "东京", ipIsp: "Network A" },
    { ip: "192.0.2.2", ipCountry: "中国", ipRegion: "江苏省", ipIsp: "Network B" },
    { ip: "10.0.0.1", ipCountry: "", ipRegion: "", ipCity: "", ipIsp: "" },
  ];
  const expected = source.map(({ ip, ...location }) => ({ address: ip, ...location }));
  assert.deepEqual(parseDnsRecords(source), expected);
  assert.deepEqual(parseDnsRecords(JSON.stringify(source)), expected);
});

test("DNS logs still read legacy CSV, arrays, CNAME records and empty results", () => {
  const expected = [{ address: "192.0.2.1" }, { address: "2001:db8::2" }];
  assert.deepEqual(parseDnsRecords(" 192.0.2.1, 2001:db8::2 "), expected);
  assert.deepEqual(parseDnsRecords('["192.0.2.1",{"IP":"2001:db8::2"}]'), expected);
  assert.deepEqual(parseDnsRecords([{ host: "alias.example" }]), [{ address: "alias.example" }]);
  for (const raw of [undefined, "", "[]", [{ ipCountry: "中国" }]]) {
    assert.deepEqual(parseDnsRecords(raw), []);
  }
});
