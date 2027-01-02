// HTML, PPTX and PDF made by the agent open in the chat: the real web UI on a fake Codex, no server or model needed.
// Run: npm ci --prefix web && npm i --no-save puppeteer-core && node tests/preview.mjs [folder for screenshots]   (needs Chrome; NOBUILD=1 reuses web/.next)
import { spawn, execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import puppeteer from "puppeteer-core";

const repo = path.resolve(import.meta.dirname, "..");
const { WebSocketServer } = createRequire(`${repo}/web/`)("ws");
const shots = process.argv[2];
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "opencomma-preview-"));
const [WEB, CODEX] = [3191, 3192];
const site = `http://127.0.0.1:${WEB}`;
const pass = "demo-password-not-a-secret";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const b64 = (s) => Buffer.from(s).toString("base64");
const picture = (n) => fs.readFileSync(`${repo}/docs/images/en-${["chat", "news", "jobs"][n]}.webp`).toString("base64");
const files = {
  "/workspace/deck/index.html": b64(`<!DOCTYPE html><html><head><link rel="stylesheet" href="style.css"><script src="./app.js" defer></script></head><body>
<h1>Plan</h1><a id="jump" href="#s2">next</a><img id="pic" src="img/one.png"><p id="out"></p><div style="height:3000px"></div><h2 id="s2">Second</h2></body></html>`),
  "/workspace/deck/style.css": b64("h1{color:rgb(1, 2, 3)}body{background:url('img/one.png')}"),
  "/workspace/deck/app.js": b64(`localStorage.setItem("slide","2");let parentSeen="no";try{parent.document.body;parentSeen="yes"}catch{}
document.getElementById("out").textContent="js "+localStorage.getItem("slide")+" parent "+parentSeen+" cookie "+(()=>{try{return document.cookie||"empty"}catch{return"blocked"}})()`),
  "/workspace/deck/img/one.png": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "/workspace/deck/plan.pptx": b64("not read by the viewer"),
  "/tmp/p/1.jpg": picture(0), "/tmp/p/2.jpg": picture(1), "/tmp/p/3.jpg": picture(2),
};
const answer = `Done: [Page](/workspace/deck/index.html), [Slides](/workspace/deck/plan.pptx), [Broken](/workspace/deck/broken.pptx).

Also at \`/workspace/deck/report.pdf\`, run \`npm test\`.`;

const execs = [];
new WebSocketServer({ port: CODEX }).on("connection", (ws) => ws.on("message", (raw) => {
  const q = JSON.parse(raw);
  if (q.id === undefined) return;
  const a = q.params ?? {};
  const thread = { id: "chat-0", preview: "Deck", name: "Deck", createdAt: Date.now() / 1000, updatedAt: Date.now() / 1000 };
  const reply = {
    initialize: () => ({}),
    "thread/list": () => ({ data: [thread], nextCursor: null }),
    "thread/resume": () => ({ thread: { ...thread, cwd: "/workspace", turns: [] }, model: "m", modelProvider: "openai", cwd: "/workspace", reasoningEffort: "high" }),
    "thread/turns/list": () => ({ data: [{ id: "t", status: "completed", items: [
      { type: "userMessage", id: "u", content: [{ type: "text", text: "Make a deck" }] }, { type: "agentMessage", id: "a", text: answer },
    ] }], nextCursor: null }),
    "model/list": () => ({ data: [] }),
    "config/read": () => ({ config: {} }),
    "account/read": () => ({ account: { type: "chatgpt", email: "test@example.com", planType: "plus" } }),
    "account/rateLimits/read": () => ({}),
    "fs/readFile": () => { if (!files[a.path]) throw new Error(`no file ${a.path}`); return { dataBase64: files[a.path] }; },
    "fs/readDirectory": () => ({ entries: [] }),
    "fs/createDirectory": () => ({}), "fs/writeFile": () => ({}), "skills/list": () => ({ data: [] }),
    "command/exec": () => {
      if (a.command[0] !== "file-preview") return { exitCode: 0, stdout: "", stderr: "" };
      execs.push(a);
      return a.command[1].includes("broken") ? { exitCode: 1, stdout: "", stderr: "LibreOffice could not open the file\n" }
        : { exitCode: 0, stdout: JSON.stringify({ pages: ["/tmp/p/1.jpg", "/tmp/p/2.jpg", "/tmp/p/3.jpg"], total: 3 }), stderr: "" };
    },
  }[q.method];
  try {
    if (!reply) throw new Error(`demo: ${q.method}`);
    ws.send(JSON.stringify({ id: q.id, result: reply() }));
  } catch (e) { ws.send(JSON.stringify({ id: q.id, error: { code: -1, message: e.message } })); }
}));

fs.mkdirSync(`${tmp}/tokens`);
fs.writeFileSync(`${tmp}/tokens/test.token`, "demo");
const env = { ...process.env, NODE_ENV: "production", PORT: String(WEB), AUTH_DB: `${tmp}/auth.db`, BETTER_AUTH_SECRET: "preview-test-only-not-a-secret-000", PUBLIC_URL: site,
  TOKENS_DIR: `${tmp}/tokens`, CODEX_HOST_TEMPLATE: `localhost:${CODEX}`, PROACTIVE_ROOT: `${tmp}/proactive`, ADMIN_USERS: "" };
