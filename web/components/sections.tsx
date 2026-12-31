"use client";
// Разделы кокпита помимо чатов: пространство, подключения, фоновые задачи, отчёты агента, браузер, прокси.
// Вывод фоновых задач показываем только здесь, в ленты чатов он не попадает.
import { useCallback, useEffect, useState } from "react";
import { ProxyTab } from "./settings";
import { Icon, type IconName } from "./icons";

export type Section = "space" | "connectors" | "jobs" | "reports" | "browser" | "proxy" | "notifications";
type Request = (method: string, params: unknown) => Promise<any>;

export const SECTIONS: [Section, string, IconName][] = [
  ["space", "Пространство", "sparkle"],
  ["connectors", "Подключения", "plug"],
  ["reports", "Отчёты агента", "list"],
  ["jobs", "Фоновые задачи", "refresh"],
  ["browser", "Браузер", "globe"],
  ["proxy", "Прокси", "branch"],
];

type Run = { id: string; job: string; text: string; at: number };

function useProactive() {
  const [jobs, setJobs] = useState<any[]>([]);
  const [runs, setRuns] = useState<Run[]>([]);
  useEffect(() => {
    const poll = async () => {
      const r = await fetch("/api/proactive").then((x) => x.json()).catch(() => null);
      if (!r) return;
      setJobs(r.jobs ?? []);
      setRuns((r.runs ?? []).map((x: any) => ({
        id: `${x.job}-${x.at}`, job: x.job, text: String(x.text ?? "").replace(/^# .*\n+/, ""),
        at: Date.parse(String(x.at).replace(/T(\d+)-(\d+)-(\d+)-(\d+)Z/, "T$1:$2:$3.$4Z")) || 0,
      })));
    };
    poll();
    const t = setInterval(poll, 30_000);
    return () => { clearInterval(t); };
  }, []);
  return { jobs, runs };
}

const card = "rounded-xl border border-[var(--border)] bg-[var(--panel)] p-4";
const Page = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <div className="min-h-0 flex-1 overflow-y-auto">
    <div className="mx-auto flex max-w-3xl flex-col gap-3 px-6 py-8">
      <h1 className="mb-1 text-xl font-semibold tracking-tight">{title}</h1>
      {children}
    </div>
  </div>
);
const Self = ({ id }: { id: string }) => id.startsWith("agent-")
  ? <span className="ml-2 rounded-md bg-[var(--accent)]/15 px-1.5 py-0.5 text-[10.5px] text-[var(--accent)]" title="Задачу поставил себе сам агент">агент сам</span> : null;

export function SectionView({ section, request }: { section: Section; request: Request }) {
  const { jobs, runs } = useProactive();
  if (section === "space") return <Space request={request} />;
  if (section === "reports") return (
    <Page title="Отчёты агента">
      {!runs.length && <div className="text-sm text-[var(--faint)]">Фоновые задачи пока ничего не написали.</div>}
      {[...runs].sort((a, b) => b.at - a.at).map((r) => (
        <details key={r.id} className={card}>
          <summary className="cursor-pointer text-sm"><b>{r.job}</b><Self id={r.job} /> <span className="text-[var(--faint)]">· {r.at ? new Date(r.at).toLocaleString("ru-RU") : ""}</span></summary>
          <div className="mt-3 whitespace-pre-wrap text-sm text-[var(--fg)]/80">{r.text}</div>
        </details>
      ))}
    </Page>
  );
  if (section === "jobs") return (
    <Page title="Фоновые задачи">
      {!jobs.length && <div className="text-sm text-[var(--faint)]">Задач нет.</div>}
      {jobs.map((j) => (
        <div key={j.id} className={card}>
          <div className="flex justify-between gap-3 text-sm"><span><b>{j.id}</b><Self id={j.id} /></span><span className="text-[var(--muted)]">{j.cron} · {j.enabled ? "включена" : "выключена"}</span></div>
          <div className="mt-2 text-sm text-[var(--fg)]/70">{j.prompt}</div>
          {j.last && <div className="mt-2 text-xs text-[var(--faint)]">последний запуск {j.last.at} · {j.last.ok ? "ok" : "ошибка"}</div>}
        </div>
      ))}
    </Page>
  );
  if (section === "connectors") return (
    <Page title="Подключения">
      {[
        ["Bitrix24", "Входящий вебхук портала (scope im): OpenComma раз в 30 минут забирает новые диалоги. importers/bitrix24.mjs"],
        ["Telegram, архив", "Экспорт из Telegram Desktop (JSON) → положить в /workspace/inbox/telegram. importers/telegram-export.mjs"],
        ["Telegram, живая сессия", "Раздел «Браузер»: откройте web.telegram.org и войдите по QR, профиль остаётся у OpenComma."],
        ["ChatGPT", "Экспорт данных (conversations.json) → /workspace/inbox/chatgpt. importers/chatgpt-export.mjs"],
      ].map(([t, d]) => (
        <div key={t} className={card}><b className="text-sm">{t}</b><div className="mt-1 text-sm text-[var(--muted)]">{d}</div></div>
      ))}
    </Page>
  );
  if (section === "browser") return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-3 border-b border-[var(--border)]/60 px-6 py-2.5 text-sm text-[var(--muted)]">
        <span>Браузер агента: войдите здесь в Telegram, Авито, Bitrix24 — OpenComma продолжит работать в этих сессиях. Выход в сеть — раздел «Прокси».</span>
        <a href="/browser/" target="_blank" rel="noreferrer" className="ml-auto shrink-0 text-[var(--accent)] hover:underline">открыть отдельно ↗</a>
      </div>
      <iframe src="/browser/" className="w-full flex-1 border-0 bg-black" allow="clipboard-read; clipboard-write" />
    </div>
  );
  return (
    <Page title="Прокси">
      <section className={card}>
        <h2 className="mb-1 font-semibold">Выход модели и агента</h2>
        <p className="mb-4 text-sm text-[var(--muted)]">Через эту цепочку OpenComma ходит к OpenAI и в интернет. Нужна, если ВМ там, где API моделей заблокированы.</p>
        <ProxyTab chain="upstream" />
      </section>
      <section className={card}>
        <h2 className="mb-1 font-semibold">Выход браузера</h2>
        <p className="mb-4 text-sm text-[var(--muted)]">Домашний или резидентский IP для браузера агента: Авито, маркетплейсы, сайты с антиботом.</p>
        <ProxyTab chain="residential" />
      </section>
    </Page>
  );
}

