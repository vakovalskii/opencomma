#!/usr/bin/env node
// OpenComma proactive: регулярные задачи пользователя (как Dots у OpenAI), которые сами ходят в его харнесс
// по ACP и ведут онтологию «всё про юзера» в /workspace/me (markdown + git, формат ontoship/gitmark).
//
//   node proactive.mjs daemon             планировщик: раз в минуту проверяет cron всех задач
//   node proactive.mjs list               задачи и последние запуски
//   node proactive.mjs add <id> "<cron>" "<prompt>"
//   node proactive.mjs run <id>           запустить сейчас
//   node proactive.mjs enable|disable <id>
//
// Состояние: $PROACTIVE_DATA/jobs.json (задачи) и runs/<id>/<ts>.md (ответы). Встроенные задачи —
// builtin-jobs.json, кладутся при первом запуске.
import { readFileSync, readdirSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { notify, channels } from "./notify.mjs";
import { listen } from "./telegram.mjs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import WebSocket from "ws";

const here = dirname(fileURLToPath(import.meta.url));
const DATA = process.env.PROACTIVE_DATA ?? "/data/proactive";
const USER = process.env.OPENCOMMA_USER ?? "me";
const ACP_URL = (process.env.ACP_URL_TEMPLATE ?? "ws://harness-{user}:4600").replace("{user}", USER);
const TOKEN_FILE = process.env.ACP_TOKEN_FILE ?? `/run/secrets/tokens/${USER}.token`;
// Один ход агента — не дольше 2 часов, даже если в env поставили больше.
const TURN_CAP_MS = 2 * 60 * 60_000;
const TURN_TIMEOUT_MS = Math.min(Number(process.env.TURN_TIMEOUT_MS ?? TURN_CAP_MS), TURN_CAP_MS);
const jobsFile = join(DATA, "jobs.json");

mkdirSync(join(DATA, "runs"), { recursive: true });
if (!existsSync(jobsFile)) writeFileSync(jobsFile, readFileSync(join(here, "builtin-jobs.json")));
const load = () => JSON.parse(readFileSync(jobsFile, "utf8"));
const save = (j) => writeFileSync(jobsFile, JSON.stringify(j, null, 2));

// Задачи, которые агент ставит себе сам: /workspace/.opencomma/schedule.json (агент пишет, демон читает, ro).
// [{ "id": "avito-watch", "title": "Цена на велосипед", "cron": "0 9,21 * * *", "prompt": "...", "notify": false }]
// Ограничения: до 10 задач, минута — одно число (не чаще раза в час), prompt до 4000 символов.
const AGENT_SCHEDULE = process.env.AGENT_SCHEDULE ?? "/workspace/.opencomma/schedule.json";
export function agentJobs() {
  let raw;
  try { raw = JSON.parse(readFileSync(AGENT_SCHEDULE, "utf8")); } catch { return []; }
  if (!Array.isArray(raw)) return [];
  return raw.filter((j) => j && /^[\w-]{1,48}$/.test(j.id ?? "") && typeof j.prompt === "string" && j.prompt.length <= 4000
      && typeof j.cron === "string" && j.cron.trim().split(/\s+/).length === 5 && /^\d{1,2}$/.test(j.cron.trim().split(/\s+/)[0]))
    .slice(0, 10)
    .map((j) => ({ id: `agent-${j.id}`, title: typeof j.title === "string" ? j.title.trim().slice(0, 60) : undefined, cron: j.cron, prompt: j.prompt, notify: !!j.notify, enabled: j.enabled !== false, agent: true }));
}
// Встроенные задачи обновляются с образом: текст, расписание по умолчанию и notify берём из builtin-jobs.json,
// включённость и история запусков остаются пользовательскими. Свои задачи пользователя не трогаем.
{
  const builtin = JSON.parse(readFileSync(join(here, "builtin-jobs.json"), "utf8"));
  const jobs = load();
  for (const b of builtin) {
    const j = jobs.find((x) => x.id === b.id);
    if (!j) jobs.push({ ...b, builtin: true });
    else Object.assign(j, { title: b.title, prompt: b.prompt, notify: b.notify, cron: b.cron, builtin: true });
  }
  save(jobs);
}

// Расписание — по часам человека, а не сервера: пояс пишет кокпит в client.json (web/lib/client-info.ts).
const CLIENT = process.env.CLIENT_INFO ?? "/workspace/.opencomma/client.json";
export function timezone() {
  for (const get of [() => JSON.parse(readFileSync(CLIENT, "utf8")).timezone, () => process.env.TZ]) {
    try { const tz = get(); if (tz) { new Intl.DateTimeFormat("en", { timeZone: tz }); return tz; } } catch {}
  }
  return "UTC";
}
// Кокпит видит только том планировщика, поэтому задачи агента и пояс кладём рядом с jobs.json.
const agentFile = join(DATA, "agent-jobs.json");
function publish() {
  const next = JSON.stringify({ timezone: timezone(), jobs: agentJobs() }, null, 2);
  let old = ""; try { old = readFileSync(agentFile, "utf8"); } catch {}
  if (next !== old) writeFileSync(agentFile, next);
}

// --- cron: "m h dom mon dow", поддержка *, */n, a-b, a,b ---
function field(spec, v, min) {
  return spec.split(",").some((part) => {
    const [range, stepS] = part.split("/");
    const step = Number(stepS ?? 1);
    let [a, b] = range === "*" ? [min, 99] : range.split("-").map(Number);
    if (b === undefined) b = stepS ? 99 : a;
    return v >= a && v <= b && (v - a) % step === 0;
  });
}
export function cronMatch(expr, d, tz = "UTC") {
  const [m, h, dom, mon, dow] = expr.trim().split(/\s+/);
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" })
    .formatToParts(d).map((x) => [x.type, Number(x.value)]));
  const day = new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay();
  return field(m, p.minute, 0) && field(h, p.hour, 0) && field(dom, p.day, 1)
    && field(mon, p.month, 1) && (field(dow, day, 0) || (day === 0 && field(dow, 7, 0)));
}

