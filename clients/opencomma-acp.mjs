#!/usr/bin/env node
// opencomma-acp — твой OpenComma как обычный ACP-агент по stdio. Добавляется в любой ACP-клиент:
// bb ("any ACP agent"), Zed, JetBrains, Orca (как CLI-агент в терминале), свой скрипт.
//   OPENCOMMA_URL=wss://comma.example.com/acp OPENCOMMA_TOKEN=<токен из Настройки → Интеграции> opencomma-acp
// Каждая строка stdin (JSON-RPC) уходит в харнесс пользователя на сервере, ответы возвращаются в stdout.
// Агент, его память и онтология живут на сервере: IDE получает того же OpenComma, что и в вебе.
import WebSocket from "ws";

const url = process.env.OPENCOMMA_URL;
const token = process.env.OPENCOMMA_TOKEN;
if (!url || !token) { console.error("set OPENCOMMA_URL and OPENCOMMA_TOKEN"); process.exit(2); }

const ws = new WebSocket(url, { headers: { Authorization: `Bearer ${token}` } });
const queue = [];
let buf = "";
process.stdin.on("data", (d) => {
  buf += d;
  let i;
  while ((i = buf.indexOf("\n")) >= 0) {
    const line = buf.slice(0, i).trim();
    buf = buf.slice(i + 1);
    if (!line) continue;
    ws.readyState === WebSocket.OPEN ? ws.send(line) : queue.push(line);
  }
});
ws.on("open", () => { while (queue.length) ws.send(queue.shift()); });
ws.on("message", (m) => process.stdout.write(m.toString() + "\n"));
ws.on("close", () => process.exit(0));
ws.on("error", (e) => { console.error(`opencomma-acp: ${e.message}`); process.exit(1); });
process.stdin.on("end", () => ws.close());
