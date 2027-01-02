// Pictures for the READMEs (docs/images/<lang>-<name>.webp): the real web UI on top of a fake Codex, a fake gost
// and an invented person, so nothing personal can get into the repository. No server, model or Docker needed.
// Run: npm ci --prefix web && npm i --no-save puppeteer-core && node tests/screenshots.mjs   (needs Chrome and python3; LANGS=en NAMES=jobs narrows it)
import { spawn, execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import puppeteer from "puppeteer-core";
import { people } from "./screenshots-data.mjs";

const repo = path.resolve(import.meta.dirname, "..");
const { WebSocketServer } = createRequire(`${repo}/web/`)("ws");
const out = path.join(repo, "docs/images");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "opencomma-shots-"));
const [WEB, CODEX, GOST] = [3181, 3182, 3183];
const site = `http://127.0.0.1:${WEB}`; // not localhost: server.ts lets sign-in through only from edge or 127.0.0.1
const pass = "demo-password-not-a-secret";
const NOW = Date.parse("2027-01-14T18:42:00Z"); // the page lives on this clock, so the dates never change
const langs = (process.env.LANGS ?? "en,ru").split(",");
const only = process.env.NAMES?.split(",");
const DIALOG = ".fixed.inset-0.z-40 > div";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };

// Files of each invented person: the workspace, the scheduler's volume and the harness token.
for (const lang of langs) {
  const p = people[lang];
  const me = `${tmp}/ws/${lang}/me`;
  for (const [f, text] of Object.entries(p.files)) write(`${tmp}/ws/${lang}/${f}`, text);
  const ontoship = (...a) => execFileSync("python3", [`${repo}/harness/skills/ontoship/ontoship.py`, ...a], { cwd: me, env: { ...process.env, ONTOSHIP_ROOT: me }, stdio: "pipe" });
  execFileSync("git", ["init", "-q"], { cwd: me });
  ontoship("init");
  ontoship("toc", "--write");
  ontoship("map", "-o", `${me}/docs/docs-map.html`);
  const root = `${tmp}/proactive/${p.user}`;
  const builtin = JSON.parse(fs.readFileSync(`${repo}/proactive/builtin-jobs.json`, "utf8")).map((j) => ({ ...j, builtin: true }));
  write(`${root}/jobs.json`, JSON.stringify(builtin));
  write(`${root}/agent-jobs.json`, JSON.stringify({ timezone: p.timezone, jobs: p.jobs.map((j) => ({ enabled: true, agent: true, ...j })) }));
  // Kept aside until the "first start" pictures are taken: on day one there is no news yet.
  for (const [job, at, text] of p.runs) write(`${root}/later/${job}/${at.replace(/[:.]/g, "-")}.md`, `# ${job} — ${at} — ${text ? "ok · notify" : "ok"}\n\n${text}\n`);
  write(`${tmp}/tokens/${p.user}.token`, `demo-${lang}`);
}

