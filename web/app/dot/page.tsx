"use client";
// Dot — один постоянный агент на пользователя (как Dots у OpenAI), поверх того же Codex app-server, что и кокпит.
// Модель не выбирается: берём верхнюю модель из model/list и предпоследний уровень reasoning из её списка.
// В ленте вперемешку: разговор с агентом и то, что он сделал сам в фоне (proactive-<user>).
import { useEffect, useRef, useState } from "react";
import { CodexClient } from "@/lib/codex-client";

type Msg = { id: string; role: "user" | "dot" | "background"; text: string; at: number; job?: string };
type Section = "dot" | "space" | "connectors" | "jobs";
const THREAD_KEY = "opencomma.dot.thread";

function pickModel(list: any[]): { model: string; effort: string | null } | null {
  const ms = list.filter((m) => !m.hidden);
  const top = ms.find((m) => m.isDefault) ?? ms[0];
  if (!top) return null;
  const efforts: string[] = (top.supportedReasoningEfforts ?? []).map((e: any) => e.reasoningEffort ?? e);
  return { model: top.model, effort: efforts.length > 1 ? efforts[efforts.length - 2] : efforts[0] ?? null };
}

export default function DotPage() {
  const [section, setSection] = useState<Section>("dot");
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [bg, setBg] = useState<Msg[]>([]);
  const [jobs, setJobs] = useState<any[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [sel, setSel] = useState<{ model: string; effort: string | null } | null>(null);
  const client = useRef<CodexClient | null>(null);
  const thread = useRef<string | null>(null);
  const turn = useRef<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const c = new CodexClient(
      (method, p) => {
        if (p?.threadId !== thread.current) return;
        if (method === "item/agentMessage/delta")
          setMsgs((ms) => {
            const i = ms.findIndex((m) => m.id === p.itemId);
            if (i < 0) return [...ms, { id: p.itemId, role: "dot", text: p.delta, at: Date.now() }];
            const next = [...ms];
            next[i] = { ...next[i], text: next[i].text + p.delta };
            return next;
          });
        if (method === "turn/completed") { turn.current = null; setBusy(false); }
      },
      // Approvals в Dot: деструктивное всегда спрашивает (execpolicy харнесса), здесь — отказ с просьбой написать текстом.
      (req) => c.respond(req.id, { decision: "decline" }),
      () => {},
    );
    client.current = c;
    (async () => {
      await c.connect();
      const list = await c.request("model/list", {});
      setSel(pickModel(list.data));
      const saved = localStorage.getItem(THREAD_KEY);
      if (saved) {
        try {
          await c.request("thread/resume", { threadId: saved });
          thread.current = saved;
          const t = await c.request("thread/turns/list", { threadId: saved });
          const hist: Msg[] = [];
          for (const turn of t.data ?? t.turns ?? [])
            for (const it of turn.items ?? []) {
              if (it.type === "userMessage") hist.push({ id: it.id, role: "user", text: (it.content ?? []).map((x: any) => x.text ?? "").join(""), at: 0 });
              if (it.type === "agentMessage") hist.push({ id: it.id, role: "dot", text: it.text ?? "", at: 0 });
            }
          setMsgs(hist);
        } catch { localStorage.removeItem(THREAD_KEY); }
      }
    })().catch(() => {});
    const poll = async () => {
      const r = await fetch("/api/proactive").then((x) => x.json()).catch(() => null);
      if (!r) return;
      setJobs(r.jobs);
      setBg(r.runs.map((x: any) => ({ id: `${x.job}-${x.at}`, role: "background", job: x.job, text: x.text.replace(/^# .*\n+/, ""), at: Date.parse(x.at.replace(/T(\d+)-(\d+)-(\d+)-(\d+)Z/, "T$1:$2:$3.$4Z")) || 0 })));
    };
    poll();
    const t = setInterval(poll, 30_000);
    return () => { clearInterval(t); c.close(); };
  }, []);

  useEffect(() => bottom.current?.scrollIntoView({ behavior: "smooth" }), [msgs.length, bg.length]);

  const send = async () => {
    const text = input.trim();
    const c = client.current;
    if (!text || !c) return;
    setInput("");
    setMsgs((ms) => [...ms, { id: `u-${Date.now()}`, role: "user", text, at: Date.now() }]);
    const items = [{ type: "text", text, text_elements: [] }];
    if (busy && thread.current && turn.current) {
      // steering: дописываем в идущий ход, не дожидаясь конца
      const ok = await c.request("turn/steer", { threadId: thread.current, expectedTurnId: turn.current, input: items })
        .then(() => true, () => false);
      if (ok) return;
    }
    setBusy(true);
    if (!thread.current) {
      const r = await c.request("thread/start", { cwd: "/workspace", model: sel?.model });
      thread.current = r.thread.id;
      localStorage.setItem(THREAD_KEY, r.thread.id);
    }
    await c.request("turn/start", { threadId: thread.current, input: items, model: sel?.model, effort: sel?.effort })
      .then((r: any) => {
        const id = r?.turn?.id ?? null;
        turn.current = id;
        // Лимит одного хода — 2 часа: дальше прерываем, чтобы агент не крутился бесконечно.
        if (id) setTimeout(() => {
          if (turn.current === id) c.request("turn/interrupt", { threadId: thread.current, turnId: id }).catch(() => {});
        }, 2 * 60 * 60_000);
      }, () => setBusy(false));
  };

  const feed = [...msgs.map((m, i) => ({ ...m, at: m.at || i })), ...bg].sort((a, b) => a.at - b.at);
  const nav: [Section, string][] = [["dot", "Dot"], ["space", "Пространство"], ["connectors", "Подключения"], ["jobs", "Фоновые задачи"]];

  return (
    <div className="flex h-screen bg-[#0d0d0d] text-[#ececec]">
      <aside className="w-72 shrink-0 border-r border-white/5 bg-[#171717] p-3 flex flex-col gap-1">
        <div className="px-3 py-2 text-lg font-semibold">OpenComma</div>
        {nav.map(([k, label]) => (
          <button key={k} onClick={() => setSection(k)}
            className={`text-left rounded-lg px-3 py-2 text-sm ${section === k ? "bg-white/10" : "hover:bg-white/5"}`}>{label}</button>
        ))}
        <a href="/" className="mt-auto rounded-lg px-3 py-2 text-sm text-white/50 hover:bg-white/5">Кокпит (4 чата) →</a>
        <div className="px-3 pb-1 text-xs text-white/40">{sel ? `${sel.model} · ${sel.effort ?? "—"}` : "модель…"}</div>
      </aside>

      <main className="flex-1 flex flex-col min-w-0">
        {section === "dot" && (
          <>
            <div className="flex-1 overflow-y-auto">
              <div className="mx-auto max-w-3xl px-6 py-8 flex flex-col gap-4">
                {feed.length === 0 && <div className="text-center text-white/40 mt-24">Dot работает и без вас: смотрит, что нового, и приносит сюда. Напишите что угодно.</div>}
                {feed.map((m) => (
                  <div key={m.id} className={m.role === "user" ? "self-end max-w-[80%] rounded-3xl bg-[#1d8cf8] px-5 py-3 whitespace-pre-wrap"
                    : "self-start max-w-[85%] rounded-3xl bg-[#1f1f1f] px-5 py-3 whitespace-pre-wrap"}>
                    {m.role === "background" && <div className="mb-1 text-xs text-white/40">в фоне · {m.job}</div>}
                    {m.text}
                  </div>
                ))}
                {busy && <div className="self-start text-white/40 text-sm">Dot думает…</div>}
                <div ref={bottom} />
              </div>
            </div>
            <div className="mx-auto w-full max-w-3xl px-6 pb-6">
              <div className="flex items-center gap-2 rounded-full bg-[#1f1f1f] px-5 py-3">
                <input value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => e.key === "Enter" && send()}
                  placeholder="Отправить сообщение" className="flex-1 bg-transparent outline-none" />
                <button onClick={send} title={busy ? "Дописать в текущий ход" : "Отправить"} className="h-9 w-9 rounded-full bg-[#1d8cf8] disabled:opacity-40">↑</button>
              </div>
            </div>
          </>
        )}
        {section === "jobs" && (
          <div className="mx-auto max-w-3xl w-full px-6 py-8">
            <h1 className="text-xl font-semibold mb-4">Фоновые задачи</h1>
            {jobs.map((j) => (
              <div key={j.id} className="rounded-xl bg-[#1f1f1f] p-4 mb-3">
                <div className="flex justify-between text-sm"><b>{j.id}</b><span className="text-white/50">{j.cron} · {j.enabled ? "включена" : "выключена"}</span></div>
                <div className="mt-2 text-sm text-white/70">{j.prompt}</div>
                {j.last && <div className="mt-2 text-xs text-white/40">последний запуск {j.last.at} · {j.last.ok ? "ok" : "ошибка"}</div>}
              </div>
            ))}
          </div>
        )}
        {section === "space" && (
          <div className="mx-auto max-w-3xl w-full px-6 py-8 text-white/80">
            <h1 className="text-xl font-semibold mb-4">Пространство</h1>
            <p>Всё, что Dot знает о вас: онтология в <code>/workspace/me</code> (markdown + git, формат ontoship). Люди, проекты, предпочтения, привычки, цели, дни и предложения в inbox. Граф собирает ночная задача <code>curate</code>.</p>
          </div>
        )}
        {section === "connectors" && (
          <div className="mx-auto max-w-3xl w-full px-6 py-8 text-white/80 flex flex-col gap-3">
            <h1 className="text-xl font-semibold">Подключения</h1>
            {[
              ["Bitrix24", "Входящий вебхук портала (scope im): Dot раз в 30 минут забирает новые диалоги. importers/bitrix24.mjs"],
              ["Telegram, архив", "Экспорт из Telegram Desktop (JSON) → положить в /workspace/inbox/telegram. importers/telegram-export.mjs"],
              ["Telegram, живая сессия", "Браузер в контейнере: открываете web.telegram.org через noVNC и входите по QR, профиль остаётся у Dot. См. README"],
              ["ChatGPT", "Экспорт данных (conversations.json) → /workspace/inbox/chatgpt. importers/chatgpt-export.mjs"],
            ].map(([t, d]) => (
              <div key={t} className="rounded-xl bg-[#1f1f1f] p-4"><b>{t}</b><div className="text-sm text-white/60 mt-1">{d}</div></div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
