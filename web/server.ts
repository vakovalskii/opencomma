// Next.js + WebSocket-мост: браузер (с сессией) ↔ /ws/codex ↔ harness-<user>:4500 (с capability-токеном).
// Токены пользователей браузер не видит никогда.
import { createServer, request as httpRequest, type IncomingHttpHeaders, type IncomingMessage, type ServerResponse } from "node:http";
import { connect as netConnect } from "node:net";
import { lookup } from "node:dns/promises";
import { readFileSync, readdirSync } from "node:fs";
import { timingSafeEqual } from "node:crypto";
import next from "next";
import { WebSocketServer, WebSocket, type RawData } from "ws";
import { auth, codexUserOf, ensureDb } from "./lib/auth";

const dev = process.env.NODE_ENV !== "production";
const port = Number(process.env.PORT ?? 3000);
const tokensDir = process.env.TOKENS_DIR ?? "/run/secrets/tokens";
const codexHost = process.env.CODEX_HOST_TEMPLATE ?? "harness-{user}:4500";
const publicUrl = process.env.PUBLIC_URL ?? `http://localhost:${port}`;

function toHeaders(h: IncomingHttpHeaders): Headers {
  const out = new Headers();
  for (const [k, v] of Object.entries(h)) if (v) out.set(k, Array.isArray(v) ? v.join(", ") : v);
  return out;
}

await ensureDb();
const app = next({ dev });
const handle = app.getRequestHandler();
await app.prepare();
const nextUpgrade = app.getUpgradeHandler();

// /browser/ — экран браузера агента (KasmVNC в browser-<user>, SUBFOLDER=/browser/) прямо в морде, под логином:
// человек сам входит в Telegram, Авито, Bitrix24, а агент дальше пользуется этими сессиями через CDP.
const browserHost = process.env.BROWSER_HOST_TEMPLATE ?? "browser-{user}";
async function sessionUser(h: IncomingHttpHeaders): Promise<string | null> {
  const s = await auth.api.getSession({ headers: toHeaders(h) }).catch(() => null);
  return s ? codexUserOf(s.user.email) : null;
}
// В контейнер браузера (самая недоверенная часть) не отдаём ни сессию морды, ни токены.
function browserHeaders(h: IncomingHttpHeaders): IncomingHttpHeaders {
  const { cookie, authorization, ...rest } = h;
  for (const k of Object.keys(rest)) if (k.startsWith("x-forwarded-")) delete rest[k];
  return { ...rest, host: "browser" };
}
async function proxyBrowser(req: IncomingMessage, res: ServerResponse) {
  const user = await sessionUser(req.headers);
  if (!user) { res.writeHead(302, { location: "/login" }); return res.end(); }
  if (req.method !== "GET" && req.method !== "HEAD" && req.headers.origin !== publicUrl) { res.writeHead(403); return res.end(); }
  const up = httpRequest({ host: browserHost.replace("{user}", user), port: 3000, method: req.method, path: req.url, headers: browserHeaders(req.headers) }, (r) => {
    res.writeHead(r.statusCode ?? 502, r.headers);
    r.pipe(res);
  });
  up.on("error", () => { res.writeHead(502, { "content-type": "text/plain; charset=utf-8" }); res.end("Браузер агента не запущен: docker compose --profile browser up -d"); });
  req.pipe(up);
}

// Вход и сессии — только через edge: иначе агент из сети core стучится в web:3000 напрямую с любым X-Forwarded-For
// и обходит лимит попыток входа.
const edgeHost = process.env.EDGE_HOST ?? "edge";
let edgeIps: string[] = [];
const refreshEdge = () => lookup(edgeHost, { all: true }).then((a) => (edgeIps = a.map((x) => x.address)), () => {});
await refreshEdge();
setInterval(refreshEdge, 60_000);
const fromEdge = (req: IncomingMessage) => {
  const ip = (req.socket.remoteAddress ?? "").replace(/^::ffff:/, "");
  return dev || edgeIps.includes(ip) || ip === "127.0.0.1";
};

const server = createServer((req, res) => {
  if (req.url?.startsWith("/api/auth") && !fromEdge(req)) { res.writeHead(403); return res.end(); }
  return req.url?.startsWith("/browser") ? void proxyBrowser(req, res) : handle(req, res);
});
const wss = new WebSocketServer({ noServer: true, maxPayload: 32 * 1024 * 1024 });

