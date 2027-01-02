#!/usr/bin/env node
// ACP-шлюз внутри контейнера харнесса. Ядро Codex CLI не трогаем.
// Снаружи — Agent Client Protocol (JSON-RPC, одна строка = одно WS-сообщение): его говорят Zed, JetBrains, bb, Orca,
// opencomma-acp (stdio) и фоновые задачи proactive. Внутри — родной протокол Codex app-server (ws://127.0.0.1:4500),
// тот же, что у веба. Сторонний адаптер не нужен: он отстаёт от ядра (codex-acp 0.16 падал на новых уровнях reasoning).
// ACP-сессия = тред Codex, поэтому разговор из IDE виден и в кокпите, а память и онтология общие.
// Авторизация: Authorization: Bearer <токен из ACP_TOKEN_FILE>.
import { readFileSync } from "node:fs";
import WebSocket, { WebSocketServer } from "ws";

const port = Number(process.env.ACP_PORT ?? 4600);
const tokenFile = process.env.ACP_TOKEN_FILE ?? "/run/secrets/ws-token";
const token = readFileSync(tokenFile, "utf8").trim();
const APP = process.env.APP_SERVER_URL ?? "ws://127.0.0.1:4500";
const CWD = process.env.ACP_CWD ?? "/workspace";
const TURN_CAP_MS = 2 * 60 * 60_000;

function pickModel(list, config) {
  // A custom provider's models need not appear in model/list. Let Codex apply its own config.
  if (config?.model_provider && config.model_provider !== "openai") return {};
  const models = list.filter((m) => !m.hidden);
  const configured = models.find((m) => m.model === config?.model);
  const model = configured ?? models.find((m) => m.isDefault) ?? models[0];
  if (!model) return {};
  const efforts = model.supportedReasoningEfforts ?? [];
  const effort = config?.model_reasoning_effort;
  const supported = configured && efforts.some((e) => (e.reasoningEffort ?? e) === effort);
  return { model: model.model, effort: supported ? effort : model.defaultReasoningEffort };
}

const toolKind = (it) =>
  it.type === "commandExecution" ? "execute" : it.type === "fileChange" ? "edit" : it.type === "webSearch" ? "fetch" : "other";
const toolTitle = (it) =>
  it.type === "commandExecution" ? it.command
  : it.type === "fileChange" ? (it.changes ?? []).map((c) => c.path).join(", ")
  : it.type === "webSearch" ? `search: ${it.query ?? ""}`
  : it.type === "imageGeneration" ? `image: ${it.revisedPrompt ?? ""}`
  : it.tool ?? it.type;
const TOOL_ITEMS = new Set(["commandExecution", "fileChange", "webSearch", "mcpToolCall", "dynamicToolCall", "imageGeneration", "imageView"]);

const wss = new WebSocketServer({ port, verifyClient: ({ req }) => req.headers.authorization === `Bearer ${token}` });

