export const channelNames = {
  inbox: "站内通知",
  wecom: "企业微信",
  feishu: "飞书",
  dingtalk: "钉钉",
  lark: "Lark",
  bark: "Bark",
  serverchan: "Server 酱",
  telegram: "Telegram",
  slack: "Slack",
} as const;

export type NotificationChannel = keyof typeof channelNames;

export const tokenLabels: Partial<Record<NotificationChannel, string>> = {
  bark: "Device Key",
  serverchan: "SendKey",
  telegram: "Bot Token",
};

export type NotificationCredentials = {
  webhook?: string;
  signingSecret?: string;
  token?: string;
  chatId?: string;
};

export function channelName(channel?: string): string {
  if (!channel) return channelNames.inbox;
  return Object.prototype.hasOwnProperty.call(channelNames, channel) ? channelNames[channel as NotificationChannel] : "未知渠道";
}

export function supportsSigning(channel: NotificationChannel) {
  return channel === "feishu" || channel === "dingtalk" || channel === "lark";
}

export function methodPayload(name: string, enabled: boolean, channel: NotificationChannel, fields: NotificationCredentials, editing: boolean) {
  const common = { name: name.trim(), enabled, channel };
  if (channel === "inbox") return common;
  const tokenLabel = tokenLabels[channel];
  if (tokenLabel) {
    const token = fields.token?.trim();
    const chatId = channel === "telegram" ? fields.chatId?.trim() : undefined;
    if (editing && !token && !chatId) return common;
    if (!token) throw new Error("请填写 " + tokenLabel);
    if (channel === "telegram" && !chatId) throw new Error("请填写 Chat ID");
    return { ...common, token, ...(chatId ? { chatId } : {}) };
  }
  const webhook = fields.webhook?.trim();
  const signingSecret = supportsSigning(channel) ? fields.signingSecret?.trim() : undefined;
  if (editing && !webhook && !signingSecret) return common;
  if (!webhook) throw new Error("请填写机器人 Webhook");
  return { ...common, webhook, ...(signingSecret ? { signingSecret } : {}) };
}

export function canMarkDeliveryRead(channel?: string, status?: string) {
  return (!channel || channel === "inbox") && status === "unread";
}
