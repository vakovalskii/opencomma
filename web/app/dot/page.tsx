"use client";
// OpenComma — один постоянный агент на пользователя (как Dots у OpenAI), поверх того же Codex app-server, что и кокпит.
// Модель не выбирается: берём верхнюю модель из model/list и предпоследний уровень reasoning из её списка.
// В ленте вперемешку: разговор с агентом и то, что он сделал сам в фоне (proactive-<user>).
import { useEffect, useRef, useState } from "react";
import { CodexClient } from "@/lib/codex-client";
import { authClient } from "@/lib/auth-client";
import { TwoFactor, ProxyTab } from "@/components/settings";

type Kind = "text" | "cmd" | "file" | "web" | "image" | "plan" | "tool" | "attach";
type Msg = { id: string; role: "user" | "dot" | "background"; text: string; at: number; job?: string; kind?: Kind; img?: string; meta?: string };
type Section = "dot" | "space" | "connectors" | "jobs" | "reports" | "proxy" | "browser";
const THREAD_KEY = "opencomma.dot.thread";

function pickModel(list: any[]): { model: string; effort: string | null } | null {
  const ms = list.filter((m) => !m.hidden);
  const top = ms.find((m) => m.isDefault) ?? ms[0];
  if (!top) return null;
  const efforts: string[] = (top.supportedReasoningEfforts ?? []).map((e: any) => e.reasoningEffort ?? e);
  return { model: top.model, effort: efforts.length > 1 ? efforts[efforts.length - 2] : efforts[0] ?? null };
}

// Нативные элементы Codex → карточки ленты. Картинки читаем из контейнера через fs/readFile.
function itemToMsg(it: any): Msg | null {
  const base = { id: it.id, role: "dot" as const, at: Date.now() };
  switch (it.type) {
    case "commandExecution":
      return { ...base, kind: "cmd", text: it.command ?? "", meta: `${it.exitCode ?? "…"} · ${it.durationMs ? Math.round(it.durationMs / 100) / 10 + " с" : ""}`, img: undefined,
        job: (it.aggregatedOutput ?? "").slice(-1500) };
    case "fileChange":
      return { ...base, kind: "file", text: (it.changes ?? []).map((c: any) => `${c.kind?.type ?? c.kind ?? "edit"} ${c.path}`).join("\n") };
    case "webSearch":
      return { ...base, kind: "web", text: it.query ?? it.action?.query ?? "поиск" };
    case "imageGeneration":
      return { ...base, kind: "image", text: it.revisedPrompt ?? "", meta: it.savedPath ?? "", img: it.failure ? undefined : "pending" };
    case "imageView":
      return { ...base, kind: "image", text: "смотрит картинку", meta: it.path, img: "pending" };
    case "plan":
      return { ...base, kind: "plan", text: it.text ?? "" };
    case "mcpToolCall":
    case "dynamicToolCall":
      return { ...base, kind: "tool", text: `${it.server ?? it.namespace ?? ""} ${it.tool}`.trim(), meta: it.status };
  }
  return null;
}

const toB64 = (f: File) => new Promise<string>((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(String(r.result).split(",")[1] ?? "");
  r.onerror = rej;
  r.readAsDataURL(f);
});