wss.on("connection", (client) => {
  const app = new WebSocket(APP, { headers: { Authorization: `Bearer ${token}` } });
  let nextId = 0;
  const pending = new Map();
  const turns = new Map(); // threadId -> { turnId, acpId, timer }
  let sel = null;
  const out = (msg) => client.readyState === WebSocket.OPEN && client.send(JSON.stringify({ jsonrpc: "2.0", ...msg }));
  const update = (sessionId, u) => out({ method: "session/update", params: { sessionId, update: u } });

  const appReady = new Promise((res, rej) => {
    app.on("open", async () => {
      try {
        await call("initialize", { clientInfo: { name: "opencomma-acp", title: "OpenComma ACP", version: "0.2.0" } });
        app.send(JSON.stringify({ method: "initialized" }));
        const [models, config] = await Promise.all([call("model/list", {}), call("config/read", {}).catch(() => null)]);
        sel = pickModel(models.data ?? [], config?.config);
        res();
      } catch (e) { rej(e); }
    });
    app.on("error", rej);
  });
  function call(method, params) {
    const id = ++nextId;
    app.send(JSON.stringify({ id, method, params }));
    return new Promise((res, rej) => pending.set(id, { res, rej }));
  }

  app.on("message", (raw) => {
    const msg = JSON.parse(raw.toString());
    if (msg.id !== undefined && !msg.method) {
      const p = pending.get(msg.id);
      if (!p) return;
      pending.delete(msg.id);
      return msg.error ? p.rej(new Error(msg.error.message)) : p.res(msg.result);
    }
    if (msg.method && msg.id !== undefined) {
      // approval_policy=never — запросов быть не должно; если пришёл, решает человек в кокпите, здесь отказ
      return app.send(JSON.stringify({ id: msg.id, result: { decision: "decline" } }));
    }
    const p = msg.params ?? {};
    const sid = p.threadId;
    if (!sid) return;
    switch (msg.method) {
      case "item/agentMessage/delta":
        return update(sid, { sessionUpdate: "agent_message_chunk", messageId: p.itemId, content: { type: "text", text: p.delta } });
      case "item/reasoning/summaryTextDelta":
        return update(sid, { sessionUpdate: "agent_thought_chunk", content: { type: "text", text: p.delta } });
      case "item/started":
        if (TOOL_ITEMS.has(p.item?.type))
          update(sid, { sessionUpdate: "tool_call", toolCallId: p.item.id, title: toolTitle(p.item), kind: toolKind(p.item), status: "in_progress" });
        return;
      case "item/completed": {
        const it = p.item;
        // Ответ хода — реплика не с phase "commentary". Пустая тоже ответ: агенту нечего сказать.
        if (it?.type === "agentMessage" && it.phase !== "commentary" && turns.has(sid)) turns.get(sid).answer = it.text ?? "";
        if (!TOOL_ITEMS.has(it?.type)) return;
        const text = it.aggregatedOutput ?? (it.savedPath ? `saved: ${it.savedPath}` : "");
        return update(sid, {
          sessionUpdate: "tool_call_update", toolCallId: it.id,
          status: it.status === "failed" || it.failure ? "failed" : "completed",
          ...(text ? { content: [{ type: "content", content: { type: "text", text: String(text).slice(-4000) } }] } : {}),
        });
      }
      case "turn/plan/updated":
        return update(sid, { sessionUpdate: "plan", entries: (p.plan ?? []).map((s) => ({ content: s.step, priority: "medium", status: s.status === "inProgress" ? "in_progress" : s.status ?? "pending" })) });
      case "turn/completed": {
        const t = turns.get(sid);
        if (!t) return;
        clearTimeout(t.timer);
        turns.delete(sid);
        const st = p.turn?.status;
        // Упавший ход (лимит, сеть) — ошибка, а не пустой ответ: иначе фоновая задача сочтёт его за «сказать нечего».
        if (st === "failed") return out({ id: t.acpId, error: { code: -32603, message: p.turn.error?.message ?? "turn failed" } });
        return out({ id: t.acpId, result: { stopReason: st === "interrupted" ? "cancelled" : "end_turn", _meta: { "opencomma/answer": t.answer ?? "" } } });
      }
    }
  });

  const toInput = (prompt) => (prompt ?? []).flatMap((b) => {
    if (b.type === "text") return [{ type: "text", text: b.text, text_elements: [] }];
    if (b.type === "image" && b.data) return [{ type: "image", url: `data:${b.mimeType};base64,${b.data}` }];
    if (b.type === "resource_link") return [{ type: "mention", name: b.name ?? b.uri, path: b.uri.replace(/^file:\/\//, "") }];
    if (b.type === "resource" && b.resource?.text) return [{ type: "text", text: `${b.resource.uri}\n${b.resource.text}`, text_elements: [] }];
    return [];
  });

  const handlers = {
    initialize: async () => ({
      protocolVersion: 1,
      agentCapabilities: { loadSession: true, promptCapabilities: { image: true, embeddedContext: true, audio: false } },
      agentInfo: { name: "opencomma", title: "OpenComma", version: "0.2.0" },
      authMethods: [],
    }),
    "session/new": async (pr) => {
      await appReady;
      const r = await call("thread/start", { cwd: pr?.cwd && pr.cwd.startsWith("/workspace") ? pr.cwd : CWD, model: sel.model });
      return { sessionId: r.thread.id };
    },
    "session/load": async (pr) => {
      await appReady;
      await call("thread/resume", { threadId: pr.sessionId });
      return null;
    },
    "session/prompt": async (pr, id) => {
      await appReady;
      const threadId = pr.sessionId;
      const r = await call("turn/start", { threadId, input: toInput(pr.prompt), model: sel.model, effort: sel.effort });
      const timer = setTimeout(() => call("turn/interrupt", { threadId, turnId: r.turn.id }).catch(() => {}), TURN_CAP_MS);
      turns.set(threadId, { turnId: r.turn.id, acpId: id, timer });
      return undefined; // ответ придёт на turn/completed
    },
    "session/cancel": async (pr) => {
      const t = turns.get(pr.sessionId);
      if (t) await call("turn/interrupt", { threadId: pr.sessionId, turnId: t.turnId }).catch(() => {});
      return undefined;
    },
    "session/set_mode": async () => null,
  };

  client.on("message", async (raw) => {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch { return; }
    const h = handlers[msg.method];
    if (!h) { if (msg.id !== undefined) out({ id: msg.id, error: { code: -32601, message: `method not found: ${msg.method}` } }); return; }
    try {
      const result = await h(msg.params, msg.id);
      if (result !== undefined && msg.id !== undefined) out({ id: msg.id, result });
    } catch (e) {
      if (msg.id !== undefined) out({ id: msg.id, error: { code: -32603, message: e.message } });
    }
  });
  client.on("close", () => app.close());
  app.on("close", () => client.close());
});

wss.on("listening", () => console.log(`acp-bridge: ws://0.0.0.0:${wss.address().port} (ACP) -> ${APP} (Codex app-server)`));
