#!/usr/bin/env node
// Telegram Desktop → Settings → Advanced → Export Telegram data, формат JSON. result.json → sources/telegram.
// node telegram-export.mjs /workspace/inbox/telegram/result.json
import { readFileSync } from "node:fs";
import { writeChat } from "./lib.mjs";
const data = JSON.parse(readFileSync(process.argv[2], "utf8"));
const chats = data.chats?.list ?? (data.messages ? [data] : []);
const text = (t) => (Array.isArray(t) ? t.map((x) => (typeof x === "string" ? x : x.text)).join("") : t ?? "");
let n = 0;
for (const c of chats) {
  const lines = (c.messages ?? []).filter((m) => m.type === "message")
    .map((m) => ({ at: String(m.date).slice(0, 16), from: m.from ?? "?", text: text(m.text) })).filter((l) => l.text.trim());
  if (lines.length && writeChat("telegram", c.id, c.name ?? "saved", lines)) n++;
}
console.log(`telegram: ${n} chats updated of ${chats.length}`);
