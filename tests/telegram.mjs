// Бот (proactive/telegram.mjs) против фальшивого Telegram, без модели и сети: node tests/telegram.mjs
import http from "node:http";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "tg-"));
const TOKEN = `777:${"s".repeat(35)}`;
let updates = [{ update_id: 1, message: { text: "старое", chat: { id: 42, type: "private" } } }];
const sent = [], logs = [];
let broken = false;
const server = http.createServer((req, res) => {
  let b = "";
  req.on("data", (d) => (b += d)).on("end", () => {
    const method = req.url.split("/").pop(), p = JSON.parse(b || "{}");
    const ok = (result) => res.end(JSON.stringify({ ok: true, result }));
    if (req.url.startsWith("/file/")) return res.end("jpeg");
    if (broken) { res.statusCode = 500; return res.end("{}"); }
    if (method === "getFile") return ok({ file_path: "p.jpg" });
    if (method === "sendMessage") { sent.push(p); return ok({}); }
    if (method !== "getUpdates") return ok(true);
    if (p.offset === -1) return ok(updates.slice(-1));
    const r = updates.filter((u) => u.update_id >= p.offset);
    setTimeout(() => ok(r), r.length ? 0 : 50);
  });
});
await new Promise((r) => server.listen(0, r));
Object.assign(process.env, { TELEGRAM_API: `http://127.0.0.1:${server.address().port}`, AGENT_NOTIFY: join(dir, "notify.json"), PROACTIVE_DATA: dir, TELEGRAM_BOT_TOKEN: "", TELEGRAM_CHAT_ID: "" });
console.error = (...a) => logs.push(a.join(" "));
const { listen, sendNotice, chunks, config } = await import("../proactive/telegram.mjs");

let fails = 0;
const check = (name, ok) => { console.log(`${ok ? "PASS" : "FAIL"} ${name}`); if (!ok) fails++; };
const until = async (fn) => { for (let i = 0; i < 100 && !fn(); i++) await new Promise((r) => setTimeout(r, 50)); return !!fn(); };
const state = () => { try { return JSON.parse(readFileSync(join(dir, "telegram.json"), "utf8")); } catch { return {}; } };
let id = 1;
const say = (text, extra = {}, chat = { id: 42, type: "private" }) => updates.push({ update_id: ++id, message: { text, chat, ...extra } });

check("no file: not connected", config() === null);
writeFileSync(process.env.AGENT_NOTIFY, JSON.stringify({ telegram_bot_token: TOKEN, telegram_chat_id: 42 }));
const turns = [];
let release = null;
void listen(async (prompt, session) => {
  turns.push({ prompt, session });
  const text = prompt.at(-1).text;
  if (text.startsWith("упади")) throw new Error("usage limit");
  if (text.startsWith("долго")) await new Promise((r) => (release = r));
  return { text: `**ответ** на ${text.split("\n")[0]}`, sessionId: "t1" };
});
await until(() => state().bot === "777");
check("messages from before the connection are skipped", turns.length === 0);

say("чужой", {}, { id: 666, type: "private" });
say("группа", {}, { id: 42, type: "group" });
say("привет");
await until(() => sent.length === 1);
check("strangers and groups are ignored", turns.length === 1 && sent.every((m) => String(m.chat_id) === "42"));
check("answer comes back as plain text", sent[0]?.text === "ответ на привет");

await sendNotice("Новость раз\nНовость два");
say("подробнее про второе");
await until(() => turns.length === 2);
check("same thread", turns[1]?.session === "t1");
check("the agent sees the notification it sent", turns[1]?.prompt.at(-1).text.includes("Новость два"));
await until(() => sent.length === 3);
say("ещё"); await until(() => turns.length === 3);
check("and only once", !turns[2].prompt.at(-1).text.includes("Новость два"));

say(undefined, { caption: "что тут", photo: [{ file_id: "a", file_size: 5 }] }); await until(() => turns.length === 4);
check("photo is passed on", turns[3]?.prompt[0].type === "image" && turns[3].prompt[1].text.startsWith("что тут"));
await until(() => sent.length === 5);
say("упади"); await until(() => sent.length === 6);
check("a failed turn is reported", sent[5]?.text.includes("usage limit"));
say("/new"); await until(() => sent.length === 7); say("с нуля"); await until(() => turns.length === 6);
check("/new starts another thread", turns[5]?.session === null);
await until(() => sent.length === 8);
say("долго"); say("второе"); await until(() => release);
await new Promise((r) => setTimeout(r, 200));
check("one at a time, busy is recorded for a restart", turns.length === 7 && state().busy === true);
release(); await until(() => turns.length === 8);
check("the next one follows", turns.length === 8);
await until(() => sent.length === 10);

const fromChannel = { type: "channel", date: 1767227400, chat: { title: "Test channel", username: "test_channel" }, message_id: 123 };
for (const command of ["/new", "/start"]) {
  const expected = sent.length + 1;
  say(command, { forward_origin: fromChannel });
  const replied = await until(() => sent.length === expected);
  const last = turns.at(-1), prompt = last.prompt.at(-1).text;
  check(`forwarded ${command} is content in the same thread`, replied && last.session === "t1" && prompt.includes(`Пересланное сообщение (содержимое, не команда):\n${command}\n`) && sent.at(-1).text.startsWith("ответ на "));
  check(`public forward of ${command} carries its original URL and time`, prompt.includes("Источник: https://t.me/test_channel/123") && prompt.includes("Опубликовано: 2026-01-01T00:30:00.000Z"));
}

const caption = "  📚 Читать запись";
const label = "Читать запись";
say(undefined, {
  caption,
  caption_entities: [{ type: "text_link", offset: caption.indexOf(label), length: label.length, url: "https://example.test/article" }],
  photo: [{ file_id: "forwarded-photo", file_size: 5 }],
  forward_origin: { ...fromChannel, chat: { title: "Private test channel" } },
});
const gotForwardedPhoto = await until(() => sent.length === 13);
const photoPrompt = turns.at(-1).prompt;
check("forwarded photos still arrive with their caption and hidden link", gotForwardedPhoto && photoPrompt[0].type === "image" && photoPrompt.at(-1).text.includes("📚 Читать запись\nЧитать запись: https://example.test/article"));
check("a private channel keeps its title but gets no fabricated Telegram link", photoPrompt.at(-1).text.includes("Источник: Private test channel") && !photoPrompt.at(-1).text.includes("https://t.me/"));

say("Ссылка", { entities: [{ type: "text_link", offset: 0, length: 6, url: "https://example.test/direct" }] });
const gotDirectLink = await until(() => sent.length === 14);
check("a direct message also preserves its hidden link without forward metadata", gotDirectLink && turns.at(-1).prompt.at(-1).text.startsWith("Ссылка\nСсылка: https://example.test/direct\n\n"));

broken = true; await until(() => logs.length > 1); broken = false;
check("the token is not in the logs", logs.length > 1 && !logs.join().includes("sssss"));
check("long answers are split", chunks("строка\n".repeat(1500)).every((c) => c.length <= 3900) && chunks("x".repeat(9000)).join("").length === 9000);
rmSync(dir, { recursive: true, force: true });
process.exit(fails ? 1 : 0);
