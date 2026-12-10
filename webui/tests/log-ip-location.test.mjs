import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { transformWithEsbuild } from "vite";

const source = await readFile(new URL("../src/pages/logs/ipLocation.ts", import.meta.url), "utf8");
const { code } = await transformWithEsbuild(source, "ipLocation.ts", { loader: "ts" });
const { parseDnsRecords, readAsn, readIpLocation } = await import(
  `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`
);

test("DNS answers retain their own IP location in wire order", () => {
  const source = [
    { ip: "2001:db8::1", ipCountry: "日本", ipCity: "东京", ipAsn: 64512, ipIsp: "Network A" },
    { ip: "192.0.2.2", ipCountry: "中国", ipRegion: "江苏省", ipAsn: 4200000001, ipIsp: "Network B" },
    { ip: "10.0.0.1", ipCountry: "", ipRegion: "", ipCity: "", ipIsp: "" },
  ];
  const expected = source.map(({ ip, ...location }) => ({ address: ip, ...location }));
  assert.deepEqual(parseDnsRecords(source), expected);
  assert.deepEqual(parseDnsRecords(JSON.stringify(source)), expected);
});

test("ASN and network organization remain independent for rows, DNS answers and MTR hops", () => {
  for (const value of [undefined, null, 0, "0", ""]) {
    assert.equal(readAsn(value), undefined);
    assert.deepEqual(readIpLocation({ ipAsn: value, ipIsp: "Network A" }), { ipIsp: "Network A" });
  }
  assert.deepEqual(readIpLocation({ ipAsn: "4200000001" }), { ipAsn: 4200000001 });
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
