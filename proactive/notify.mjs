// Уведомления о фоновых задачах в любой мессенджер. Каналы включаются переменными (secrets/notify/<user>.env):
//   TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID  — бот Telegram (создать у @BotFather, chat id — у @userinfobot);
//   NOTIFY_WEBHOOK                         — любой входящий вебхук: Slack, Mattermost, Discord, Rocket.Chat, Bitrix24
//                                            (POST JSON {text, content}); NOTIFY_WEBHOOK_FORMAT=bitrix24 для im.notify;
//   NTFY_URL                               — ntfy.sh/<топик> или свой ntfy: пуш на телефон без мессенджера.
// Наружу ходим только через egress (NODE_USE_ENV_PROXY=1 + HTTPS_PROXY).
// Telegram агент может подключить и сам, по просьбе человека: /workspace/.opencomma/notify.json
// { "telegram_bot_token": "...", "telegram_chat_id": "..." }. Читаем при каждой отправке, перезапуск не нужен.
import { readFileSync } from "node:fs";

const e = process.env;
const AGENT_FILE = e.AGENT_NOTIFY ?? "/workspace/.opencomma/notify.json";

function telegram() {
  if (e.TELEGRAM_BOT_TOKEN && e.TELEGRAM_CHAT_ID) return { token: e.TELEGRAM_BOT_TOKEN, chat: e.TELEGRAM_CHAT_ID };
  try {
    const j = JSON.parse(readFileSync(AGENT_FILE, "utf8"));
    const token = String(j.telegram_bot_token ?? ""), chat = String(j.telegram_chat_id ?? "");
    if (/^\d+:[\w-]{20,}$/.test(token) && /^-?\d+$/.test(chat)) return { token, chat };
  } catch {}
  return null;
}
// Telegram получает обычный текст: разметка ответа агента иначе видна звёздочками.
export const plain = (s) => s.replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, "$1: $2").replace(/\*\*|`/g, "").replace(/^#+\s+/gm, "").replace(/^[-*] /gm, "• ");

export function channels() {
  const c = [];
  if (telegram()) c.push("telegram");
  if (e.NOTIFY_WEBHOOK) c.push("webhook");
  if (e.NTFY_URL) c.push("ntfy");
  return c;
}

export async function notify(title, body) {
  const text = `${title}\n\n${body}`.slice(0, 3500);
  const jobs = [];
  const tg = telegram();
  if (tg)
    jobs.push(fetch(`https://api.telegram.org/bot${tg.token}/sendMessage`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: tg.chat, text: plain(text), disable_web_page_preview: true }),
    }));
  if (e.NOTIFY_WEBHOOK) {
    const payload = e.NOTIFY_WEBHOOK_FORMAT === "bitrix24" ? { USER_ID: e.BITRIX24_USER_ID ?? 1, MESSAGE: text } : { text, content: text };
    jobs.push(fetch(e.NOTIFY_WEBHOOK, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) }));
  }
  if (e.NTFY_URL) jobs.push(fetch(e.NTFY_URL, { method: "POST", headers: { Title: encodeURIComponent(title) }, body: body.slice(0, 3500) }));
  const res = await Promise.allSettled(jobs);
  for (const r of res) if (r.status === "rejected" || !r.value.ok) console.error("[notify] fail", r.reason?.message ?? r.value?.status);
}
