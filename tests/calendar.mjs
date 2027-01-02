// Calendar through the actual Telegram listener, with both external APIs replaced.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const dir = mkdtempSync(join(tmpdir(), "opencomma-calendar-"));
const proposalPath = join(dir, "proposal.json");
const telegramState = join(dir, "telegram.json");
const chat = { id: 42, type: "private" };
const year = new Date().getUTCFullYear() + 1;
const proposal = { title: "Project review", start: `${year}-07-04T10:30:00-04:00`, end: `${year}-07-04T11:00:00-04:00` };
Object.assign(process.env, {
  PROACTIVE_DATA: dir, CALENDAR_PROPOSAL_FILE: proposalPath, TELEGRAM_API: "https://telegram.invalid",
  TELEGRAM_BOT_TOKEN: "777:fake-telegram", TELEGRAM_CHAT_ID: "42", GOOGLE_CALENDAR_ID: "test@example.invalid",
  GOOGLE_CALENDAR_CLIENT_ID: "fixture-client", GOOGLE_CALENDAR_CLIENT_SECRET: "fixture-secret", GOOGLE_CALENDAR_REFRESH_TOKEN: "fixture-refresh",
});
writeFileSync(telegramState, JSON.stringify({ bot: "777", offset: 1 }));

let updateId = 0, pending, loseResponse = true;
const updates = [], sent = [], answers = [], requests = [], writes = [], events = new Map();
const { listen } = await import("../proactive/telegram.mjs");
const enqueue = (fields) => { updates.push({ ...fields, update_id: ++updateId }); pending?.(); };
const telegram = (result) => Response.json({ ok: true, result });
globalThis.fetch = async (target, options) => {
  const url = new URL(target);
  if (url.hostname === "telegram.invalid") {
    const method = url.pathname.split("/").at(-1);
    const body = JSON.parse(options.body);
    if (method === "getUpdates") {
      assert.deepEqual(body.allowed_updates, ["message", "callback_query"]);
      if (!updates.some((u) => u.update_id >= body.offset)) await new Promise((resume) => { pending = resume; });
      pending = null;
      return telegram(updates.filter((u) => u.update_id >= body.offset));
    }
    if (method === "sendMessage") { sent.push(body); return telegram({ message_id: sent.length }); }
    if (method === "answerCallbackQuery") answers.push(body);
    return telegram(true);
  }
  requests.push(url.hostname);
  if (url.origin === "https://oauth2.googleapis.com") {
    assert.equal(options.body.get("grant_type"), "refresh_token");
    assert.equal(options.body.get("refresh_token"), "fixture-refresh");
    assert.equal(options.redirect, "error");
    return Response.json({ access_token: "fixture-access" });
  }
  assert.equal(url.origin, "https://www.googleapis.com");
  assert.match(url.pathname, /^\/calendar\/v3\/calendars\/test%40example.invalid\/events/);
  assert.equal(options.headers.authorization, "Bearer fixture-access");
  if (options.method !== "POST") return Response.json(events.get(url.pathname.split("/").at(-1)));
  const event = JSON.parse(options.body);
  writes.push(event);
  if (events.has(event.id)) return Response.json({}, { status: 409 });
  events.set(event.id, { ...event, htmlLink: "https://www.google.com/calendar/event?eid=test" });
  if (loseResponse) { loseResponse = false; throw new TypeError("simulated lost response after write"); }
  return Response.json(events.get(event.id));
};

