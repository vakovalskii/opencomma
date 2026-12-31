// Уведомления о фоновых задачах в любой мессенджер. Каналы включаются переменными (secrets/notify/<user>.env):
//   TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID  — бот Telegram (создать у @BotFather, chat id — у @userinfobot);
//   NOTIFY_WEBHOOK                         — любой входящий вебхук: Slack, Mattermost, Discord, Rocket.Chat, Bitrix24
//                                            (POST JSON {text, content}); NOTIFY_WEBHOOK_FORMAT=bitrix24 для im.notify;
//   NTFY_URL                               — ntfy.sh/<топик> или свой ntfy: пуш на телефон без мессенджера.
// Наружу ходим только через egress (NODE_USE_ENV_PROXY=1 + HTTPS_PROXY).
const e = process.env;

export function channels() {
  const c = [];
  if (e.TELEGRAM_BOT_TOKEN && e.TELEGRAM_CHAT_ID) c.push("telegram");
  if (e.NOTIFY_WEBHOOK) c.push("webhook");
  if (e.NTFY_URL) c.push("ntfy");
  return c;
}

export async function notify(title, body) {
  const text = `${title}\n\n${body}`.slice(0, 3500);
  const jobs = [];
  if (e.TELEGRAM_BOT_TOKEN && e.TELEGRAM_CHAT_ID)
    jobs.push(fetch(`https://api.telegram.org/bot${e.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: e.TELEGRAM_CHAT_ID, text, disable_web_page_preview: true }),
    }));
  if (e.NOTIFY_WEBHOOK) {
    const payload = e.NOTIFY_WEBHOOK_FORMAT === "bitrix24" ? { USER_ID: e.BITRIX24_USER_ID ?? 1, MESSAGE: text } : { text, content: text };
    jobs.push(fetch(e.NOTIFY_WEBHOOK, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) }));
  }
  if (e.NTFY_URL) jobs.push(fetch(e.NTFY_URL, { method: "POST", headers: { Title: encodeURIComponent(title) }, body: body.slice(0, 3500) }));
  const res = await Promise.allSettled(jobs);
  for (const r of res) if (r.status === "rejected" || !r.value.ok) console.error("[notify] fail", r.reason?.message ?? r.value?.status);
}