// Fake Codex app-server: answers only what the UI asks for while it is being photographed.
new WebSocketServer({ port: CODEX }).on("connection", (ws, req) => {
  const lang = langs.find((l) => (req.headers.authorization ?? "").endsWith(`demo-${l}`));
  const p = people[lang];
  let fresh = false; // "first start" pictures: no chats, nobody has been asked anything
  const real = (f) => f.replace(/^\/workspace/, `${tmp}/ws/${lang}`);
  ws.on("message", (raw) => {
    const q = JSON.parse(raw);
    if (q.id === undefined) return;
    const a = q.params ?? {};
    fresh = fs.existsSync(`${tmp}/fresh`);
    const turns = [{ id: "turn-1", status: "completed", items: p.chat }];
    const threads = fresh ? [] : p.threads.map(([name, hours], i) => ({ id: `chat-${i}`, preview: name, name, createdAt: NOW / 1000 - hours * 3600, updatedAt: NOW / 1000 - hours * 3600 }));
    const answer = {
      initialize: () => ({}),
      "thread/list": () => ({ data: threads, nextCursor: null }),
      "thread/resume": () => ({ thread: { ...threads.find((t) => t.id === a.threadId), cwd: "/workspace", turns: [] }, model: "gpt-6.3-astra", modelProvider: "openai", cwd: "/workspace", reasoningEffort: "high" }),
      "thread/turns/list": () => ({ data: turns, nextCursor: null }),
      "model/list": () => ({ data: [{ id: "m", model: "gpt-6.3-astra", displayName: "GPT-6.3-Astra", isDefault: true, defaultReasoningEffort: "high", supportedReasoningEfforts: ["medium", "high", "ultra"].map((reasoningEffort) => ({ reasoningEffort, description: "" })) }] }),
      "config/read": () => ({ config: { model: "gpt-6.3-astra", model_reasoning_effort: "high", approval_policy: "never", sandbox_mode: "danger-full-access", web_search: "live", developer_instructions: p.instructions } }),
      "account/read": () => ({ account: fresh ? null : { type: "chatgpt", email: `${p.user}@example.com`, planType: "plus" } }),
      "account/rateLimits/read": () => (fresh ? {} : { rateLimits: { limitId: "codex", planType: "plus", primary: { usedPercent: 23, windowDurationMins: 10080, resetsAt: NOW / 1000 + 4.2 * 86400 } } }),
      "account/login/start": () => ({ loginId: "demo", verificationUrl: "https://auth.openai.com/codex/device", userCode: "DEMO-12345" }),
      "fs/readFile": () => ({ dataBase64: fs.readFileSync(real(a.path)).toString("base64") }),
      "fs/readDirectory": () => fresh ? { entries: [] } : ({ entries: fs.readdirSync(real(a.path), { withFileTypes: true }).map((e) => ({ fileName: e.name, isDirectory: e.isDirectory(), isFile: e.isFile() })) }),
      "fs/createDirectory": () => ({}),
      "fs/writeFile": () => ({}),
      "skills/list": () => ({ data: [] }),
    }[q.method];
    try {
      if (!answer) throw new Error(`demo: ${q.method}`);
      ws.send(JSON.stringify({ id: q.id, result: answer() }));
    } catch (e) {
      ws.send(JSON.stringify({ id: q.id, error: { code: -1, message: e.message } }));
    }
  });
});

// Fake gost API: two proxies for the model and one for the browser. 203.0.113.0/24 is reserved for documentation.
const node = (name, addr, auth) => ({ name, addr, connector: { type: "http", ...(auth ? { auth: { username: "opencomma", password: "x" } } : {}) } });
createServer((req, res) => {
  const nodes = req.url.includes("residential") ? [node("home", "home-proxy.example.com:3128", true)] : [node("main", "203.0.113.24:3128", true), node("backup", "203.0.113.87:3128", true)];
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify({ data: { hops: [{ name: "hop-0", nodes }] } }));
}).listen(GOST);

const env = {
  ...process.env, NODE_ENV: "production", PORT: String(WEB), AUTH_DB: `${tmp}/auth.db`, BETTER_AUTH_SECRET: "screenshots-only-not-a-secret-0000", PUBLIC_URL: site,
  TOKENS_DIR: `${tmp}/tokens`, CODEX_HOST_TEMPLATE: `localhost:${CODEX}`, PROACTIVE_ROOT: `${tmp}/proactive`, GOST_API: `http://localhost:${GOST}/api`, ADMIN_USERS: langs.map((l) => people[l].user).join(","),
};
const run = (...a) => execFileSync("npx", a, { cwd: `${repo}/web`, env, stdio: "pipe" });
for (const l of langs) run("tsx", "scripts/create-user.ts", `${people[l].user}@example.com`, pass);
if (!process.env.NOBUILD) run("next", "build");
const web = spawn("npx", ["tsx", "server.ts"], { cwd: `${repo}/web`, env, stdio: ["ignore", fs.openSync(`${tmp}/web.log`, "w"), "inherit"], detached: true });

