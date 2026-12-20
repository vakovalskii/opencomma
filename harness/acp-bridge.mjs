#!/usr/bin/env node
// ACP-мост внутри контейнера харнесса. Ядро CLI не трогаем: Codex CLI ставится как есть,
// ACP поверх него даёт адаптер codex-acp (stdio JSON-RPC). Мост выставляет его в сеть core
// как WebSocket: одно соединение = один процесс codex-acp, строка JSON = одно WS-сообщение.
// Авторизация: заголовок Authorization: Bearer <токен из ACP_TOKEN_FILE>.
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { WebSocketServer } from "ws";

const port = Number(process.env.ACP_PORT ?? 4600);
const token = readFileSync(process.env.ACP_TOKEN_FILE ?? "/run/secrets/ws-token", "utf8").trim();
const cmd = (process.env.ACP_AGENT_CMD ?? "codex-acp").split(" ");

const wss = new WebSocketServer({
  port,
  verifyClient: ({ req }) => req.headers.authorization === `Bearer ${token}`,
});

wss.on("connection", (ws) => {
  const child = spawn(cmd[0], cmd.slice(1), { stdio: ["pipe", "pipe", "inherit"], cwd: process.env.ACP_CWD ?? "/workspace" });
  child.on("error", (e) => { console.error(`acp-bridge: ${e.message}`); ws.close(1011, "agent failed to start"); });
  let buf = "";
  child.stdout.on("data", (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (line) ws.send(line);
    }
  });
  ws.on("message", (m) => child.stdin.write(m.toString().replace(/\n/g, " ") + "\n"));
  ws.on("close", () => child.kill("SIGTERM"));
  child.on("exit", () => ws.close());
});

console.log(`acp-bridge: ws://0.0.0.0:${port} -> ${cmd.join(" ")}`);