export default function DotPage() {
  const [section, setSection] = useState<Section>("dot");
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [bg, setBg] = useState<Msg[]>([]);
  const [jobs, setJobs] = useState<any[]>([]);
  const [input, setInput] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [rec, setRec] = useState<MediaRecorder | null>(null);
  // После первого входа предлагаем 2FA, пока её не включат или не отложат на неделю.
  const session = authClient.useSession();
  const user = session.data?.user as { email?: string; twoFactorEnabled?: boolean } | undefined;
  const [later, setLater] = useState(true);
  // 2FA не навязываем окном: включается в настройках.
  const ask2fa = false && !!user && !later;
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
        if (method === "item/completed" && p.item) {
          const m = itemToMsg(p.item);
          if (m) { setMsgs((ms) => [...ms.filter((x) => x.id !== m.id), m]); if (m.img === "pending") loadImg(m); }
        }
        if (method === "turn/completed") { turn.current = null; setBusy(false); }
      },
      // Approvals в OpenComma: деструктивное всегда спрашивает (execpolicy харнесса), здесь — отказ с просьбой написать текстом.
      (req) => c.respond(req.id, { decision: "decline" }),
      () => {},
    );
    client.current = c;
    const loadImg = async (m: Msg) => {
      if (!m.meta) return;
      const r = await c.request("fs/readFile", { path: m.meta }).catch(() => null);
      const ext = m.meta.split(".").pop()?.toLowerCase();
      const mime = ext === "jpg" || ext === "jpeg" ? "image/jpeg" : ext === "webp" ? "image/webp" : "image/png";
      setMsgs((ms) => ms.map((x) => (x.id === m.id ? { ...x, img: r ? `data:${mime};base64,${r.dataBase64}` : undefined } : x)));
    };
    (async () => {
      await c.connect();
      const list = await c.request("model/list", {});
      setSel(pickModel(list.data));
      // Номер треда браузер помнит по домену; на новом домене или устройстве берём разговор с сервера:
      // тред с именем «OpenComma», иначе самый свежий.
      let saved = localStorage.getItem(THREAD_KEY);
      if (!saved) {
        const l = await c.request("thread/list", { limit: 30 }).catch(() => null);
        const ts: any[] = l?.data ?? [];
        saved = (ts.find((x) => x.name === "OpenComma") ?? ts[0])?.id ?? null;
        if (saved) localStorage.setItem(THREAD_KEY, saved);
      }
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
              else { const m = itemToMsg(it); if (m) { m.at = 0; hist.push(m); } }
            }
          setMsgs(hist);
          hist.filter((m) => m.img === "pending").forEach(loadImg);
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

  useEffect(() => { bottom.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs.length, bg.length]);

  const send = async () => {
    const text = input.trim();
    const c = client.current;
    if ((!text && !files.length) || !c) return;
    setInput("");
    const att = files;
    setFiles([]);
    const items: any[] = [];
    // Вложения: кладём в /workspace/uploads через fs/writeFile и отдаём агенту нативно (localImage / localAudio).
    for (const f of att) {
      const path = `/workspace/uploads/${Date.now()}-${f.name.replace(/[^\w.\-]+/g, "_")}`;
      const b64 = await toB64(f);
      await c.request("fs/createDirectory", { path: "/workspace/uploads", recursive: true }).catch(() => {});
      await c.request("fs/writeFile", { path, dataBase64: b64 });
      if (f.type.startsWith("image/")) items.push({ type: "localImage", path });
      else if (f.type.startsWith("audio/")) items.push({ type: "localAudio", path });
      else items.push({ type: "mention", name: f.name, path });
      setMsgs((ms) => [...ms, { id: `a-${path}`, role: "user", kind: "attach", text: f.name, at: Date.now(),
        img: f.type.startsWith("image/") ? `data:${f.type};base64,${b64}` : undefined }]);
    }
    if (text) {
      items.push({ type: "text", text, text_elements: [] });
      setMsgs((ms) => [...ms, { id: `u-${Date.now()}`, role: "user", text, at: Date.now() }]);
    }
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
      c.request("thread/name/set", { threadId: r.thread.id, name: "OpenComma" }).catch(() => {});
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

  // Голос: запись в браузере → webm-файл → вложение localAudio (Codex понимает аудио нативно).
  const toggleRec = async () => {
    if (rec) { rec.stop(); setRec(null); return; }
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true }).catch(() => null);
    if (!stream) return;
    const r = new MediaRecorder(stream);
    const chunks: Blob[] = [];
    r.ondataavailable = (e) => chunks.push(e.data);
    r.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      setFiles((fs) => [...fs, new File([new Blob(chunks, { type: r.mimeType })], `voice-${Date.now()}.webm`, { type: r.mimeType || "audio/webm" })]);
    };
    r.start();
    setRec(r);
  };

  const feed = [...msgs.map((m, i) => ({ ...m, at: m.at || i })), ...bg.filter((b: any) => b.job === "morning")].sort((a, b) => a.at - b.at);
  const nav: [Section, string][] = [["dot", "Чат"], ["space", "Пространство"], ["connectors", "Подключения"], ["reports", "Отчёты агента"], ["jobs", "Фоновые задачи"], ["browser", "Браузер"], ["proxy", "Прокси"]];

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
        {ask2fa && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70">
            <div className="w-[440px] rounded-2xl bg-[#171717] p-6 flex flex-col gap-3">
              <h2 className="text-lg font-semibold">Защитите свой OpenComma</h2>
              <p className="text-sm text-white/60">OpenComma видит ваши переписки и работает от вашего имени. Включите вход по коду из приложения (Authy, Google Authenticator, 1Password) — это займёт минуту.</p>
              <TwoFactor email={user?.email ?? ""} />
              <button className="self-end text-sm text-white/40 hover:text-white/70"
                onClick={() => { localStorage.setItem("opencomma.2fa.later", String(Date.now() + 7 * 86400_000)); setLater(true); }}>Закрыть (напомню через неделю)</button>
            </div>
          </div>
        )}
        {section === "dot" && (
          <>
            <div className="flex-1 overflow-y-auto">
              <div className="mx-auto max-w-3xl px-6 py-8 flex flex-col gap-4">
                {feed.length === 0 && <div className="text-center text-white/40 mt-24">OpenComma работает и без вас: смотрит, что нового, и приносит сюда. Напишите что угодно.</div>}
                {feed.map((m) => <Card key={m.id} m={m} />)}
                {busy && <div className="self-start text-white/40 text-sm">OpenComma думает…</div>}
                <div ref={bottom} />
              </div>
            </div>
            <div className="mx-auto w-full max-w-3xl px-6 pb-6">
              {files.length > 0 && (
                <div className="mb-2 flex flex-wrap gap-2">
                  {files.map((f, i) => (
                    <span key={i} className="rounded-full bg-white/10 px-3 py-1 text-xs">
                      {f.type.startsWith("audio/") ? "🎙" : f.type.startsWith("image/") ? "🖼" : "📎"} {f.name}
                      <button className="ml-2 text-white/50" onClick={() => setFiles((fs) => fs.filter((_, j) => j !== i))}>×</button>
                    </span>
                  ))}
                </div>
              )}
              <div className="flex items-center gap-2 rounded-full bg-[#1f1f1f] px-5 py-3"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => { e.preventDefault(); setFiles((fs) => [...fs, ...Array.from(e.dataTransfer.files)]); }}>
                <label title="Картинка, аудио или файл" className="cursor-pointer text-white/60 hover:text-white">＋
                  <input type="file" multiple hidden accept="image/*,audio/*,*/*"
                    onChange={(e) => { setFiles((fs) => [...fs, ...Array.from(e.target.files ?? [])]); e.target.value = ""; }} />
                </label>
                <input value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => e.key === "Enter" && send()}
                  onPaste={(e) => { const fl = Array.from(e.clipboardData.files); if (fl.length) setFiles((fs) => [...fs, ...fl]); }}
                  placeholder="Сообщение, картинка или голос — OpenComma умеет генерировать картинки, искать, работать с файлами" className="flex-1 bg-transparent outline-none" />
                <button onClick={toggleRec} title={rec ? "Остановить запись" : "Голосовое"} className={`text-lg ${rec ? "text-red-400 animate-pulse" : "text-white/60 hover:text-white"}`}>🎙</button>
                <button onClick={send} title={busy ? "Дописать в текущий ход" : "Отправить"} className="h-9 w-9 rounded-full bg-[#1d8cf8] disabled:opacity-40">↑</button>
              </div>
            </div>
          </>
        )}
        {section === "reports" && (
          <div className="mx-auto max-w-3xl w-full px-6 py-8 overflow-y-auto">
            <h1 className="text-xl font-semibold mb-4">Отчёты агента</h1>
            {!bg.length && <div className="text-sm text-white/50">Фоновые задачи пока ничего не написали.</div>}
            {[...bg].sort((a, b) => b.at - a.at).map((b: any) => (
              <details key={b.id} className="rounded-xl bg-[#1f1f1f] p-4 mb-3">
                <summary className="cursor-pointer text-sm"><b>{b.job}</b> <span className="text-white/40">· {b.at ? new Date(b.at).toLocaleString("ru-RU") : ""}</span></summary>
                <div className="mt-3 whitespace-pre-wrap text-sm text-white/80">{b.text}</div>
              </details>
            ))}
          </div>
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
        {section === "browser" && (
          <div className="flex-1 flex flex-col min-h-0">
            <div className="flex items-center gap-3 px-6 py-3 text-sm text-white/60 border-b border-white/5">
              <span>Браузер агента: войдите здесь в Telegram, Авито, Bitrix24 — OpenComma продолжит работать в этих сессиях. Выход — через «Выход браузера» в разделе «Прокси».</span>
              <a href="/browser/" target="_blank" className="ml-auto shrink-0 text-[#1d8cf8] hover:underline">открыть отдельно ↗</a>
            </div>
            <iframe src="/browser/" className="flex-1 w-full border-0 bg-black" allow="clipboard-read; clipboard-write" />
          </div>
        )}
        {section === "proxy" && (
          <div className="mx-auto max-w-3xl w-full px-6 py-8 flex flex-col gap-8">
            <section>
              <h1 className="text-xl font-semibold mb-1">Выход модели и агента</h1>
              <p className="text-sm text-white/50 mb-4">Через эту цепочку OpenComma ходит к OpenAI и в интернет. Нужна, если ВМ там, где API моделей заблокированы.</p>
              <ProxyTab chain="upstream" />
            </section>
            <section>
              <h1 className="text-xl font-semibold mb-1">Выход браузера</h1>
              <p className="text-sm text-white/50 mb-4">Домашний или резидентский IP для браузера агента: Авито, маркетплейсы, сайты с антиботом.</p>
              <ProxyTab chain="residential" />
            </section>
          </div>
        )}
        {section === "space" && <Space client={client} />}
        {section === "connectors" && (
          <div className="mx-auto max-w-3xl w-full px-6 py-8 text-white/80 flex flex-col gap-3">
            <h1 className="text-xl font-semibold">Подключения</h1>
            {[
              ["Bitrix24", "Входящий вебхук портала (scope im): OpenComma раз в 30 минут забирает новые диалоги. importers/bitrix24.mjs"],
              ["Telegram, архив", "Экспорт из Telegram Desktop (JSON) → положить в /workspace/inbox/telegram. importers/telegram-export.mjs"],
              ["Telegram, живая сессия", "Браузер в контейнере: открываете web.telegram.org через noVNC и входите по QR, профиль остаётся у OpenComma. См. README"],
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

function Card({ m }: { m: Msg }) {
  const bubble = m.role === "user" ? "self-end max-w-[80%] rounded-3xl bg-[#1d8cf8] px-5 py-3 whitespace-pre-wrap"
    : "self-start max-w-[85%] rounded-3xl bg-[#1f1f1f] px-5 py-3 whitespace-pre-wrap";
  if (m.kind === "image" || (m.kind === "attach" && m.img))
    return (
      <div className={`${m.role === "user" ? "self-end" : "self-start"} max-w-[70%]`}>
        {m.img && m.img !== "pending" ? <img src={m.img} alt={m.text} className="rounded-2xl border border-white/10" />
          : <div className="h-48 w-64 rounded-2xl bg-white/5 animate-pulse" />}
        {m.text && <div className="mt-1 text-xs text-white/40">{m.kind === "image" ? "🎨 " : ""}{m.text}</div>}
      </div>
    );
  if (m.kind === "attach") return <div className="self-end text-xs text-white/50">📎 {m.text}</div>;
  if (m.kind === "cmd")
    return (
      <details className="self-start max-w-[85%] w-full rounded-2xl border border-white/10 px-4 py-2 text-sm">
        <summary className="cursor-pointer font-mono text-white/70">$ {m.text.slice(0, 120)} <span className="text-white/30">{m.meta}</span></summary>
        {m.job && <pre className="mt-2 max-h-64 overflow-auto text-xs text-white/50 whitespace-pre-wrap">{m.job}</pre>}
      </details>
    );
  if (m.kind === "file") return <div className="self-start rounded-2xl border border-white/10 px-4 py-2 font-mono text-xs text-emerald-300/80 whitespace-pre-wrap">✎ {m.text}</div>;
  if (m.kind === "web") return <div className="self-start text-sm text-white/50">🔎 ищет: {m.text}</div>;
  if (m.kind === "tool") return <div className="self-start text-sm text-white/50">🧩 {m.text} <span className="text-white/30">{m.meta}</span></div>;
  if (m.kind === "plan") return <div className="self-start max-w-[85%] rounded-2xl border border-sky-400/20 px-4 py-2 text-sm whitespace-pre-wrap">📋 {m.text}</div>;
  return (
    <div className={bubble}>
      {m.role === "background" && <div className="mb-1 text-xs text-white/40">в фоне · {m.job}</div>}
      {m.text}
    </div>
  );
}

// Пространство: граф знаний о пользователе (ontoship / gitmark map) из /workspace/me, собирается по кнопке
// и каждую ночь задачей curate. HTML самодостаточный, показываем в песочнице iframe.
function Space({ client }: { client: React.MutableRefObject<CodexClient | null> }) {
  const MAP = "/workspace/me/docs/docs-map.html";
  const [html, setHtml] = useState<string | null>(null);
  const [state, setState] = useState("");
  const load = async () => {
    const r = await client.current?.request("fs/readFile", { path: MAP }).catch(() => null);
    if (r?.dataBase64) setHtml(new TextDecoder().decode(Uint8Array.from(atob(r.dataBase64), (ch) => ch.charCodeAt(0))));
    else setState("Граф ещё не собран — нажмите «Собрать».");
  };
  const build = async () => {
    setState("собираю…");
    const r = await client.current?.request("command/exec", { command: ["sh", "-lc", "ontoship init >/dev/null 2>&1; ontoship map -o " + MAP], cwd: "/workspace/me" }).catch((e: Error) => ({ error: e.message }));
    setState(r && "error" in r ? `ошибка: ${r.error}` : "");
    await load();
  };
  useEffect(() => { const t = setTimeout(load, 500); return () => clearTimeout(t); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="flex items-center gap-3 px-6 py-3 text-sm text-white/60 border-b border-white/5">
        <span>Что OpenComma знает о вас: люди, проекты, предпочтения, цели, дни и лента фактов — markdown + git в <code>/workspace/me</code> (формат ontoship).</span>
        <span className="ml-auto text-white/40">{state}</span>
        <button onClick={build} className="shrink-0 rounded-full bg-white/10 px-3 py-1 hover:bg-white/20">Собрать</button>
      </div>
      {html ? <iframe srcDoc={html} sandbox="allow-scripts" className="flex-1 w-full border-0 bg-white" /> : <div className="p-6 text-white/40">{state || "загружаю…"}</div>}
    </div>
  );
}
