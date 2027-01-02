"use client";

// Одно окно чата: свой тред, своя модель, свои ходы и одобрения. Окон на экране до четырёх,
// соединение с codex у них общее — события сюда приносит рабочая область (chat.tsx), окно само фильтрует по threadId.
import { preparePhoto } from "@/lib/photo";
import { memo, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from "react";
import {
  AssistantRuntimeProvider,
  ComposerPrimitive,
  ThreadPrimitive,
  useExternalStoreRuntime,
  type AppendMessage,
} from "@assistant-ui/react";
import type { ServerRequest } from "@/lib/codex-client";
import { STEER, isDrawing, isQueued, steerFromItem, steerPart, actionsOf, changedFiles, itemToPart, toThreadMessage, turnsToMessages, userParts, userText, type Action, type ChangedFile, type Msg, type Part, type TurnMeta } from "@/lib/messages";
import { t } from "@/lib/i18n";
import { COMMANDS, INIT_PROMPT, parse, suggest, type SlashCommand } from "@/lib/slash";
import { store } from "@/lib/store";
import { Icon } from "./icons";
import { ImageReader, makeReader } from "./local-image";
import { Approval, AssistantMessage, UserEditComposer, UserMessage } from "./messages";
import { ModelPicker, type Model, type Selection } from "./model-picker";
import { ImageEditor } from "./image-editor";
import { SessionTools } from "./tools";
import { PasteView } from "./paste-view";
import { Welcome } from "./welcome";
import { StatusBar, type RateLimits, type TokenUsage } from "./status-bar";

export const CWD = "/workspace";

const turnInput = (text: string, imgs: string[]) => [...imgs.map((path) => ({ type: "localImage", path })), ...(text ? [{ type: "text", text, text_elements: [] }] : [])];

export type PaneCommand = { type: "open"; threadId: string; n: number } | { type: "new"; cwd: string; text?: string; n: number };
export type PaneHandle = {
  threadId: () => string | null;
  notify: (method: string, p: any) => void;
  serverRequest: (req: ServerRequest) => void;
  reconnected: () => void;
};
// waiting — агент ждёт разрешения (как blocked в herdr); actions — лента для правой панели.
export type PaneState = { threadId: string | null; running: boolean; waiting: boolean; files: ChangedFile[]; actions: Action[]; cwd: string | null; model: string | null };

type Api = {
  request: (method: string, params: unknown) => Promise<any>;
  respond: (id: number | string, result: unknown) => void;
};

// Модель, усилие, скорость в истории Codex не хранятся — запоминаем сами, общий словарь на все окна.
// Источник правды — таблица turn_meta морды (/api/turns), localStorage — кеш, чтобы не ждать сеть.
const meta: { current: Record<string, TurnMeta> } = { current: {} };
let metaLoaded = false;
let unsent: Record<string, TurnMeta> = {};
let flushTimer: ReturnType<typeof setTimeout> | null = null;
function patchMetaStore(tId: string, patch: TurnMeta) {
  meta.current[tId] = { ...meta.current[tId], ...patch };
  const keys = Object.keys(meta.current);
  if (keys.length > 500) for (const k of keys.slice(0, keys.length - 500)) delete meta.current[k];
  store.set("paddock.turnMeta", meta.current);
  unsent[tId] = { ...unsent[tId], ...patch };
  flushTimer ??= setTimeout(() => {
    const turns = unsent;
    unsent = {};
    flushTimer = null;
    fetch("/api/turns", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ turns }) }).catch(() => {});
  }, 1000);
}
// Подтянуть с сервера то, чего нет в локальном кеше (ходы из другого браузера).
async function loadServerMeta(ids: string[]) {
  const missing = ids.filter((id) => !meta.current[id]?.model);
  if (missing.length === 0) return;
  const r = await fetch(`/api/turns?ids=${missing.slice(-300).join(",")}`).then((x) => x.json()).catch(() => null);
  for (const [id, m] of Object.entries((r?.turns ?? {}) as Record<string, TurnMeta>)) meta.current[id] = { ...m, ...meta.current[id] };
}

