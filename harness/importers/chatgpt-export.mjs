#!/usr/bin/env node
// ChatGPT: Settings → Data controls → Export. Распакованный conversations.json → sources/chatgpt.
// node chatgpt-export.mjs /workspace/inbox/chatgpt/conversations.json
import { readFileSync } from "node:fs";
import { writeChat } from "./lib.mjs";
const convs = JSON.parse(readFileSync(process.argv[2], "utf8"));
let n = 0;
for (const c of convs) {
  const lines = Object.values(c.mapping ?? {})
    .map((x) => x.message).filter((m) => m && ["user", "assistant"].includes(m.author?.role))
    .map((m) => ({ at: new Date((m.create_time ?? 0) * 1000).toISOString().slice(0, 16), from: m.author.role === "user" ? "я" : "ChatGPT", text: (m.content?.parts ?? []).filter((p) => typeof p === "string").join(" ") }))
    .filter((l) => l.text.trim()).sort((a, b) => (a.at < b.at ? -1 : 1));
  if (lines.length && writeChat("chatgpt", c.id ?? c.conversation_id, c.title ?? "untitled", lines)) n++;
}
console.log(`chatgpt: ${n} chats updated of ${convs.length}`);
