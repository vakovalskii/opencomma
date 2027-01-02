import { randomUUID } from "node:crypto";
import { closeSync, constants, fstatSync, mkdirSync, openSync, readFileSync, readdirSync, readSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const e = process.env;
const proposalFile = e.CALENDAR_PROPOSAL_FILE ?? "/workspace/.opencomma/calendar-proposal.json";
const pendingDir = join(e.PROACTIVE_DATA ?? "/data/proactive", "calendar");
const ttl = 15 * 60_000;
const lifetime = 24 * 60 * 60_000;
const entriesUrl = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(e.GOOGLE_CALENDAR_ID ?? "")}/events`;

// A bot configured from the agent's workspace is not an approval channel.
export const calendarEnabled = Boolean(e.TELEGRAM_BOT_TOKEN && e.TELEGRAM_CHAT_ID && e.GOOGLE_CALENDAR_ID &&
  e.GOOGLE_CALENDAR_CLIENT_ID && e.GOOGLE_CALENDAR_CLIENT_SECRET && e.GOOGLE_CALENDAR_REFRESH_TOKEN);

export function calendarRequest(timeZone) {
  const id = randomUUID().replaceAll("-", "");
  return { id, timeZone, text: [
    `Google Calendar подключён. Сейчас ${new Date().toISOString()}, часовой пояс пользователя: ${timeZone}.`,
    "Только если пользователь явно попросил создать событие или напоминание, подготовь одно предложение. Если название, дата или время неоднозначны, уточни. Если длительность не указана, предложи 30 минут.",
    `Запиши в ${proposalFile} ровно JSON {"id":"${id}","title":"…","start":"…","end":"…"}. Укажи start и end в RFC3339 с секундами и явным смещением или Z.`,
    "Календарь изменится только после подтверждения пользователем в Telegram. Не говори, что событие уже создано.",
  ].join("\n") };
}

function instant(value) {
  if (typeof value !== "string") return NaN;
  const local = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:Z|[+-]\d\d:\d\d)$/.exec(value)?.[1];
  if (!local) return NaN;
  const wall = new Date(`${local}Z`).toJSON();
  return wall?.slice(0, 19) === local ? Date.parse(value) : NaN;
}

function readProposal(id, now) {
  let fd;
  try {
    fd = openSync(proposalFile, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    if (!fstatSync(fd).isFile()) return null;
    const bytes = Buffer.alloc(2049);
    const size = readSync(fd, bytes);
    if (size === bytes.length) return null;
    const proposal = JSON.parse(bytes.toString("utf8", 0, size));
    if (proposal?.id !== id || typeof proposal.title !== "string" || /[\p{Cc}\p{Bidi_Control}]/u.test(proposal.title)) return null;
    const title = proposal.title.trim(), start = instant(proposal.start), end = instant(proposal.end);
    if (!title || title.length > 180 || !(start > now && end > start)) return null;
    return { title, start: new Date(start).toISOString(), end: new Date(end).toISOString() };
  } catch (error) {
    if (["ENOENT", "ELOOP"].includes(error.code) || error instanceof SyntaxError) return null;
    throw error;
  } finally { if (fd !== undefined) closeSync(fd); }
}

function put(path, data) {
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, JSON.stringify(data), { mode: 0o600 });
  renameSync(tmp, path);
}

function send(c, api, text, extras = {}) {
  return api(c.token, "sendMessage", { chat_id: c.chat, text, disable_web_page_preview: true, ...extras });
}

export async function offerCalendar(c, api, request) {
  const now = Date.now();
  const proposal = readProposal(request.id, now);
  if (!proposal) return;
  mkdirSync(pendingDir, { recursive: true, mode: 0o700 });
  for (const name of readdirSync(pendingDir)) {
    const path = join(pendingDir, name);
    if (/^[0-9a-f]{32}\.json$/.test(name) && now - statSync(path).mtimeMs > lifetime) unlinkSync(path);
  }
  const fmt = new Intl.DateTimeFormat("ru-RU", { dateStyle: "short", timeStyle: "short", timeZone: request.timeZone });
  const range = `${fmt.format(new Date(proposal.start))} — ${fmt.format(new Date(proposal.end))} (${request.timeZone})`;
  const msg = await send(c, api, `Добавить в Google Calendar (${e.GOOGLE_CALENDAR_ID})?\n${proposal.title}\n${range}`, {
    reply_markup: { inline_keyboard: [[{ text: "Создать", callback_data: `cal:y:${request.id}` }, { text: "Отмена", callback_data: `cal:n:${request.id}` }]] },
  });
  put(join(pendingDir, `${request.id}.json`), {
    ...proposal, created: Date.now(), chat: String(c.chat), bot: c.token.split(":")[0], message: msg.message_id, calendar: e.GOOGLE_CALENDAR_ID, status: "pending",
  });
}

async function google(url, options = {}) {
  return fetch(url, { ...options, redirect: "error", signal: AbortSignal.timeout(10_000) });
}

async function createEvent(id, event) {
  const token = await google("https://oauth2.googleapis.com/token", { method: "POST", body: new URLSearchParams({
    client_id: e.GOOGLE_CALENDAR_CLIENT_ID,
    client_secret: e.GOOGLE_CALENDAR_CLIENT_SECRET,
    refresh_token: e.GOOGLE_CALENDAR_REFRESH_TOKEN,
    grant_type: "refresh_token",
  }) });
  if (!token.ok) throw new Error("Google Calendar authorization failed");
  const { access_token } = await token.json();
  if (!access_token) throw new Error("Google Calendar did not return an access token");
  const headers = { authorization: `Bearer ${access_token}`, "content-type": "application/json" };
  let res = await google(entriesUrl, {
    method: "POST", headers, body: JSON.stringify({ id, summary: event.title, start: { dateTime: event.start }, end: { dateTime: event.end } }),
  });
  // The write may have succeeded before the previous request lost its response.
  const exists = res.status === 409;
  if (exists) res = await google(`${entriesUrl}/${id}`, { headers });
  if (!res.ok) throw new Error("Google Calendar rejected the event");
  const saved = await res.json();
  if (exists && (saved.status === "cancelled" || saved.summary !== event.title ||
    Date.parse(saved.start?.dateTime) !== Date.parse(event.start) || Date.parse(saved.end?.dateTime) !== Date.parse(event.end))) throw new Error("Calendar event does not match the approval");
  return saved.htmlLink;
}

export async function calendarCallback(c, api, query) {
  if (query.message?.chat?.type !== "private" || String(query.message.chat.id) !== String(c.chat) || String(query.from?.id) !== String(c.chat)) return;
  const match = /^cal:([yn]):([0-9a-f]{32})$/.exec(query.data ?? "");
  if (!match) return;
  const [, choice, id] = match;
  const path = join(pendingDir, `${id}.json`);
  const answer = (text) => api(c.token, "answerCallbackQuery", { callback_query_id: query.id, text });
  let event;
  try { event = JSON.parse(readFileSync(path, "utf8")); }
  catch (error) { if (error.code !== "ENOENT") throw error; }
  const now = Date.now();
  if (!event || event.chat !== String(c.chat) || event.bot !== c.token.split(":")[0] || event.message !== query.message.message_id ||
    event.calendar !== e.GOOGLE_CALENDAR_ID || event.status !== "pending" || now - event.created >= ttl || Date.parse(event.start) <= now) {
    return answer("Подтверждение уже обработано или истекло.");
  }
  const clear = () => api(c.token, "editMessageReplyMarkup", { chat_id: c.chat, message_id: event.message, reply_markup: { inline_keyboard: [] } }).catch(() => {});
  if (choice === "n") {
    put(path, { ...event, status: "cancelled" });
    await answer("Отменено. Событие не создано.");
    return clear();
  }
  await answer("Создаю событие…");
  let link;
  try { link = await createEvent(id, event); }
  catch { return send(c, api, "Google Calendar не подтвердил запись. Проверьте подключение и при необходимости нажмите «Создать» ещё раз."); }
  put(path, { ...event, status: "done" });
  await clear();
  return send(c, api, `Записано в Google Calendar: ${event.title}${/^https:\/\/(?:www\.google\.com\/calendar\/|calendar\.google\.com\/)/.test(link ?? "") ? `\n${link}` : ""}`);
}