// Пространство: граф знаний о пользователе (ontoship map) из /workspace/me, собирается по кнопке
// и каждую ночь задачей curate. HTML самодостаточный, показываем в песочнице iframe.
function Space({ request }: { request: Request }) {
  const MAP = "/workspace/me/docs/docs-map.html";
  const [html, setHtml] = useState<string | null>(null);
  const [state, setState] = useState("");
  const load = useCallback(async () => {
    const r = await request("fs/readFile", { path: MAP }).catch(() => null);
    if (r?.dataBase64) setHtml(new TextDecoder().decode(Uint8Array.from(atob(r.dataBase64), (ch) => ch.charCodeAt(0))));
    else setState("Граф ещё не собран — нажмите «Собрать».");
  }, [request]);
  const build = async () => {
    setState("собираю…");
    const r = await request("command/exec", { command: ["sh", "-lc", "ontoship init >/dev/null 2>&1; ontoship map -o " + MAP], cwd: "/workspace/me" }).catch((e: Error) => ({ error: e.message }));
    setState(r && "error" in r ? `ошибка: ${r.error}` : "");
    await load();
  };
  useEffect(() => { const t = setTimeout(load, 300); return () => { clearTimeout(t); }; }, [load]);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-3 border-b border-[var(--border)]/60 px-6 py-2.5 text-sm text-[var(--muted)]">
        <span>Что OpenComma знает о вас: люди, проекты, предпочтения, цели, дни и лента фактов — markdown + git в <code>/workspace/me</code>.</span>
        <span className="ml-auto text-[var(--faint)]">{state}</span>
        <button onClick={build} className="shrink-0 rounded-lg bg-[var(--panel)] px-3 py-1 hover:bg-[var(--panel-2)]">Собрать</button>
      </div>
      {html ? <iframe srcDoc={html} sandbox="allow-scripts" className="w-full flex-1 border-0 bg-white" /> : <div className="p-6 text-[var(--faint)]">{state || "загружаю…"}</div>}
    </div>
  );
}

export function SectionNav({ section, onSection }: { section: Section | null; onSection: (s: Section | null) => void }) {
  return (
    <div className="border-t border-[var(--border)] px-2 py-2">
      {SECTIONS.map(([k, label, icon]) => (
        <button key={k} onClick={() => onSection(section === k ? null : k)}
          className={`flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-left text-sm ${section === k ? "bg-[var(--panel-2)] text-[var(--fg)]" : "text-[var(--fg)]/80 hover:bg-[var(--panel)]"}`}>
          <Icon name={icon} size={14} className="text-[var(--muted)]" />{label}
        </button>
      ))}
    </div>
  );
}
