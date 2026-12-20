#!/usr/bin/env node
// Bitrix24: входящий вебхук пользователя со scope `im`. BITRIX24_WEBHOOK=https://<портал>/rest/<id>/<код>/
// Берёт последние диалоги (im.recent.list) и по 50 последних сообщений каждого (im.dialog.messages.get).
import { writeChat } from "./lib.mjs";
const base = process.env.BITRIX24_WEBHOOK;
if (!base) { console.error("BITRIX24_WEBHOOK is not set"); process.exit(1); }
const call = async (m, p = {}) => {
  const r = await fetch(new URL(`${m}.json`, base), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(p) });
  const j = await r.json();
  if (j.error) throw new Error(`${m}: ${j.error_description ?? j.error}`);
  return j.result;
};
const recent = await call("im.recent.list", { LIMIT: Number(process.env.BITRIX24_DIALOGS ?? 30) });
let n = 0;
for (const d of recent.items ?? []) {
  const r = await call("im.dialog.messages.get", { DIALOG_ID: d.id, LIMIT: 50 });
  const users = Object.fromEntries((r.users ?? []).map((u) => [u.id, u.name]));
  const lines = (r.messages ?? []).reverse().map((m) => ({ at: String(m.date).slice(0, 16), from: users[m.author_id] ?? "система", text: m.text ?? "" })).filter((l) => l.text.trim());
  if (lines.length && writeChat("bitrix24", d.id, d.title ?? d.id, lines)) n++;
}
console.log(`bitrix24: ${n} dialogs updated`);
