import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { transformWithEsbuild } from "vite";

const source = await readFile(new URL("../src/lib/tenantNotifications.ts", import.meta.url), "utf8");
const { code } = await transformWithEsbuild(source, "tenantNotifications.ts", { loader: "ts" });
const { channelNames, channelName, methodPayload, canMarkDeliveryRead } = await import(
  "data:text/javascript;base64," + Buffer.from(code).toString("base64")
);

test("legacy methods and unread inbox deliveries remain usable", () => {
  assert.deepEqual(Object.keys(channelNames), ["inbox","wecom","feishu","dingtalk","lark","bark","serverchan","telegram","slack"]);
  assert.equal(channelName(), "站内通知");
  assert.equal(channelName("unknown"), "未知渠道");
  assert(canMarkDeliveryRead("", "unread"));
  assert(canMarkDeliveryRead("inbox", "unread"));
  assert.equal(canMarkDeliveryRead("inbox", "read"), false);
  for (const channel of [...Object.keys(channelNames).filter(c => c !== "inbox"), "unknown"]) {
    assert.equal(canMarkDeliveryRead(channel, "unread"), false);
  }
});

test("blank edits retain credentials and payloads contain only fields used by the provider", () => {
  const allFields = { webhook: " webhook ", signingSecret: " secret ", token: " token ", chatId: " -10001234567890 " };
  for (const channel of Object.keys(channelNames)) {
    const common = { name: "test", enabled: true, channel };
    assert.deepEqual(methodPayload(" test ", true, channel, {}, true), common);
    const body = methodPayload("test", true, channel, allFields, false);
    if (channel === "inbox") assert.deepEqual(body, common);
    else if (["wecom", "slack"].includes(channel)) assert.deepEqual(body, { ...common, webhook: "webhook" });
    else if (["feishu", "dingtalk", "lark"].includes(channel)) assert.deepEqual(body, { ...common, webhook: "webhook", signingSecret: "secret" });
    else if (channel === "telegram") assert.deepEqual(body, { ...common, token: "token", chatId: "-10001234567890" });
    else assert.deepEqual(body, { ...common, token: "token" });
    if (channel !== "inbox") assert.throws(() => methodPayload("test", true, channel, {}, false));
  }
});

test("partial replacement of Telegram or signed webhook credentials is rejected", () => {
  for (const editing of [true, false]) {
    assert.throws(() => methodPayload("test", true, "telegram", { token: "only-token" }, editing), /Chat ID/);
    assert.throws(() => methodPayload("test", true, "telegram", { chatId: "-123" }, editing), /Bot Token/);
    assert.throws(() => methodPayload("test", true, "lark", { signingSecret: "only-secret" }, editing), /Webhook/);
  }
});
