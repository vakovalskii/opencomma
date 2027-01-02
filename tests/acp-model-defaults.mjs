import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, copyFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const deps = createRequire(new URL("../web/package.json", import.meta.url));
const { WebSocket, WebSocketServer } = deps("ws");
const models = [
  { model: "advertised", isDefault: true, defaultReasoningEffort: "low", supportedReasoningEfforts: [{ reasoningEffort: "low" }] },
  { model: "configured", defaultReasoningEffort: "high", supportedReasoningEfforts: [{ reasoningEffort: "medium" }, { reasoningEffort: "high" }] },
  { model: "hidden", hidden: true, defaultReasoningEffort: "high" },
];

test("ACP (including Telegram) uses the harness model and falls back without overriding custom providers", { timeout: 5000 }, async ({ signal }) => {
  const dir = mkdtempSync(join(tmpdir(), "opencomma-acp-models-"));
  const script = join(dir, "bridge.mjs");
  copyFileSync(new URL("../harness/acp-bridge.mjs", import.meta.url), script);
  symlinkSync(new URL("../web/node_modules", import.meta.url), join(dir, "node_modules"), "dir");
  const key = join(dir, "token");
  writeFileSync(key, "fixture");
  let config;
  let started;
  const app = new WebSocketServer({ port: 0 });
  await once(app, "listening", { signal });
  app.on("connection", (ws) => ws.on("message", (raw) => {
    const { method, params, id } = JSON.parse(raw);
    if (id === undefined) return;
    if (method === "config/read" && !config) {
      ws.send(JSON.stringify({ id, error: { code: -32601, message: "not implemented" } }));
      return;
    }
    if (method === "thread/start") started = params;
    if (method === "turn/start") return app.emit("turn-input", params);
    const result = { "model/list": { data: models }, "config/read": { config }, "thread/start": { thread: { id: "chat" } } }[method] ?? {};
    ws.send(JSON.stringify({ id, result }));
  }));
  const bridge = spawn(process.execPath, [script], { env: { ...process.env, ACP_PORT: "0", ACP_TOKEN_FILE: key, APP_SERVER_URL: `ws://127.0.0.1:${app.address().port}` }, stdio: ["ignore", "pipe", "inherit"] });
  const exited = once(bridge, "exit");
  const ready = once(bridge.stdout, "data", { signal });
  try {
    const port = await Promise.race([ready.then(([line]) => Number(/ws:\/\/0\.0\.0\.0:(\d+)/.exec(String(line))?.[1])), exited.then(([code]) => { throw new Error(`ACP bridge exited: ${code}`); })]);
    for (const [settings, model, effort] of [
      [{ model: "configured", model_reasoning_effort: "medium" }, "configured", "medium"],
      [{ model: "configured", model_reasoning_effort: "unsupported" }, "configured", "high"],
      [{ model: "hidden", model_reasoning_effort: "high" }, "advertised", "low"],
      [{ model: "elsewhere", model_provider: "custom" }, undefined, undefined],
      [null, "advertised", "low"],
    ]) {
      config = settings;
      const client = new WebSocket(`ws://127.0.0.1:${port}`, { headers: { Authorization: "Bearer fixture" } });
      try {
        await once(client, "open", { signal });
        const response = once(client, "message", { signal });
        client.send(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "session/new", params: {} }));
        const reply = JSON.parse((await response)[0]);
        assert.ifError(reply.error);
        const turnInput = once(app, "turn-input", { signal });
        client.send(JSON.stringify({ jsonrpc: "2.0", id: 2, method: "session/prompt", params: { sessionId: reply.result.sessionId, prompt: [{ type: "text", text: "test" }] } }));
        const [turn] = await turnInput;
        assert.deepEqual([started.model, turn.model, turn.effort], [model, model, effort]);
      } finally { client.terminate(); }
    }
  } finally {
    bridge.kill();
    await exited;
    app.close();
    rmSync(dir, { force: true, recursive: true });
  }
});