// --- ACP-клиент: initialize → session/new → session/prompt, собираем текст агента ---
// prompt — текст или блоки ACP; session — продолжить этот тред, а если его больше нет, начать новый.
export function acpTurn(prompt, { cwd = "/workspace", session = null } = {}) {
  return new Promise((resolve, reject) => {
    const token = readFileSync(TOKEN_FILE, "utf8").trim();
    const ws = new WebSocket(ACP_URL, { headers: { Authorization: `Bearer ${token}` } });
    let id = 0, text = "", fresh = true, messageId, sessionId;
    const pending = new Map();
    const call = (method, params) => new Promise((res, rej) => {
      const n = ++id;
      pending.set(n, { res, rej });
      ws.send(JSON.stringify({ jsonrpc: "2.0", id: n, method, params }));
    });
    const timer = setTimeout(() => { ws.close(); reject(new Error("turn timeout")); }, TURN_TIMEOUT_MS);
    ws.on("message", (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.id !== undefined && pending.has(msg.id)) {
        const p = pending.get(msg.id); pending.delete(msg.id);
        msg.error ? p.rej(new Error(msg.error.message)) : p.res(msg.result);
      } else if (msg.method === "session/update") {
        // Только основной тред (подагенты шлют свои куски) и только последняя реплика: это и есть ответ.
        if (msg.params?.sessionId !== sessionId) return;
        const u = msg.params?.update;
        if (u?.sessionUpdate === "tool_call") fresh = true;
        if (u?.sessionUpdate === "agent_message_chunk" && u.content?.type === "text") {
          if (u.messageId !== messageId) { fresh = true; messageId = u.messageId; } // новая реплика: прежняя была промежуточной
          text = fresh ? u.content.text : text + u.content.text;
          fresh = false;
        }
      } else if (msg.method === "session/request_permission" && msg.id !== undefined) {
        // Без человека: только то, что разрешено один раз и не «навсегда»; иначе отказ — агент спросит в инбоксе.
        const opts = msg.params?.options ?? [];
        const ok = opts.find((o) => o.kind === "allow_once");
        ws.send(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: { outcome: ok
          ? { outcome: "selected", optionId: ok.optionId } : { outcome: "cancelled" } } }));
      }
    });
    ws.on("error", (e) => { clearTimeout(timer); reject(e); });
    ws.on("close", () => { clearTimeout(timer); reject(new Error("connection closed")); });
    ws.on("open", async () => {
      try {
        await call("initialize", { protocolVersion: 1, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false } } });
        if (session) sessionId = await call("session/load", { sessionId: session, cwd, mcpServers: [] }).then(() => session, () => undefined);
        if (!sessionId) ({ sessionId } = await call("session/new", { cwd, mcpServers: [] }));
        const r = await call("session/prompt", { sessionId, prompt: typeof prompt === "string" ? [{ type: "text", text: prompt }] : prompt });
        clearTimeout(timer); ws.close();
        // Мост сам отличает ответ от промежуточных реплик; пустой ответ — это «сказать нечего». Без него — последняя реплика.
        resolve({ text: r?._meta?.["opencomma/answer"] ?? text, stopReason: r?.stopReason, sessionId });
      } catch (e) { clearTimeout(timer); ws.close(); reject(e); }
    });
  });
}

const PREAMBLE = readFileSync(join(here, "preamble.md"), "utf8");