export const Pane = memo(function Pane({ handleRef, api, connected, models, ndModels, defaultSel, limits, command, title, active, compact, firstRun, news, onNews, closable,
  onFocus, onClose, onState, onThreadsChanged, onGrip }: {
  handleRef: Ref<PaneHandle>;
  api: Api;
  connected: boolean;
  models: Model[];
  ndModels: Model[];
  defaultSel: Selection | null;
  limits: RateLimits | null;
  command: PaneCommand | null;
  title: string | null;
  active: boolean;
  compact: boolean;
  firstRun: boolean;
  news: string | null;
  onNews: () => void;
  closable: boolean;
  onFocus: () => void;
  onClose: () => void;
  onState: (s: PaneState) => void;
  onThreadsChanged: () => void;
  onGrip: (e: React.PointerEvent) => void;
}) {
  if (!metaLoaded && typeof window !== "undefined") {
    meta.current = store.get("paddock.turnMeta", {});
    metaLoaded = true;
  }
  const [threadId, setThreadId] = useState<string | null>(null);
  const threadIdRef = useRef<string | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  // Команды shell этого чата — по ним поповер в статус-баре отмечает, какие скиллы и CLI агент реально использовал.
  const commands = useMemo(() => messages.flatMap((m) => m.parts.flatMap((p) => (p.type === "tool-call" && p.argsText ? [p.argsText] : []))), [messages]);
  const [turnId, setTurnId] = useState<string | null>(null);
  const turnIdRef = useRef<string | null>(null);
  turnIdRef.current = turnId;
  const finished = useRef(new Set<string>());
  const [approvals, setApprovals] = useState<ServerRequest[]>([]);
  const [sel, setSel] = useState<Selection | null>(null);
  const selRef = useRef<Selection | null>(null);
  const threadProvider = useRef<string>("openai");
  const [ctx, setCtx] = useState<{ cwd: string | null; branch: string | null }>({ cwd: CWD, branch: null });
  const [usage, setUsage] = useState<TokenUsage | null>(null);
  const newCwd = useRef(CWD);
  const done = useRef(0);
  const files = useMemo(() => changedFiles(messages), [messages]);
  // Наверх сообщаем только когда список файлов реально поменялся, а не на каждый кусок стрима.
  const filesKey = files.map((f) => `${f.path}:${f.edits}:${f.kind}`).join("|");
  // Когда действие появилось вживую — для времени в ленте; у истории времени нет (Codex его не хранит).
  const seen = useRef<Record<string, number>>({});
  const actions = useMemo(() => actionsOf(messages, seen.current), [messages]);
  const actionsRef = useRef(actions);
  actionsRef.current = actions;
  const actionsKey = actions.map((a) => `${a.id}:${a.ok}`).join("|");
  const filesRef = useRef(files);
  filesRef.current = files;

  threadIdRef.current = threadId;
  selRef.current = sel ?? defaultSel;

  const choose = useCallback((s: Selection) => {
    setSel(s);
    store.set("paddock.selection", s);
  }, []);

  const patchMeta = useCallback((tId: string, patch: TurnMeta) => {
    patchMetaStore(tId, patch);
    setMessages((ms) => ms.map((m) => (m.id === `a-${tId}` ? { ...m, meta: { ...m.meta, ...patch } } : m)));
  }, []);
  // TTFT — длительность, а не отметка: в истории startedAt серверный, а часы браузера с ним не сверены.
  const firstToken = useCallback((tId: string) => {
    const m = meta.current[tId];
    if (m && m.ttftMs == null && m.startedAt) patchMeta(tId, { ttftMs: Date.now() - m.startedAt });
  }, [patchMeta]);

  // Пара сообщений хода появляется по первому сигналу — ответу turn/start или событию userMessage, что раньше.
  const ensureTurn = useCallback((tId: string, parts: Part[]) => {
    setMessages((ms) =>
      ms.some((m) => m.id === `a-${tId}`)
        ? ms
        : [
            ...ms.filter((m) => m.id !== "u-pending"),
            { id: `u-${tId}`, role: "user", turnId: tId, parts },
            { id: `a-${tId}`, role: "assistant", turnId: tId, parts: [], running: !finished.current.has(tId), meta: meta.current[tId] },
          ],
    );
  }, []);

  const updatePart = useCallback((tId: string, itemId: string, fn: (p: Part | undefined) => Part | null) => {
    setMessages((ms0) => {
      // A turn with no user message (/compact, !shell, /review) gets its answer bubble from its first item.
      const ms = ms0.some((m) => m.id === `a-${tId}`)
        ? ms0
        : [...ms0.filter((m) => m.id !== "notice"), { id: `a-${tId}`, role: "assistant" as const, turnId: tId, parts: [], running: !finished.current.has(tId), meta: meta.current[tId] }];
      return ms.map((m) => {
        if (m.id !== `a-${tId}`) return m;
        const i = m.parts.findIndex((p) => p.itemId === itemId);
        const next = fn(i >= 0 ? m.parts[i] : undefined);
        if (!next) return m;
        const parts = [...m.parts];
        if (i >= 0) parts[i] = next;
        else parts.push(next);
        return { ...m, parts };
      });
    });
  }, []);

  // A line from OpenComma itself in the chat: what went wrong, instead of a silently empty pane or a vanished message.
  const notice = useCallback((text: string, warn = true) => {
    setMessages((ms) => [...ms.filter((m) => m.id !== "notice"), { id: "notice", role: "assistant", turnId: "", parts: [{ type: "text", itemId: "notice", text: warn ? `⚠️ ${text}` : text }] }]);
  }, []);

  // Подписка на тред + история ходов. И при открытии, и после переподключения:
  // всё, что пришло, пока связи не было, берём из истории, а не из потерянных событий.
  const hydrate = useCallback(async (id: string) => {
    const r = await api.request("thread/resume", { threadId: id, excludeTurns: true });
    const page = await api.request("thread/turns/list", { threadId: id, limit: 100, sortDirection: "desc", itemsView: "full" });
    const turns = [...page.data].reverse();
    await loadServerMeta(turns.map((t: any) => t.id));
    if (threadIdRef.current !== id) return;
    const threadModel = { model: r.model as string, effort: (r.reasoningEffort as string | null) ?? null };
    for (const t of turns) if (t.status !== "inProgress") finished.current.add(t.id);
    setMessages(turnsToMessages(turns, (t) => ({ ...threadModel, ...meta.current[t] })));
    // Статус-бар (контекст, кеш) — из последнего хода, где расход известен; после перезагрузки событий ещё не было.
    const lastUsage = [...turns].reverse().map((t: any) => meta.current[t.id]?.usage).find(Boolean);
    if (lastUsage) setUsage((u) => u ?? (lastUsage as TokenUsage));
    setTurnId(turns.find((t: any) => t.status === "inProgress")?.id ?? null);
    setCtx({ cwd: r.cwd, branch: r.thread.gitInfo?.branch ?? null });
    threadProvider.current = r.modelProvider ?? "openai";
    const provider = threadProvider.current === "openai" ? undefined : threadProvider.current;
    if (r.model) choose({ model: r.model, effort: r.reasoningEffort ?? (provider ? "" : selRef.current?.effort ?? "medium"), provider });
  }, [api, choose]);

  const notify = useCallback((method: string, p: any) => {
    if (!p?.threadId || p.threadId !== threadIdRef.current) return;
    switch (method) {
      case "turn/started":
        if (!finished.current.has(p.turn.id)) setTurnId(p.turn.id);
        break;
      case "item/started":
      case "item/completed": {
        if (p.item.type === "userMessage" && p.item.clientId?.startsWith(STEER)) {
          delivered.current.add(p.item.clientId);
          updatePart(p.turnId, p.item.clientId, () => steerFromItem(p.item));
          break;
        }
        if (p.item.type === "userMessage") {
          ensureTurn(p.turnId, userParts(p.item));
          break;
        }
        firstToken(p.turnId);
        if (method === "item/started") seen.current[p.item.id] ??= Date.now();
        const part = itemToPart(p.item);
        if (part) updatePart(p.turnId, p.item.id, () => part);
        break;
      }
      case "item/agentMessage/delta":
        firstToken(p.turnId);
        updatePart(p.turnId, p.itemId, (old) => ({ type: "text", itemId: p.itemId, text: (old && "text" in old ? old.text : "") + p.delta }));
        break;
      case "item/reasoning/summaryTextDelta":
        firstToken(p.turnId);
        updatePart(p.turnId, p.itemId, (old) => ({ type: "reasoning", itemId: p.itemId, text: (old && "text" in old ? old.text : "") + p.delta }));
        break;
      case "item/commandExecution/outputDelta":
        updatePart(p.turnId, p.itemId, (old) => (old?.type === "tool-call" ? { ...old, result: (old.result ?? "") + p.delta } : null));
        break;
      case "thread/tokenUsage/updated":
        setUsage(p.tokenUsage);
        // Каждое обновление — один вызов модели; last — его расход.
        if (p.turnId && p.tokenUsage?.last)
          patchMeta(p.turnId, { outTokens: (meta.current[p.turnId]?.outTokens ?? 0) + p.tokenUsage.last.outputTokens, usage: { last: p.tokenUsage.last, total: p.tokenUsage.total, modelContextWindow: p.tokenUsage.modelContextWindow } });
        break;
      case "model/rerouted":
        patchMeta(p.turnId, { model: p.toModel });
        break;
      case "turn/completed":
        finished.current.add(p.turn.id);
        returnQueued.current(p.turn.id);
        setTurnId((t) => (t === p.turn.id ? null : t));
        setMessages((ms) => ms.map((m) => (m.id === `a-${p.turn.id}` ? { ...m, running: false, parts: m.parts.filter((x) => !isDrawing(x)) } : m)));
        // Live turns: measured in the browser from the same point as TTFT, otherwise TTFT can exceed the total
        // (the server's duration skips the network). Turns seen only in history keep the server's number.
        patchMeta(p.turn.id, { durationMs: meta.current[p.turn.id]?.startedAt ? Date.now() - meta.current[p.turn.id].startedAt! : p.turn.durationMs });
        if (p.turn.error) updatePart(p.turn.id, `err-${p.turn.id}`, () => ({ type: "text", itemId: `err-${p.turn.id}`, text: `⚠️ ${p.turn.error.message ?? t("turn failed")}` }));
        onThreadsChanged();
        break;
      case "error":
        if (!p.willRetry) updatePart(p.turnId, `err-${p.turnId}`, () => ({ type: "text", itemId: `err-${p.turnId}`, text: `⚠️ ${p.error?.message ?? t("error")}` }));
        break;
    }
  }, [ensureTurn, updatePart, patchMeta, firstToken, onThreadsChanged]);

  useImperativeHandle(handleRef, () => ({
    threadId: () => threadIdRef.current,
    notify,
    serverRequest: (req) => setApprovals((a) => [...a, req]),
    reconnected: () => void (threadIdRef.current && hydrate(threadIdRef.current).catch((e) => notice(t("Could not reload the chat after reconnecting: {error}", { error: e?.message ?? String(e) })))),
  }), [notify, hydrate, notice]);

  // Автопрокрутка assistant-ui едет за ответом, только если окно уже внизу. После открытия чата высота
  // дорастает (markdown, подсветка, картинки) уже после первой прокрутки, и окно остаётся выше низа —
  // новое сообщение и ответ уходят за край. Поэтому сами прижимаем вниз: после открытия и при отправке.
  const viewport = useRef<HTMLDivElement>(null);
  const toBottom = useCallback(() => {
    for (const ms of [0, 150, 500, 1200]) setTimeout(() => {
      const el = viewport.current;
      if (el) el.scrollTop = el.scrollHeight;
    }, ms);
  }, []);

  const openThread = useCallback(async (id: string) => {
    setThreadId(id);
    threadIdRef.current = id;
    setMessages([]);
    setUsage(null);
    setApprovals([]);
    try {
      await hydrate(id);
    } catch (e: any) {
      // The chat's file is gone (deleted sessions, a stale link): the pane becomes a new chat, otherwise every
      // message sent here would go to a thread that no longer exists and vanish.
      if (/no rollout found|not found/i.test(e?.message ?? "")) {
        setThreadId(null);
        threadIdRef.current = null;
        notice(t("This chat no longer exists on the server. A message here starts a new chat."));
      } else notice(t("Could not open the chat: {error}", { error: e?.message ?? String(e) }));
    }
    toBottom();
  }, [hydrate, toBottom, notice]);

  const newThread = useCallback((cwd: string) => {
    setThreadId(null);
    threadIdRef.current = null;
    setMessages([]);
    setTurnId(null);
    setUsage(null);
    setApprovals([]);
    newCwd.current = cwd;
    setCtx({ cwd, branch: null });
  }, []);

  // Черновик в поле ввода от рабочей области; runtime создаётся ниже, поэтому через ref.
  const returnQueued = useRef<(turnId: string) => void>(() => {});
  const delivered = useRef(new Set<string>()); // codex прочитал; ref, а не messages: события приходят раньше рендера
  const sending = useRef(new Set<string>()); // дописанное, на которое codex ещё не ответил
  const sentUrls = useRef<Record<string, string>>({}); // превью отправленных фото: вернуть, если сообщение не ушло
  const presetText = useRef<(text: string) => void>(() => {});

  // Команды от рабочей области (открыть тред из сайдбара, новый чат в папке) — когда есть связь.
  useEffect(() => {
    if (!command || !connected || command.n === done.current) return;
    done.current = command.n;
    if (command.type === "open") openThread(command.threadId);
    else {
      newThread(command.cwd);
      if (command.text) presetText.current(command.text);
    }
  }, [command, connected, openThread, newThread]);

  useEffect(() => {
    onState({ threadId, running: turnId !== null, waiting: approvals.length > 0, files: filesRef.current, actions: actionsRef.current, cwd: ctx.cwd, model: selRef.current?.model ?? null });
  }, [threadId, turnId, approvals.length, filesKey, actionsKey, ctx.cwd, onState]);

  // Вложения поля ввода: картинки из буфера (уже лежат файлом в харнессе) и свёрнутые длинные вставки.
  const [images, setImages] = useState<{ path: string; url: string }[]>([]);
  const imagesRef = useRef(images);
  imagesRef.current = images;
  const [uploading, setUploading] = useState(0);
  const uploads = useRef<Promise<unknown>>(Promise.resolve()); // отправка ждёт, пока догрузятся фото
  const photoInput = useRef<HTMLInputElement>(null);
  const [dropping, setDropping] = useState(false);
  const [pastes, setPastes] = useState<{ n: number; text: string; lines: number }[]>([]);
  const pasteN = useRef(0);
  const [viewing, setViewing] = useState<number | null>(null); // открытая вставка
  const viewed = pastes.find((p) => p.n === viewing);
  const [editing, setEditing] = useState<string | null>(null); // data: URL картинки в редакторе
  const pasteToken = (p: { n: number; lines: number }) => `[Pasted text #${p.n} +${p.lines} lines]`;

  presetText.current = (text) => runtime.thread.composer.setText(text);

  // Ход закончился (или его остановили), а дописанное codex так и не прочитал: возвращаем текст в поле ввода, а не теряем.
  returnQueued.current = (tId) => {
    const lost = messagesRef.current.find((m) => m.id === `a-${tId}`)?.parts.filter(isQueued).filter((p) => !sending.current.has(p.itemId) && !delivered.current.has(p.itemId)) ?? [];
    if (!lost.length) return;
    setMessages((ms) => ms.map((m) => (m.id === `a-${tId}` ? { ...m, parts: m.parts.filter((p) => !lost.some((l) => l.itemId === p.itemId)) } : m)));
    const c = runtime.thread.composer;
    c.setText([...lost.map((p) => p.args.title), c.getState().text].filter(Boolean).join("\n"));
    setImages((is) => [...lost.flatMap((p) => (p.args.images ?? []).map((path) => ({ path, url: sentUrls.current[path] ?? "" }))), ...is]);
  };

  // Сообщение во время работы агента (turn/steer). false — хода уже нет, значит это обычное новое сообщение.
  const steer = async (text: string, imgs: string[]): Promise<boolean> => {
    const tid = threadIdRef.current;
    const turn = turnIdRef.current;
    if (!tid || !turn) return false;
    const id = `${STEER}${crypto.randomUUID()}`;
    sending.current.add(id);
    updatePart(turn, id, () => steerPart(id, text, imgs, false));
    toBottom();
    try {
      await api.request("turn/steer", { threadId: tid, expectedTurnId: turn, clientUserMessageId: id, input: turnInput(text, imgs) });
      sending.current.delete(id);
      if (finished.current.has(turn)) setTimeout(() => returnQueued.current(turn)); // ход кончился, пока шёл ответ
      return true;
    } catch (e) {
      sending.current.delete(id);
      setMessages((ms) => ms.map((m) => (m.id === `a-${turn}` ? { ...m, parts: m.parts.filter((p) => p.itemId !== id) } : m)));
      // Ход мог только что закончиться: ждём событие о конце и отправляем обычным сообщением. Иначе причина уходит в чат, текст — в поле.
      for (let i = 0; i < 15 && !finished.current.has(turn); i++) await new Promise((r) => setTimeout(r, 200));
      if (finished.current.has(turn)) return false;
      throw e;
    }
  };

  const startTurn = async (typed: string) => {
    // Токены вставок → полный текст; картинки уходят отдельными localImage.
    const text = pastes.reduce((acc, p) => acc.replace(pasteToken(p), () => p.text), typed);
    await uploads.current;
    await new Promise((r) => setTimeout(r)); // последнее фото попадает в imagesRef после рендера
    const sent = imagesRef.current;
    const imgs = sent.map((i) => i.path);
    if (!text && !imgs.length) return;
    for (const i of sent) sentUrls.current[i.path] = i.url;
    setPastes([]);
    setImages([]);
    const parts = (itemId: string): Part[] => [...imgs.map((path, i) => ({ type: "image" as const, itemId: `${itemId}-img${i}`, path })), ...(text ? [{ type: "text" as const, itemId, text }] : [])];
    if (turnIdRef.current) {
      try {
        if (await steer(text, imgs)) return;
      } catch (e: any) {
        runtime.thread.composer.setText(typed);
        setImages((is) => [...sent, ...is]);
        setPastes(pastes);
        return notice(t("Message not sent: {error}", { error: e?.message ?? String(e) }));
      }
    }
    // Пузырь сообщения сразу, не дожидаясь thread/start и turn/start (в новом чате это секунды); ensureTurn заменит его настоящим.
    setMessages((ms) => [...ms.filter((m) => m.id !== "u-pending" && m.id !== "notice"), { id: "u-pending", role: "user", turnId: "", parts: parts("u-pending") }]);
    toBottom();
    try {
      await startTurnNow(text, imgs, parts);
    } catch (e: any) {
      // Not sent: the text goes back into the input and the reason is shown, nothing disappears silently.
      setMessages((ms) => ms.filter((m) => m.id !== "u-pending"));
      runtime.thread.composer.setText(typed);
      setImages((is) => [...sent, ...is]);
      setPastes(pastes);
      notice(t("Message not sent: {error}", { error: e?.message ?? String(e) }));
    }
  };

  const startTurnNow = async (text: string, imgs: string[] = [], parts: (itemId: string) => Part[] = (itemId) => [{ type: "text", itemId, text }]) => {
    // No selection yet = model/list has not answered; starting now would put the thread on OpenAI by default.
    // The bubble is already on screen, so wait for the models a little instead of failing.
    for (let i = 0; i < 75 && !selRef.current; i++) await new Promise((r) => setTimeout(r, 200));
    const s = selRef.current;
    if (!s) throw new Error(t("models are still loading, try again in a second"));
    const tid = await ensureThread(s);
    const startedAt = Date.now();
    const res = await api.request("turn/start", {
      threadId: tid,
      input: turnInput(text, imgs),
      model: s?.model,
      effort: s?.effort || null,
    });
    const id = res.turn.id as string;
    patchMeta(id, { model: s?.model, effort: s?.effort, startedAt });
    ensureTurn(id, parts(`u-${id}`));
    toBottom();
    if (!finished.current.has(id)) setTurnId(id);
    onThreadsChanged();
  };

  // The chat's thread, started on first use. The provider is fixed per thread in Codex, so a model from another
  // provider continues in a new chat in the same folder.
  const ensureThread = async (s: Selection | null): Promise<string> => {
    const provider = s?.provider ?? "openai";
    let tid = threadIdRef.current;
    if (tid && threadProvider.current !== provider) {
      newThread(ctx.cwd ?? CWD);
      tid = null;
    }
    if (tid) return tid;
    const nd = ndModels.find((m) => m.model === s?.model && provider === "neuraldeep");
    const r = await api.request("thread/start", {
      cwd: newCwd.current,
      model: s?.model,
      modelProvider: provider,
      config: nd?.context ? { model_context_window: nd.context } : null,
    });
    tid = r.thread.id as string;
    threadIdRef.current = tid;
    threadProvider.current = r.modelProvider ?? provider;
    setThreadId(tid);
    setCtx({ cwd: r.cwd, branch: r.thread.gitInfo?.branch ?? null });
    onThreadsChanged();
    return tid;
  };

  // "/command" and "!shell" from the composer. Returns false when the text is an ordinary message.
  const runCommand = async (text: string): Promise<boolean> => {
    const shell = text.match(/^!\s*([\s\S]+)$/);
    const cmd = shell ? null : parse(text);
    if (!shell && !cmd) return false;
    const tid = threadIdRef.current;
    const needThread = () => {
      if (!tid) throw new Error(t("start the chat first"));
      return tid;
    };
    try {
      if (shell) {
        await api.request("thread/shellCommand", { threadId: await ensureThread(selRef.current), command: shell[1] });
        toBottom();
        return true;
      }
      switch (cmd!.name) {
        case "new":
          newThread(ctx.cwd ?? CWD);
          break;
        case "compact":
          await api.request("thread/compact/start", { threadId: needThread() });
          break;
        case "review": {
          const target = cmd!.arg ? { type: "custom", instructions: cmd!.arg } : { type: "uncommittedChanges" };
          const r = await api.request("review/start", { threadId: await ensureThread(selRef.current), target, delivery: "inline" });
          if (r.turn?.id && !finished.current.has(r.turn.id)) setTurnId(r.turn.id);
          break;
        }
        case "diff":
          await api.request("thread/shellCommand", { threadId: await ensureThread(selRef.current), command: "git status --short && git --no-pager diff --stat && git --no-pager diff" });
          break;
        case "init":
          await startTurn(INIT_PROMPT);
          break;
        case "rename":
          if (!cmd!.arg) throw new Error(t("usage: /rename <name>"));
          await api.request("thread/name/set", { threadId: needThread(), name: cmd!.arg });
          onThreadsChanged();
          notice(t("Renamed to “{name}”.", { name: cmd!.arg }), false);
          break;
        case "fork": {
          const r = await api.request("thread/fork", { threadId: needThread() });
          onThreadsChanged();
          await openThread(r.thread.id);
          notice(t("This is a copy of the chat; the original is unchanged."), false);
          break;
        }
        case "goal":
          if (!cmd!.arg) throw new Error(t("usage: /goal <objective> | clear"));
          if (cmd!.arg === "clear") await api.request("thread/goal/clear", { threadId: needThread() });
          else await api.request("thread/goal/set", { threadId: await ensureThread(selRef.current), objective: cmd!.arg, origin: "user" });
          notice(cmd!.arg === "clear" ? t("Goal cleared.") : t("Goal set: {goal}", { goal: cmd!.arg }), false);
          break;
        case "status": {
          const u = usage?.last ? `${Math.round(usage.last.inputTokens / 1000)}k / ${Math.round((usage.modelContextWindow ?? 0) / 1000)}k` : "—";
          notice([
            `**${t("Model")}:** ${shown?.model ?? "—"}${shown?.effort ? ` (${shown.effort})` : ""}${shown?.provider ? ` · ${shown.provider}` : ""}`,
            `**${t("Folder")}:** \`${ctx.cwd ?? CWD}\`${ctx.branch ? ` · ${ctx.branch}` : ""}`,
            `**${t("Context")}:** ${u}`,
            `**${t("Chat")}:** ${tid ? `\`${tid}\`` : t("not started")}`,
          ].join("  \n"), false);
          break;
        }
        case "help":
          notice(COMMANDS.map((c) => `\`/${c.name}${c.args ? ` ${c.args}` : ""}\` — ${c.description()}`).concat(`\`!command\` — ${t("run a shell command in this chat")}`).join("  \n"), false);
          break;
      }
    } catch (e: any) {
      notice(`/${cmd?.name ?? "!"}: ${e?.message ?? String(e)}`);
    }
    return true;
  };

  const textOf = (m: AppendMessage) => m.content.map((c) => (c.type === "text" ? c.text : "")).join("\n").trim();

  // Правка и «ответить заново»: откатываем тред до хода с этим сообщением и запускаем ход заново.
  const rerun = async (userMsgId: string, text: string) => {
    const tid = threadIdRef.current;
    const msg = messages.find((m) => m.id === userMsgId);
    if (!tid || !msg) return;
    await api.request("thread/revert", { threadId: tid, beforeTurnId: msg.turnId });
    setMessages((ms) => ms.slice(0, ms.findIndex((m) => m.id === userMsgId)));
    await startTurn(text);
  };

  const runtime = useExternalStoreRuntime<Msg>({
    messages,
    isRunning: turnId !== null,
    convertMessage: toThreadMessage,
    onNew: async (m) => {
      const tx = textOf(m);
      if (!images.length && !uploading && /^[/!]/.test(tx) && (await runCommand(tx))) return;
      if (tx || images.length || uploading) await startTurn(tx);
    },
    onEdit: async (m) => { const t = textOf(m); if (t && m.sourceId) await rerun(m.sourceId, t); },
    onReload: async (parentId) => {
      const m = messages.find((x) => x.id === parentId);
      const text = m?.parts.map((p) => ("text" in p ? p.text : "")).join("\n");
      if (m && text) await rerun(m.id, text);
    },
    onCancel: async () => { if (threadId && turnId) await api.request("turn/interrupt", { threadId, turnId }); },
  });

  const answer = (req: ServerRequest, result: unknown) => {
    api.respond(req.id, result);
    setApprovals((a) => a.filter((r) => r.id !== req.id));
  };

  const readImage = useMemo(() => makeReader(api.request), [api]);
  const shown = sel ?? defaultSel;
  const running = turnId !== null;
  const empty = messages.length === 0;
  const width = compact ? "max-w-none" : "max-w-3xl";

  // Вставка: картинка → редактор (как разметка в macOS) → файл в <папка>/.paddock/uploads/<тред>/;
  // длинный текст (больше 10 строк) → чип [Pasted text #N +M lines], полный текст уйдёт при отправке — как в Claude Code.
  const onPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const file = [...e.clipboardData.items].find((i) => i.kind === "file" && i.type.startsWith("image/"))?.getAsFile();
    if (file) {
      e.preventDefault();
      const r = new FileReader();
      r.onload = () => setEditing(String(r.result));
      r.readAsDataURL(file);
      return;
    }
    const text = e.clipboardData.getData("text/plain");
    const lines = text.split("\n").length;
    if (lines <= 10) return;
    e.preventDefault();
    const paste = { n: ++pasteN.current, text, lines };
    setPastes((ps) => [...ps, paste]);
    document.execCommand("insertText", false, pasteToken(paste));
  };

  const saveImage = async (png: Blob, url: string) => {
    setEditing(null);
    await uploadImage(png, url, "png");
  };

  // Кнопка и перетаскивание: сразу несколько фото, без редактора.
  const addPhotos = (files: File[]) => {
    if (!files.length) return;
    setUploading((n) => n + files.length);
    const job = async () => {
      for (const f of files) {
        try {
          const { blob, ext } = await preparePhoto(f);
          await uploadImage(blob, URL.createObjectURL(blob), ext);
        } catch (e: any) {
          notice(t("Could not attach {name}: {error}", { name: f.name, error: e?.message ?? String(e) }));
        } finally {
          setUploading((n) => n - 1);
        }
      }
    };
    uploads.current = uploads.current.then(job);
  };
  const hasFiles = (e: React.DragEvent) => e.dataTransfer.types.includes("Files");

  const uploadImage = async (png: Blob, url: string, ext: string) => {
    const dir = `${ctx.cwd ?? CWD}/.paddock/uploads/${threadIdRef.current ?? "new"}`;
    const path = `${dir}/${new Date().toISOString().replace(/[:.]/g, "-").slice(0, 23)}.${ext}`;
    const bytes = new Uint8Array(await png.arrayBuffer());
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    await api.request("fs/createDirectory", { path: dir, recursive: true });
    await api.request("fs/writeFile", { path, dataBase64: btoa(bin) });
    setImages((is) => [...is, { path, url }]);
  };

  // Поправили вставку: число строк в токене меняется вместе с текстом.
  const savePaste = (n: number, text: string) => {
    const p = pastes.find((x) => x.n === n);
    if (!p) return;
    if (!text.trim()) return removePaste(n);
    const next = { n, text, lines: text.split("\n").length };
    const c = runtime.thread.composer;
    c.setText(c.getState().text.replace(pasteToken(p), pasteToken(next)));
    setPastes((ps) => ps.map((x) => (x.n === n ? next : x)));
  };
  // Развернуть: текст встаёт в поле на место токена. Токен стёрли руками — дописываем в конец.
  const inlinePaste = (n: number, text: string) => {
    const p = pastes.find((x) => x.n === n);
    if (!p) return;
    const c = runtime.thread.composer;
    const cur = c.getState().text;
    c.setText(cur.includes(pasteToken(p)) ? cur.replace(pasteToken(p), () => text) : [cur, text].filter(Boolean).join("\n"));
    setPastes((ps) => ps.filter((x) => x.n !== n));
    paneRef.current?.querySelector<HTMLTextAreaElement>(".composer textarea")?.focus();
  };
  const pasteTitle = (p: { n: number; lines: number }) => t("Pasted text #{n}, lines: {lines}", { n: p.n, lines: p.lines });
  const removePaste = (n: number) => {
    const p = pastes.find((x) => x.n === n);
    if (!p) return;
    const c = runtime.thread.composer;
    c.setText(c.getState().text.replace(pasteToken(p), ""));
    setPastes((ps) => ps.filter((x) => x.n !== n));
  };

  // Ответить на выделенное: выделил кусок ответа → кнопка → цитата «> …» в поле ввода, текст заодно в буфере (как мод quote-reply).
  const paneRef = useRef<HTMLElement>(null);
  const [quote, setQuote] = useState<{ text: string; x: number; y: number } | null>(null);
  const onMouseUp = () => {
    const sel = window.getSelection();
    const text = sel?.toString().trim() ?? "";
    if (!sel || !text || !viewport.current?.contains(sel.anchorNode)) return setQuote(null);
    const r = sel.getRangeAt(0).getBoundingClientRect();
    const box = paneRef.current!.getBoundingClientRect();
    setQuote({ text, x: Math.min(Math.max(r.left - box.left + r.width / 2, 90), box.width - 90), y: r.top - box.top - 8 });
  };
  const replyToQuote = () => {
    if (!quote) return;
    navigator.clipboard?.writeText(quote.text).catch(() => {});
    const c = runtime.thread.composer;
    const cur = c.getState().text;
    c.setText(`${quote.text.split("\n").map((l) => `> ${l}`).join("\n")}\n\n${cur}`);
    setQuote(null);
    window.getSelection()?.removeAllRanges();
    setTimeout(() => paneRef.current?.querySelector<HTMLTextAreaElement>(".composer textarea")?.focus(), 0);
  };

  // Command hints: typing "/" lists commands; ↑↓ pick, Tab or Enter completes, Esc hides.
  const [draft, setDraft] = useState("");
  const [hint, setHint] = useState(0);
  const [hintsOff, setHintsOff] = useState(false);
  useEffect(() => { return runtime.thread.composer.subscribe(() => {
    const text = runtime.thread.composer.getState().text;
    setDraft((d) => {
      if (d !== text) { setHint(0); setHintsOff(false); }
      return text;
    });
  }); }, [runtime]);
  const hints = hintsOff ? null : suggest(draft);
  const complete = (c: SlashCommand) => runtime.thread.composer.setText(`/${c.name}${c.args ? " " : ""}`);
  const sendNow = () => {
    const text = runtime.thread.composer.getState().text.trim();
    if (!text && !images.length && !uploading) return;
    runtime.thread.composer.setText("");
    void startTurn(text);
  };
  const onComposerKey = (e: React.KeyboardEvent) => {
    // A finished command goes straight to runCommand, also while a turn is running (the composer would not send then).
    if (e.key === "Enter" && !e.shiftKey && !images.length && (draft.startsWith("!") ? draft.trim().length > 1 : !!parse(draft)) && !(hints && draft.slice(1) !== hints[hint]?.name)) {
      e.preventDefault();
      const text = draft.trim();
      runtime.thread.composer.setText("");
      void runCommand(text);
      return;
    }
    // Агент работает: штатное поле assistant-ui отправку блокирует, поэтому дописываем в ход сами.
    if (running && !hints && e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      sendNow();
      return;
    }
    if (!hints) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setHint((h) => (h + (e.key === "ArrowDown" ? 1 : hints.length - 1)) % hints.length);
    } else if (e.key === "Tab" || (e.key === "Enter" && !e.shiftKey && draft.slice(1) !== hints[hint]?.name)) {
      e.preventDefault();
      complete(hints[hint] ?? hints[0]);
    } else if (e.key === "Escape") setHintsOff(true);
  };

  // «Нарисовать»: у Codex встроенный генератор, достаточно попросить словами.
  const startDrawing = () => {
    const c = runtime.thread.composer;
    const cur = c.getState().text.trim();
    c.setText(cur ? `${t("Draw a picture")}: ${cur}` : `${t("Draw a picture")}: `);
    paneRef.current?.querySelector<HTMLTextAreaElement>(".composer textarea")?.focus();
  };
  const draftText = (text: string) => {
    runtime.thread.composer.setText(text);
    paneRef.current?.querySelector<HTMLTextAreaElement>(".composer textarea")?.focus();
  };
  const sendButton = "grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[var(--accent)] to-[var(--accent-2)] text-black shadow-[0_0_18px_-4px_var(--accent)] transition-opacity disabled:opacity-30 disabled:shadow-none";
  const composer = (
    <div className="relative space-y-2">
      {hints && (
        <div className="absolute inset-x-0 bottom-full z-30 mb-1 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--panel)] py-1 shadow-xl shadow-black/40" data-slash-hints>
          {hints.map((c, i) => (
            <button key={c.name} onMouseDown={(e) => e.preventDefault()} onClick={() => complete(c)} onMouseEnter={() => setHint(i)}
              className={`flex w-full items-baseline gap-3 px-3 py-1.5 text-left text-sm ${i === hint ? "bg-[var(--panel-2)]" : ""}`}>
              <span className="shrink-0 font-mono text-[var(--accent)]">/{c.name}{c.args && <span className="text-[var(--faint)]"> {c.args}</span>}</span>
              <span className="truncate text-[var(--muted)]">{c.description()}</span>
            </button>
          ))}
        </div>
      )}
      {approvals.map((req) => <Approval key={req.id} req={req} onAnswer={answer} />)}
      <ComposerPrimitive.Root
        onDragOver={(e) => { if (hasFiles(e)) { e.preventDefault(); setDropping(true); } }}
        onDragLeave={() => setDropping(false)}
        onDrop={(e) => { if (!hasFiles(e)) return; e.preventDefault(); setDropping(false); addPhotos([...e.dataTransfer.files].filter((f) => f.type.startsWith("image/"))); }}
        className={`composer rounded-2xl border bg-[var(--panel)] p-2 transition-colors focus-within:border-[var(--accent)]/40 ${dropping ? "border-[var(--accent)]" : "border-[var(--border)]"}`}>
        {/* Без HEIC в списке iPhone сам отдаёт снимки в JPEG. */}
        <input ref={photoInput} type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple hidden data-photo-input
          onChange={(e) => { addPhotos([...(e.target.files ?? [])]); e.target.value = ""; }} />
        {(images.length > 0 || pastes.length > 0 || uploading > 0) && (
          <div className="flex flex-wrap items-center gap-1.5 px-1.5 pt-1" data-attachments>
            {images.map((im) => (
              <span key={im.path} className="group/att relative">
                <img src={im.url} alt="" title={im.path} className="h-14 w-14 rounded-lg border border-[var(--border)] object-cover" />
                <button onClick={() => setImages((is) => is.filter((x) => x.path !== im.path))} title={t("Remove")}
                  className="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-[var(--panel-2)] text-[var(--muted)] opacity-0 shadow group-hover/att:opacity-100 pointer-coarse:opacity-100">
                  <Icon name="plus" size={11} className="rotate-45" />
                </button>
              </span>
            ))}
            {Array.from({ length: uploading }, (_, i) => <span key={`up${i}`} title={t("Uploading…")} className="h-14 w-14 animate-pulse rounded-lg bg-[var(--panel-2)]" />)}
            {pastes.map((p) => (
              <span key={p.n} data-paste-chip
                className="flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--panel-2)] py-1 pl-2 pr-1 text-xs text-[var(--muted)]">
                <button type="button" onClick={() => setViewing(p.n)} title={t("Open and edit")} data-paste-open className="flex items-center gap-1.5 hover:text-[var(--accent)]">
                  <Icon name="file" size={12} />{pasteTitle(p)}
                </button>
                <button type="button" aria-label={t("Remove")} onClick={() => removePaste(p.n)} title={t("Remove")} className="rounded p-0.5 hover:text-[var(--fg)]">
                  <Icon name="plus" size={11} className="rotate-45" />
                </button>
              </span>
            ))}
          </div>
        )}
        <ComposerPrimitive.Input
          onPaste={onPaste}
          onKeyDown={onComposerKey}
          autoFocus={active}
          placeholder={connected ? (running ? t("Add while the agent works…") : t("What should we do?")) : t("No connection to codex…")}
          className={`${compact ? "max-h-40 min-h-9" : "max-h-60 min-h-11"} w-full resize-none bg-transparent px-2.5 py-2 leading-relaxed outline-none placeholder:text-[var(--faint)]`}
        />
        <div className="flex items-center gap-2 px-1">
          <button type="button" disabled={!connected} onClick={() => photoInput.current?.click()} title={t("Attach photos")} aria-label={t("Attach photos")} data-attach
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-[var(--muted)] hover:bg-[var(--panel-2)] hover:text-[var(--fg)] disabled:opacity-30">
            <Icon name="image" size={18} />
          </button>
          <button type="button" onClick={startDrawing} title={t("Draw a picture")} aria-label={t("Draw a picture")} data-draw
            className="-ml-1 grid h-9 w-9 shrink-0 place-items-center rounded-full text-[var(--muted)] hover:bg-[var(--panel-2)] hover:text-[var(--fg)]">
            <Icon name="sparkle" size={18} />
          </button>
          <span className="flex min-w-0 items-center gap-1.5 truncate rounded-lg border border-[var(--border)] px-2.5 py-1 font-mono text-xs text-[var(--muted)]" title={t("Codex working folder")}>
            <Icon name="folder" size={13} className="shrink-0 text-[var(--blue)]" />
            <span className="truncate">{ctx.cwd ?? CWD}</span>
            {ctx.branch && (
              <>
                <Icon name="branch" size={12} className="ml-1 shrink-0 text-[var(--teal)]" />
                {ctx.branch}
              </>
            )}
          </span>
          <span className="flex-1" />
          <ThreadPrimitive.If running={false}>
            {!draft.trim() && (images.length > 0 || uploading > 0) ? (
              // Одни фото без текста: штатная кнопка при пустом поле неактивна.
              <button type="button" onClick={() => void startTurn("")} title={t("Send")} data-send-photos className={sendButton}>
                <Icon name="arrowUp" size={18} strokeWidth={2.25} />
              </button>
            ) : (
              <ComposerPrimitive.Send className={sendButton}>
                <Icon name="arrowUp" size={18} strokeWidth={2.25} />
              </ComposerPrimitive.Send>
            )}
          </ThreadPrimitive.If>
          <ThreadPrimitive.If running>
            {(draft.trim() || images.length > 0 || uploading > 0) && (
              <button type="button" onClick={sendNow} title={t("Send")} aria-label={t("Send")} data-send-steer className={sendButton}>
                <Icon name="arrowUp" size={18} strokeWidth={2.25} />
              </button>
            )}
            <ComposerPrimitive.Cancel className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-[var(--accent)]/50 text-[var(--accent)]" title={t("Stop")}>
              <Icon name="stop" size={14} fill="currentColor" />
            </ComposerPrimitive.Cancel>
          </ThreadPrimitive.If>
        </div>
      </ComposerPrimitive.Root>
      <StatusBar model={shown?.model ?? null} effort={shown?.effort ?? null} cwd={ctx.cwd} branch={ctx.branch} usage={usage} limits={limits} connected={connected}
        extra={connected && ctx.cwd ? <SessionTools request={api.request} cwd={ctx.cwd} commands={commands} /> : null} />
    </div>
  );

  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <ImageReader.Provider value={readImage}>
      <section ref={paneRef} onMouseDown={onFocus} onFocusCapture={onFocus} onMouseUp={onMouseUp}
        className={`relative flex min-h-0 min-w-0 flex-1 flex-col ${compact ? `border-t-2 ${active ? "border-[var(--accent)]" : "border-transparent"}` : ""}`}>
        <header className="flex h-12 shrink-0 items-center gap-1 border-b border-[var(--border)]/60 px-2">
          {compact && (
            <button onPointerDown={onGrip} title={t("Drag to swap panes")} data-grip
              className="cursor-grab touch-none rounded-md p-1 text-[var(--faint)] hover:bg-[var(--panel)] hover:text-[var(--fg)] active:cursor-grabbing">
              <Icon name="grip" size={14} strokeWidth={3} />
            </button>
          )}
          {compact && (
            <span className="flex min-w-0 items-center gap-2 pl-1 pr-1">
              <span title={running ? t("working") : t("done")}
                className={`h-2 w-2 shrink-0 rounded-full ${running ? "animate-pulse bg-[var(--accent)] shadow-[0_0_8px_var(--accent)]" : threadId ? "bg-[var(--green)]" : "bg-[var(--faint)]"}`} />
              <span className="max-w-[16rem] truncate text-sm text-[var(--muted)]">{title ?? t("New chat")}</span>
            </span>
          )}
          <ModelPicker models={[...models, ...ndModels]} value={shown} onChange={choose} />
          <span className="flex-1" />
          {closable && (
            <button onClick={(e) => { e.stopPropagation(); onClose(); }} title={t("Close pane")}
              className="rounded-md p-1.5 text-[var(--faint)] hover:bg-[var(--panel)] hover:text-[var(--fg)]">
              <Icon name="plus" size={15} className="rotate-45" />
            </button>
          )}
        </header>

        <ThreadPrimitive.Root className="flex min-h-0 flex-1 flex-col">
          {empty && compact ? (
            // В сетке поле ввода всегда внизу — чтобы в ряду окон оно стояло на одной высоте.
            <>
              <div className="glow flex flex-1 items-center justify-center px-4">
                <h1 className="text-center text-xl font-semibold tracking-tight">{t("Where were we,")}</h1>
              </div>
              <div className="w-full px-3 pb-3">{composer}</div>
            </>
          ) : empty ? (
            <div className={`glow flex flex-1 flex-col items-center justify-center px-4 ${compact ? "pb-6" : "pb-24"}`}>
              {firstRun ? (
                <Welcome disabled={!connected} onMeet={() => void startTurn(t("Let's get acquainted"))} onDraft={draftText} />
              ) : (
                <h1 className={`mb-5 text-center font-semibold tracking-tight ${compact ? "text-xl" : "text-2xl md:text-[28px]"}`}>{t("Where were we,")}</h1>
              )}
              <div className={`w-full ${compact ? "max-w-xl" : "max-w-3xl"}`}>{composer}</div>
              {news && !firstRun && (
                <button type="button" onClick={onNews} data-news
                  className="mt-4 flex max-w-full items-center gap-2 rounded-full border border-[var(--border)] px-4 py-2 text-sm text-[var(--muted)] hover:text-[var(--fg)]">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]" /><span className="truncate">{t("New from the agent")}: {news}</span>
                </button>
              )}
            </div>
          ) : (
            <>
              <ThreadPrimitive.Viewport ref={viewport} className={`flex-1 overflow-y-auto px-4 ${compact ? "py-4" : "py-8"}`}>
                <div className={`mx-auto ${width} ${compact ? "space-y-5" : "space-y-7"}`}>
                  <ThreadPrimitive.Messages components={{ UserMessage, AssistantMessage, UserEditComposer }} />
                </div>
              </ThreadPrimitive.Viewport>
              <div className={`mx-auto w-full ${width} px-3 pb-3`}>{composer}</div>
            </>
          )}
        </ThreadPrimitive.Root>
        {quote && (
          <button onMouseDown={(e) => e.preventDefault()} onClick={replyToQuote} data-quote-reply
            className="absolute z-30 flex -translate-x-1/2 -translate-y-full items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--panel)] px-2.5 py-1.5 text-xs shadow-xl shadow-black/50 hover:border-[var(--accent)]/60"
            style={{ left: quote.x, top: quote.y }}>
            <span className="text-[var(--accent)]">❝</span> {t("Reply to selection")}
          </button>
        )}
        {viewed && <PasteView key={viewed.n} text={viewed.text} title={pasteTitle(viewed)} onSave={(text) => savePaste(viewed.n, text)} onInline={(text) => inlinePaste(viewed.n, text)} onClose={() => setViewing(null)} />}
        {editing && <ImageEditor src={editing} onCancel={() => setEditing(null)} onDone={(png, url) => void saveImage(png, url)} />}
      </section>
      </ImageReader.Provider>
    </AssistantRuntimeProvider>
  );
});