// /acp — универсальный слой интеграции: любой ACP-клиент (bb, Zed, JetBrains, Orca через opencomma-acp)
// приходит с Bearer-токеном интеграции из secrets/integrations/<user>.token и попадает в ACP-мост харнесса.
const integrationsDir = process.env.INTEGRATIONS_DIR ?? "/run/secrets/integrations";
const acpHost = process.env.ACP_HOST_TEMPLATE ?? "harness-{user}:4600";
function userByIntegrationToken(bearer: string | undefined): string | null {
  const presented = bearer?.replace(/^Bearer /, "").trim();
  if (!presented) return null;
  try {
    for (const f of readdirSync(integrationsDir)) {
      if (!f.endsWith(".token")) continue;
      const t = readFileSync(`${integrationsDir}/${f}`);
      const p = Buffer.from(presented);
      if (t.length >= p.length && timingSafeEqual(t.subarray(0, p.length), p) && t.toString().trim() === presented) return f.slice(0, -6);
    }
  } catch {}
  return null;
}

function pipe(client: WebSocket, upstream: WebSocket, who: string) {
  const queue: [RawData, boolean][] = [];
  client.on("message", (data, isBinary) =>
    upstream.readyState === WebSocket.OPEN ? upstream.send(data, { binary: isBinary }) : queue.push([data, isBinary]),
  );
  upstream.on("open", () => queue.splice(0).forEach(([d, binary]) => upstream.send(d, { binary })));
  upstream.on("message", (data, isBinary) => client.send(data, { binary: isBinary }));
  const closeBoth = () => { client.close(); upstream.close(); };
  client.on("close", closeBoth);
  upstream.on("close", closeBoth);
  upstream.on("error", (e) => { console.error(`${who}: ${e.message}`); closeBoth(); });
}

server.on("upgrade", async (req, socket, head) => {
  if (req.url?.startsWith("/browser")) {
    if (!dev && req.headers.origin !== publicUrl) { socket.write("HTTP/1.1 403 Forbidden\r\n\r\n"); return socket.destroy(); }
    const user = await sessionUser(req.headers);
    if (!user) { socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n"); return socket.destroy(); }
    const up = netConnect(3000, browserHost.replace("{user}", user), () => {
      const hdr = Object.entries(browserHeaders(req.headers)).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : v}`).join("\r\n");
      up.write(`${req.method} ${req.url} HTTP/1.1\r\n${hdr}\r\n\r\n`);
      if (head?.length) up.write(head);
      up.pipe(socket);
      socket.pipe(up);
    });
    up.on("error", () => socket.destroy());
    socket.on("error", () => up.destroy());
    return;
  }
  if (req.url?.startsWith("/acp")) {
    const user = userByIntegrationToken(req.headers.authorization);
    if (!user) { socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n"); socket.destroy(); return; }
    const token = readFileSync(`${tokensDir}/${user}.token`, "utf8").trim();
    return wss.handleUpgrade(req, socket, head, (client) =>
      pipe(client, new WebSocket(`ws://${acpHost.replace("{user}", user)}`, { headers: { Authorization: `Bearer ${token}` } }), `acp-${user}`));
  }
  if (!req.url?.startsWith("/ws/codex")) return nextUpgrade(req, socket, head);
  const reject = (code: string) => {
    socket.write(`HTTP/1.1 ${code}\r\n\r\n`);
    socket.destroy();
  };
  // Cookie-авторизация на WebSocket без проверки Origin открывает CSWSH: пускаем только со своего домена.
  if (!dev && req.headers.origin !== publicUrl) return reject("403 Forbidden");
  const session = await auth.api.getSession({ headers: toHeaders(req.headers) }).catch(() => null);
  if (!session) return reject("401 Unauthorized");

  let user: string, token: string;
  try {
    user = codexUserOf(session.user.email);
    token = readFileSync(`${tokensDir}/${user}.token`, "utf8").trim();
  } catch {
    return reject("403 Forbidden");
  }

  wss.handleUpgrade(req, socket, head, (client) => {
    const upstream = new WebSocket(`ws://${codexHost.replace("{user}", user)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    // ws отдаёт сообщения Buffer'ами, а send(Buffer) по умолчанию шлёт бинарный фрейм —
    // app-server такие игнорирует, поэтому тип фрейма передаём явно.
    const queue: [RawData, boolean][] = [];
    client.on("message", (data, isBinary) =>
      upstream.readyState === WebSocket.OPEN ? upstream.send(data, { binary: isBinary }) : queue.push([data, isBinary]),
    );
    upstream.on("open", () => queue.splice(0).forEach(([d, binary]) => upstream.send(d, { binary })));
    upstream.on("unexpected-response", (_req, res) => {
      console.error(`harness-${user}: upstream rejected with ${res.statusCode}`);
      client.close(1011, "codex unavailable");
    });
    upstream.on("message", (data, isBinary) => client.send(data, { binary: isBinary }));
    const closeBoth = () => {
      client.close();
      upstream.close();
    };
    client.on("close", closeBoth);
    upstream.on("close", closeBoth);
    upstream.on("error", (e) => {
      console.error(`harness-${user}: ${e.message}`);
      closeBoth();
    });
  });
});

server.listen(port, () => console.log(`opencomma web on :${port} (${dev ? "dev" : "prod"})`));