const run = (...a) => execFileSync("npx", a, { cwd: `${repo}/web`, env, stdio: "pipe" });
run("tsx", "scripts/create-user.ts", "test@example.com", pass);
if (!process.env.NOBUILD) run("next", "build");
const web = spawn("npx", ["tsx", "server.ts"], { cwd: `${repo}/web`, env, stdio: ["ignore", fs.openSync(`${tmp}/web.log`, "w"), "inherit"], detached: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true });
let failed = 0;
let page;
const shot = (n) => shots && (fs.mkdirSync(shots, { recursive: true }), page.screenshot({ path: `${shots}/${n}.png` }));
const step = async (name, fn) => {
  try { await fn(); console.log(`ok   ${name}`); } catch (e) { failed++; console.error(`FAIL ${name}: ${e.message}`); await shot(`fail-${failed}`); }
};
try {
  for (let i = 0; !(await fetch(`${site}/login`).then((r) => r.ok, () => false)); i++) {
    if (i > 60) throw new Error(`web did not start, see ${tmp}/web.log`);
    await sleep(500);
  }
  page = await browser.newPage();
  page.setDefaultTimeout(10_000);
  page.on("pageerror", (e) => { failed++; console.error(`page error: ${e.message}`); });
  await page.evaluateOnNewDocument(() => { try { localStorage.setItem("paddock.lang", '"en"'); } catch {} });
  await page.setViewport({ width: 1280, height: 880 });
  const open = async (file) => { await page.click(`[data-local-file="/workspace/deck/${file}"]`); await page.waitForSelector("[data-file-viewer]"); };
  const close = async () => { await page.click('[data-file-viewer] [aria-label="Close"]'); await page.waitForSelector("[data-file-viewer]", { hidden: true }); };
  const counter = () => page.$eval("[data-slides] span", (s) => s.textContent);

  await page.goto(`${site}/login`, { waitUntil: "networkidle2" });
  await page.type("input[name=email]", "test@example.com");
  await page.type("input[name=password]", pass);
  await page.click("form button");
  await page.waitForSelector("[data-side-toggle]");
  await page.goto(`${site}/?chat=chat-0`, { waitUntil: "networkidle2" });
  await page.waitForSelector("[data-local-file]");

  await step("a path in backticks is a link, a command is not", async () => {
    assert.deepEqual(await page.$$eval("[data-local-file]", (b) => b.map((x) => x.dataset.localFile.split("/").pop())), ["index.html", "plan.pptx", "broken.pptx", "report.pdf"]);
  });
  await step("HTML is shown as a page with its own styles, pictures and scripts, and cannot reach the site", async () => {
    await open("index.html");
    const frame = await (await page.waitForSelector("[data-html-preview]")).contentFrame();
    await frame.waitForFunction(() => document.getElementById("out")?.textContent);
    const s = await frame.evaluate(() => ({ out: document.getElementById("out").textContent, h1: getComputedStyle(document.querySelector("h1")).color, pic: document.getElementById("pic").naturalWidth, bg: getComputedStyle(document.body).backgroundImage.slice(0, 14) }));
    assert.match(s.out, /^js 2 parent no cookie (blocked|empty)$/);
    assert.deepEqual([s.h1, s.pic, s.bg], ["rgb(1, 2, 3)", 1, 'url("data:imag']);
    await frame.click("#jump"); await sleep(400);
    assert.ok(await frame.evaluate(() => scrollY > 1000 && !!document.getElementById("s2")), "#anchor left the page");
    await shot("html");
  });
  await step("HTML: code and back", async () => {
    const press = (text) => page.evaluate((text) => [...document.querySelectorAll("[data-file-viewer] button")].find((b) => b.textContent === text).click(), text);
    await press("Code"); await page.waitForSelector("[data-file-viewer] pre");
    await press("Page"); await page.waitForSelector("[data-html-preview]");
    await close();
  });
  await step("PPTX: pages, full screen, arrows, Esc closes only the show", async () => {
    await open("plan.pptx");
    await page.waitForSelector('[data-page="1"]');
    assert.ok(execs[0].timeoutMs >= 180_000);
    await shot("pptx");
    await page.click("[data-present]"); await page.waitForSelector("[data-slides]"); await sleep(300);
    assert.equal(await counter(), "1 / 3");
    for (const k of ["ArrowRight", "Space", "ArrowRight"]) { await page.keyboard.press(k); await sleep(60); }
    assert.equal(await counter(), "3 / 3");
    await page.keyboard.press("ArrowLeft"); await sleep(200);
    assert.equal(await counter(), "2 / 3");
    await shot("slides");
    await page.keyboard.press("Escape"); await page.waitForSelector("[data-slides]", { hidden: true });
    assert.ok(await page.$("[data-file-viewer]"));
    await close();
  });
  await step("a broken file says so and can be closed", async () => {
    await open("broken.pptx");
    await page.waitForFunction(() => /could not open the file.*download/i.test(document.querySelector("[data-file-viewer]").innerText));
    await close();
  });
  await step("phone: the page and the slides fit the width", async () => {
    await page.setViewport({ width: 390, height: 780, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }); await sleep(600);
    await open("plan.pptx"); await page.waitForSelector('[data-page="1"]');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector('[data-page="1"]').getBoundingClientRect().right <= innerWidth));
    await shot("phone-pptx"); await close();
    await open("index.html"); await page.waitForSelector("[data-html-preview]"); await sleep(300); await shot("phone-html"); await close();
  });
} finally {
  await browser.close();
  process.kill(-web.pid);
}
process.exit(failed ? 1 : 0);