const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true });
let failed = 0;
try {
  for (let i = 0; ; i++) {
    if (await fetch(`${site}/login`).then((r) => r.ok, () => false)) break;
    if (i > 60) throw new Error(`web did not start, see ${tmp}/web.log`);
    await sleep(500);
  }
  for (const lang of langs) {
    const p = people[lang];
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    page.on("pageerror", (e) => { failed++; console.error(`page error: ${e.message}`); });
    await page.emulateTimezone(p.timezone);
    await page.evaluateOnNewDocument((now, lang) => {
      try { localStorage.setItem("paddock.lang", JSON.stringify(lang)); } catch {} // the memory map is a sandboxed frame without storage
      const shift = now - Date.now();
      const Real = Date;
      globalThis.Date = class extends Real {
        constructor(...a) { a.length ? super(...a) : super(Real.now() + shift); }
        static now() { return Real.now() + shift; }
      };
    }, NOW, lang);
    const desktop = () => page.setViewport({ width: 1280, height: 880, deviceScaleFactor: 2 });
    const phone = () => page.setViewport({ width: 390, height: 780, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const shot = async (name, selector) => {
      if (only && !only.includes(name)) return;
      await sleep(700);
      await (selector ? await page.$(selector) : page).screenshot({ path: `${out}/${lang}-${name}.webp`, type: "webp", quality: 82 });
      console.log(`${lang}-${name}.webp`);
    };
    const open = async (url = "/") => { await page.goto(site + url, { waitUntil: "networkidle2" }); await page.waitForSelector("[data-side-toggle]"); await sleep(1200); };
    const nav = async (k) => { await page.click(`[data-nav="${k}"]`); await sleep(900); };
    const graph = async () => { // Memory opens on the file tree, the picture shows the graph
      await sleep(1500);
      const frame = page.frames().find((f) => f.parentFrame());
      await frame.evaluate(() => [...document.querySelectorAll("*")].findLast((e) => e.textContent.trim() === "Граф").click());
      await sleep(3000);
    };
    const settings = async (n) => {
      await open();
      await page.evaluate(() => [...document.querySelectorAll("button[title]")].find((b) => ["Settings", "Настройки"].includes(b.title)).click());
      await page.waitForSelector(".fixed.inset-0.z-40");
      await page.evaluate((n) => document.querySelectorAll(".fixed.inset-0.z-40 button.-mb-px")[n].click(), n);
      await sleep(500);
    };

    // 1. First start: sign in, connect the model, say hello.
    fs.writeFileSync(`${tmp}/fresh`, "");
    await desktop();
    await page.goto(`${site}/login`, { waitUntil: "networkidle2" });
    await page.waitForSelector("input[name=email]");
    await page.type("input[name=email]", `${p.user}@example.com`);
    await page.type("input[name=password]", pass);
    await shot("login");
    await page.click("form button");
    await page.waitForSelector("[data-side-toggle]").catch(async () => { throw new Error(`sign-in: ${await page.$eval("form", (f) => f.innerText)}`); });
    await settings(0);
    await page.evaluate(() => [...document.querySelectorAll(".fixed.inset-0.z-40 section")][1].querySelector("button").click());
    await shot("model", DIALOG);
    await open();
    await shot("welcome");

    // 2. Everyday work.
    fs.unlinkSync(`${tmp}/fresh`);
    fs.renameSync(`${tmp}/proactive/${p.user}/later`, `${tmp}/proactive/${p.user}/runs`);
    await open("/?chat=chat-0");
    await shot("chat");
    await open();
    await nav("notifications"); await shot("news");
    await nav("jobs"); await shot("jobs");
    await nav("connectors"); await shot("connections");
    await nav("space"); await graph(); await shot("memory");

    // 3. Settings: Codex, proxies, password and 2FA.
    await settings(3); await shot("settings-codex", DIALOG);
    await settings(4); await shot("settings-proxy", DIALOG);
    await settings(5); await shot("settings-2fa", DIALOG);

    // 4. Phone.
    await phone();
    await open("/?chat=chat-0"); await shot("phone-chat");
    await page.click("[data-bell]"); await shot("phone-news");
    await ctx.close();
  }
} finally {
  await browser.close();
  process.kill(-web.pid);
  console.log(`temporary files: ${tmp}`);
}
process.exit(failed ? 1 : 0);