const until = async (predicate) => {
  for (let retry = 0; retry < 200; retry++) {
    if (predicate()) return;
    await delay(10);
  }
  assert.fail("Telegram listener did not produce the expected result");
};
const say = (text, extra = {}) => enqueue({ message: { text, chat, ...extra } });
const previewCount = () => sent.filter((msg) => msg.reply_markup).length;
const buttons = (messageId) => sent[messageId - 1].reply_markup.inline_keyboard[0].map((btn) => btn.callback_data);
const click = (messageId, data, actor = chat.id) => enqueue({ callback_query: { id: String(updateId), data, from: { id: actor }, message: { chat, message_id: messageId } } });
let prev;
void listen(async (prompt) => {
  const text = prompt.filter((part) => part.type === "text").map((part) => part.text).join("\n\n");
  if (text.startsWith("forwarded")) {
    assert.doesNotMatch(text, /calendar-proposal|Google Calendar подключён/);
    return { text: "Это форвард", sessionId: "t1" };
  }
  const [, id] = /"id":"([0-9a-f]{32})"/.exec(text);
  assert.match(text, /America\/New_York/);
  assert.doesNotMatch(text, /fixture-(refresh|secret|access)/);
  const payload = { ...proposal, id };
  if (text.startsWith("stale")) payload.id = prev;
  if (text.startsWith("invalid")) payload.start = `${year}-02-30T10:30:00-05:00`;
  writeFileSync(proposalPath, JSON.stringify(payload));
  prev = id;
  return { text: "Предложение", sessionId: "t1" };
}, () => "America/New_York");

try {
  say("Добавь встречу");
  await until(() => previewCount() === 1);
  const messageId = sent.length;
  assert.match(sent.at(-1).text, /Project review.*10:30.*11:00.*America\/New_York/s);
  assert.equal(requests.length, 0);
  const [yes] = buttons(messageId);
  click(messageId, yes, 99);
  click(messageId + 999, yes);
  await until(() => answers.length === 1);
  assert.equal(requests.length, 0);
  console.log("PASS: preview uses the user's time zone; no Google requests before owner confirmation");

  writeFileSync(proposalPath, JSON.stringify({ title: "Changed after preview" }));
  click(messageId, yes);
  await until(() => sent.at(-1)?.text.startsWith("Google Calendar не подтвердил"));
  click(messageId, yes);
  await until(() => sent.at(-1)?.text.includes("calendar/event?eid=test"));
  assert.equal(events.size, 1);
  assert.deepEqual(writes[0], { id: yes.split(":").at(-1), summary: "Project review", start: { dateTime: `${year}-07-04T14:30:00.000Z` }, end: { dateTime: `${year}-07-04T15:00:00.000Z` } });
  assert.deepEqual(writes[1], writes[0]);
  const completed = requests.length;
  const lastAnswer = answers.length;
  click(messageId, yes);
  await until(() => answers.length > lastAnswer);
  assert.equal(requests.length, completed);
  console.log("PASS: confirmed values are pinned; lost response and repeated approvals do not duplicate events");

  say("Отмени предложение");
  await until(() => previewCount() === 2);
  const cancelledId = sent.length, [replay, no] = buttons(cancelledId);
  click(cancelledId, no);
  await until(() => answers.at(-1)?.text.startsWith("Отменено"));
  click(cancelledId, replay);
  await until(() => answers.at(-1)?.text.includes("уже обработано"));
  assert.equal(requests.length, completed);
  console.log("PASS: cancellation cannot be replayed as approval");

  say("Предложение, которое протухнет");
  await until(() => previewCount() === 3);
  const expiredMessage = sent.length, [expiredYes] = buttons(expiredMessage);
  const snapshot = join(dir, "calendar", `${expiredYes.split(":").at(-1)}.json`);
  const record = JSON.parse(readFileSync(snapshot, "utf8"));
  writeFileSync(snapshot, JSON.stringify({ ...record, created: Date.now() - 16 * 60_000 }));
  const before = answers.length;
  click(expiredMessage, expiredYes);
  await until(() => answers.length > before);
  assert.match(answers.at(-1).text, /истекло/);
  assert.equal(requests.length, completed);
  console.log("PASS: expired approvals do not call Google");

  for (const [text, extra] of [["stale"], ["invalid"], ["forwarded", { forward_origin: { type: "hidden_user" } }]]) {
    const next = sent.length + 1;
    say(text, extra);
    await until(() => sent.length >= next && !JSON.parse(readFileSync(telegramState, "utf8")).busy);
    assert.equal(sent[next - 1].text, text === "forwarded" ? "Это форвард" : "Предложение");
    assert.equal(previewCount(), 3);
  }
  console.log("PASS: stale proposals, invalid dates and forwards do not create confirmation buttons");
} finally { rmSync(dir, { recursive: true, force: true }); }