// Встроенным задачам без работы модель не нужна: каждый пустой запуск тратит лимит человека. Сомневаемся — запускаем.
async function idle(job) {
  if (!job.builtin) return false;
  if (job.id === "bootstrap") return existsSync("/workspace/me/AGENTS.md"); // база есть, её чинит ночная curate
  if (job.id !== "sources") return false;
  if (existsSync("/workspace/sources/bitrix24")) return false; // вебхук задан у харнесса, отсюда виден только результат
  for (const d of ["chatgpt", "telegram"])
    try { if (readdirSync(`/workspace/inbox/${d}`).some((f) => f.endsWith(".json"))) return false; } catch {}
  try {
    const r = await fetch(`http://browser-${USER}:9223/json/list`, { signal: AbortSignal.timeout(5000) });
    return !(await r.json()).some((t) => /^https:\/\/web\.telegram\.org\//.test(t.url ?? ""));
  } catch { return true; } // браузера нет
}

async function runJob(job) {
  const started = new Date();
  console.log(`[proactive] run ${job.id}`);
  let out;
  try {
    const r = await acpTurn(`${PREAMBLE}\n\n# Задача «${job.id}»\n\n${job.prompt}`);
    out = { ok: true, ...r };
  } catch (e) { out = { ok: false, text: String(e.message ?? e) }; }
  // «Нового нет» человека не касается: ни в колокольчик приложения, ни в мессенджер. Свои задачи показываем всегда.
  const quiet = out.ok && (!out.text.trim() || /^[^\p{L}]*нового нет/iu.test(out.text));
  const show = out.ok && !quiet && (job.notify || !job.builtin);
  const dir = join(DATA, "runs", job.id);
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${started.toISOString().replace(/[:.]/g, "-")}.md`);
  writeFileSync(file, `# ${job.id} — ${started.toISOString()} — ${out.ok ? (show ? "ok · notify" : "ok") : "error"}\n\n${out.text}\n`);
  const jobs = load();
  const j = jobs.find((x) => x.id === job.id);
  if (j) { j.last = { at: started.toISOString(), ok: out.ok, file }; save(jobs); }
  else if (job.agent) { const f = join(DATA, "agent-last.json"); let m = {}; try { m = JSON.parse(readFileSync(f, "utf8")); } catch {} m[job.id] = { at: started.toISOString(), ok: out.ok, file }; writeFileSync(f, JSON.stringify(m, null, 2)); }
  // В мессенджер — задачи с notify: true (утренняя сводка, наблюдения) и любые ошибки.
  if (channels().length && ((job.notify && !quiet) || !out.ok))
    await notify(`OpenComma · ${job.title || job.id.replace(/^agent-/, "")}${out.ok ? "" : " · ошибка"}`, out.text.trim() || "(пусто)").catch(() => {});
  return out;
}

const [cmd, ...args] = process.argv.slice(2);
if (cmd === "notify-test") { console.log("каналы:", channels().join(", ") || "нет"); await notify("OpenComma · проверка", "Уведомления OpenComma работают."); process.exit(0); }
if (cmd === "daemon") {
  const running = new Set();
  let lastMinute = -1;
  setInterval(() => {
    const now = new Date();
    const minute = Math.floor(now.getTime() / 60_000);
    if (minute === lastMinute) return;
    lastMinute = minute;
    try { publish(); } catch (e) { console.error("[proactive] publish:", e.message); }
    const tz = timezone();
    for (const job of [...load(), ...agentJobs()]) {
      if (!job.enabled || running.has(job.id) || !cronMatch(job.cron, now, tz)) continue;
      running.add(job.id);
      idle(job).then((skip) => (skip ? console.log(`[proactive] skip ${job.id}: nothing to do`) : runJob(job))).finally(() => running.delete(job.id));
    }
  }, 10_000);
  void listen((prompt, session) => acpTurn(prompt, { session }), timezone);
  console.log(`[proactive] daemon for ${USER} -> ${ACP_URL}`);
} else if (cmd === "list") {
  for (const j of [...load(), ...agentJobs()]) console.log(`${j.enabled ? "on " : "off"} ${j.id.padEnd(16)} ${j.cron.padEnd(14)} ${j.last ? `${j.last.at} ${j.last.ok ? "ok" : "ERR"}` : "-"}`);
} else if (cmd === "add") {
  const [id, cron, prompt] = args;
  const jobs = load().filter((j) => j.id !== id);
  jobs.push({ id, cron, prompt, enabled: true });
  save(jobs);
} else if (cmd === "run") {
  const job = load().find((j) => j.id === args[0]);
  if (!job) { console.error("no such job"); process.exit(1); }
  const r = await runJob(job);
  console.log(r.text);
} else if (cmd === "enable" || cmd === "disable") {
  const jobs = load();
  const j = jobs.find((x) => x.id === args[0]);
  if (j) { j.enabled = cmd === "enable"; save(jobs); }
} else if (cmd) {
  console.error(`unknown command ${cmd}`); process.exit(1);
}
