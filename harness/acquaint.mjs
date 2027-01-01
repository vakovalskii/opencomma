#!/usr/bin/env node
// acquaint — знакомство с человеком по ходу дела. Что спросить и какими словами, решает агент;
// можно ли спрашивать сейчас, решает этот код: счёт дней и отказов модели не доверяем.
//   acquaint                 что уже известно, что ещё нет и можно ли сейчас спросить
//   acquaint ask <тема>      получить разрешение на один вопрос (запрос сразу записывается)
//   acquaint known <тема>    ответ известен: человек сказал сам, ответил или это уже есть в базе
//   acquaint skip <тема>     человек не захотел отвечать — больше не спрашивать
//   acquaint stop | resume   человек попросил не задавать вопросов | снова можно
// Сами ответы живут в /workspace/me, здесь только счётчики.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const FILE = process.env.ACQUAINT_FILE ?? "/workspace/.opencomma/acquaint.json";
const now = process.env.ACQUAINT_NOW ? Date.parse(process.env.ACQUAINT_NOW) : Date.now();
const HOUR = 3600_000, DAY = 24 * HOUR;
const FIRST_TALK = HOUR, FIRST_MAX = 3; // первый разговор: до трёх вопросов за час
const GAP = 20 * HOUR;                  // дальше не чаще раза в день
const REPEAT = 30 * DAY, TRIES = 2;     // без ответа — повторить через месяц, всего два раза
const MISSES = 2, PAUSE = 14 * DAY;     // два вопроса подряд без ответа — пауза

// По порядку пользы: каждая тема сразу меняет то, что агент делает сам.
const TOPICS = {
  name: "как обращаться",
  focus: "что сейчас занимает больше всего сил и какое дело можно снять с человека первым",
  interests: "за чем следить: темы, цены, события. Ответ — повод сразу поискать и поставить слежение",
  boundaries: "о чём писать первым, а о чём нет, и когда не беспокоить",
  sources: "где живут дела: Telegram, почта, Bitrix24, календарь. Спрашивай, когда без доступа упёрся",
  people: "кто важные люди. Спрашивай, когда человек сам кого-то упомянул, а кто это — неясно",
  goals: "чего хочется добиться в ближайшие месяцы",
};

let s = {};
try { s = JSON.parse(readFileSync(FILE, "utf8")) ?? {}; } catch {}
s.topics ??= {};
const save = () => {
  mkdirSync(dirname(FILE), { recursive: true });
  writeFileSync(`${FILE}.tmp`, JSON.stringify(s, null, 2));
  renameSync(`${FILE}.tmp`, FILE);
};
const ago = (iso) => now - Date.parse(iso);
const topic = (t) => s.topics[t] ?? {};
const closed = (t) => topic(t).state === "known" || topic(t).state === "skip";
const open = () => Object.keys(TOPICS).filter((t) => !closed(t) && (topic(t).asked ?? 0) < TRIES && !(topic(t).at && ago(topic(t).at) < REPEAT));

// Почему сейчас нельзя; null — можно.
function why() {
  if (s.off) return "человек просил не задавать вопросов";
  if (s.pausedAt && ago(s.pausedAt) < PAUSE) return "на последние вопросы человек не ответил, пауза две недели";
  if (!open().length) return "спрашивать больше не о чем";
  if (!s.firstAt) return null;
  if (ago(s.firstAt) < FIRST_TALK) return (s.count ?? 0) < FIRST_MAX ? null : "для первого разговора вопросов хватит";
  return ago(s.lastAt) < GAP ? "сегодня уже спрашивал" : null;
}
const no = (reason) => console.log(`НЕ СПРАШИВАЙ: ${reason}.`);

const [cmd = "status", t] = process.argv.slice(2);
if (["ask", "known", "skip"].includes(cmd) && !Object.hasOwn(TOPICS, t ?? "")) {
  console.error(`тема: ${Object.keys(TOPICS).join(", ")}`);
  process.exit(2);
}
if (cmd === "status") {
  const known = Object.keys(TOPICS).filter((x) => topic(x).state === "known");
  if (known.length) console.log(`Известно: ${known.join(", ")}`);
  const reason = why();
  if (reason) no(reason);
  else {
    console.log("Можно задать один вопрос. Темы:");
    for (const x of open()) console.log(`- ${x}: ${TOPICS[x]}`);
    // Модель охотно останавливается на списке, поэтому следующий шаг называем прямо здесь.
    console.log(`Дальше: человек в аварии, спешит или дело не вышло — промолчи. Иначе выбери тему (нет близкой к разговору — ${open()[0]}), запусти \`acquaint ask <тема>\` и закончи ответ на его просьбу этим вопросом, отдельной строкой.`);
  }
} else if (cmd === "ask") {
  // Прошлый вопрос остался без ответа — засчитываем молчание, два подряд дают паузу.
  if (s.pending && !closed(s.pending) && !(s.firstAt && ago(s.firstAt) < FIRST_TALK)) {
    s.misses = (s.misses ?? 0) + 1;
    s.pending = null;
    if (s.misses >= MISSES) { s.pausedAt = new Date(now).toISOString(); s.misses = 0; }
    save();
  }
  const reason = closed(t) ? "эта тема закрыта" : why() ?? (open().includes(t) ? null : "об этом уже спрашивал");
  if (reason) no(reason);
  else {
    const at = new Date(now).toISOString();
    s.topics[t] = { ...topic(t), asked: (topic(t).asked ?? 0) + 1, at };
    s.firstAt ??= at;
    s.lastAt = at;
    s.count = (s.count ?? 0) + 1;
    s.pending = t;
    save();
    console.log(`МОЖНО, один вопрос: ${TOPICS[t]}.`);
  }
} else if (cmd === "known" || cmd === "skip") {
  s.topics[t] = { ...topic(t), state: cmd };
  if (cmd === "known") { s.misses = 0; delete s.pausedAt; }
  else if (s.pending === t) s.misses = (s.misses ?? 0) + 1;
  if (s.misses >= MISSES) { s.pausedAt = new Date(now).toISOString(); s.misses = 0; }
  if (s.pending === t) s.pending = null;
  save();
  console.log("✓");
} else if (cmd === "stop") { s.off = true; save(); console.log("✓ вопросов больше не будет"); }
else if (cmd === "resume") { s.off = false; delete s.pausedAt; s.misses = 0; save(); console.log("✓ вопросы снова можно"); }
else { console.error("acquaint [status] | ask|known|skip <тема> | stop | resume"); process.exit(2); }
