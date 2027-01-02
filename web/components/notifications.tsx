"use client";
// Уведомления: предложения агента (/workspace/me/inbox, node_type: proposal, status: open) и сообщения фоновых задач.
import { useCallback, useEffect, useRef, useState } from "react";
import { locale, t } from "@/lib/i18n";
import { Icon } from "./icons";
import { Markdown } from "./markdown";
import { Page, card } from "./page";
import { dayGroup } from "@/lib/format";
import { fmtWhen, jobTitle, type Titles } from "@/lib/jobs";

type Request = (method: string, params: unknown) => Promise<any>;
export type Notice = { id: string; kind: "proposal" | "run"; title: string; text: string; at: number; dateOnly?: boolean; ok: boolean; job?: string; path?: string };

const INBOX = "/workspace/me/inbox";
const decode = (b64: string) => new TextDecoder().decode(Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0)));

export function parseProposal(file: string, raw: string): Notice | null {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) return null;
  const field = (k: string) => m[1].match(new RegExp(`^${k}:\\s*(.+)$`, "m"))?.[1].trim().replace(/^(["'])(.*)\1$/, "$2");
  if (field("node_type") !== "proposal" || field("status") !== "open") return null;
  // Заголовок показываем отдельно, относительные ссылки ведут внутрь базы и в браузере не откроются.
  const text = m[2].trim().replace(/^# .*\n*/, "").replace(/\[([^\]]+)\]\((?!https?:)[^)]*\)/g, "$1");
  // Ночная уборка переписывает generated.at, поэтому дата предложения — из имени файла: иначе старое каждое утро всплывает наверх.
  const written = Date.parse(m[1].match(/\bat:\s*([\dT:.Z+-]+)/)?.[1] ?? field("updated") ?? "") || 0;
  const named = Date.parse(`${file.slice(0, 10)}T12:00:00`) || 0;
  const dateOnly = !!named && new Date(named).toDateString() !== new Date(written).toDateString();
  const at = dateOnly ? named : written;
  return { dateOnly, id: `p:${file}`, kind: "proposal", title: field("title") ?? file, text, at, ok: true, path: `${INBOX}/${file}` };
}

async function loadProposals(request: Request): Promise<Notice[]> {
  const dir = await request("fs/readDirectory", { path: INBOX }).catch(() => null);
  const files: string[] = (dir?.entries ?? []).map((e: any) => e.fileName).filter((f: string) => f.endsWith(".md") && f !== "README.md").sort().slice(-50);
  const all = await Promise.all(files.map((f) => request("fs/readFile", { path: `${INBOX}/${f}` }).then((r) => parseProposal(f, decode(r.dataBase64))).catch(() => null)));
  return all.filter((x): x is Notice => !!x);
}

export function useNotifications(request: Request, connected: boolean) {
  const [items, setItems] = useState<Notice[]>([]);
  const [seen, setSeen] = useState<Set<string>>(new Set());
  const load = useCallback(async () => {
    const [api, proposals] = await Promise.all([
      fetch("/api/notifications").then((r) => (r.ok ? r.json() : null)).catch(() => null),
      loadProposals(request),
    ]);
    if (!api) return;
    const runs: Notice[] = api.runs.map((r: any) => {
      const [first, ...rest] = r.text.split("\n");
      // Первая строка — заголовок, если это короткая фраза. Ссылки и пункты списка оставляем в тексте, там они нажимаются.
      const title = first.replace(/^#+\s*|\*\*/g, "").trim();
      return !title || title.length > 140 || /\]\(|^[-*\d]/.test(title)
        ? { ...r, kind: "run", title: "", text: r.text }
        : { ...r, kind: "run", title, text: rest.join("\n").trim() };
    });
    setItems([...proposals, ...runs].sort((a, b) => b.at - a.at));
    setSeen(new Set(api.seen));
  }, [request]);

  useEffect(() => {
    if (!connected) return;
    void load();
    const tick = () => { if (!document.hidden) void load(); };
    const timer = setInterval(tick, 60_000);
    document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", tick); };
  }, [connected, load]);

  const markSeen = useCallback((ids: string[]) => {
    if (!ids.length) return;
    setSeen((s) => new Set([...s, ...ids]));
    void fetch("/api/notifications", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ids }) }).catch(() => {});
  }, []);

  // «Готово»: предложение закрывается в самой базе знаний, агент видит это при следующем запуске.
  const close = useCallback(async (n: Notice) => {
    const r = await request("command/exec", {
      command: ["sh", "-c", 'sed -i "s/^status: open$/status: done/" "$1" && git add -- "$1" && git -c user.name=OpenComma -c user.email=opencomma@localhost commit -qm "Предложение закрыто человеком" -- "$1"', "close", n.path], // i18n-ok: commit message in the person's knowledge base
      cwd: "/workspace/me",
    });
    if (r?.exitCode) throw new Error(r.stderr || `exit ${r.exitCode}`);
    setItems((is) => is.filter((i) => i.id !== n.id));
  }, [request]);

  return { items, seen, unread: items.filter((i) => !seen.has(i.id)).length, markSeen, close, load };
}
export type Notifications = ReturnType<typeof useNotifications>;

type Filter = "all" | Notice["kind"];

export function NotificationsView({ data, titles, onDiscuss, onBack, onJobs }: { data: Notifications; titles: Titles; onDiscuss: (n: Notice) => void; onBack: () => void; onJobs: () => void }) {
  const { items, seen, markSeen, close } = data;
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  // Подсветка «новое» держится, пока страница открыта, хотя прочитанным отмечаем сразу.
  const fresh = useRef(new Set<string>());
  for (const i of items) if (!seen.has(i.id)) fresh.current.add(i.id);
  useEffect(() => { markSeen(items.filter((i) => !seen.has(i.id)).map((i) => i.id)); }, [items, seen, markSeen]);

  const count = (k: Notice["kind"]) => items.filter((i) => i.kind === k).length;
  // Закрыли последнее предложение — фильтр по ним исчезает вместе с кнопкой.
  const active = filter !== "all" && !count(filter) ? "all" : filter;
  // Одна лента, свежее сверху: предложения не прячут под собой новости.
  const days: [string, Notice[]][] = [];
  for (const n of items.filter((i) => active === "all" || i.kind === active)) {
    const day = dayGroup(n.at / 1000);
    if (days.at(-1)?.[0] === day) days.at(-1)![1].push(n);
    else days.push([day, [n]]);
  }
  const btn = "rounded-lg px-3 py-1.5 text-sm";

  return (
    <Page title={t("News and reports")} about={t("What the agent found, newest first. It comes here by itself, and to Telegram if it is connected.")} onBack={onBack}>
      <div className="flex flex-wrap items-center gap-1.5" data-notifications>
        {count("proposal") > 0 && count("run") > 0 && ([["all", t("All"), items.length], ["run", t("Reports"), count("run")], ["proposal", t("Suggestions"), count("proposal")]] as const).map(([k, label, n]) => (
          <button key={k} onClick={() => setFilter(k)} aria-pressed={active === k} data-filter={k}
            className={`rounded-full border px-3 py-1 text-sm ${active === k ? "border-[var(--accent)]/60 bg-[var(--panel-2)]" : "border-[var(--border)] text-[var(--muted)] hover:text-[var(--fg)]"}`}>
            {label} <span className="tabular-nums text-[var(--faint)]">{n}</span>
          </button>
        ))}
        <button onClick={onJobs} className="ml-auto rounded-lg px-2 py-1 text-sm text-[var(--muted)] hover:text-[var(--accent)]">{t("What it watches")} →</button>
      </div>
      {error && <div className="text-sm text-[var(--red)]">{error}</div>}
      {!items.length && <div className="text-sm text-[var(--faint)]">{t("All quiet. When the agent finds something or wants to suggest something, it will show up here.")}</div>}
      {days.map(([day, list]) => (
        <section key={day} className="flex flex-col gap-3">
          <h2 className="mt-3 text-[11px] font-medium uppercase tracking-wider text-[var(--faint)]">{day}</h2>
          {list.map((n) => (
            <article key={n.id} data-notice={n.kind} className={card}>
              <div className="flex items-center gap-2 text-xs text-[var(--faint)]">
                {fresh.current.has(n.id) && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]" title={t("new")} />}
                <span className={`min-w-0 flex-1 truncate ${n.kind === "proposal" ? "text-[var(--accent)]" : ""}`}>{n.kind === "proposal" ? t("Suggestion") : jobTitle(n.job!, titles)}</span>
                <span className="shrink-0">{n.dateOnly ? new Date(n.at).toLocaleDateString(locale(), { day: "numeric", month: "short" }) : fmtWhen(n.at)}</span>
              </div>
              {(n.title || !n.ok) && <b className={`mt-1.5 block text-[15px] leading-snug ${n.ok ? "" : "text-[var(--red)]"}`}>{n.ok ? n.title : t("The job failed")}</b>}
              {(n.text || !n.ok) && <div className="mt-2 text-sm text-[var(--fg)]/80"><Markdown text={n.ok ? n.text : `${n.title}\n${n.text}`} /></div>}
              <div className="mt-3 flex flex-wrap gap-2">
                <button onClick={() => onDiscuss(n)} className={`${btn} bg-[var(--panel-2)] hover:text-[var(--accent)]`} data-discuss>{t("Discuss in chat")}</button>
                {n.kind === "proposal" && (
                  <button onClick={() => { setError(""); close(n).catch((e) => setError(e.message)); }} className={`${btn} text-[var(--muted)] hover:bg-[var(--panel-2)]`} data-close-proposal>{t("Done, dismiss")}</button>
                )}
              </div>
            </article>
          ))}
        </section>
      ))}
    </Page>
  );
}

export function Bell({ unread, active, onClick }: { unread: number; active: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} title={t("News and reports")} aria-label={t("News and reports")} data-bell
      className={`relative mr-1 grid h-8 w-8 shrink-0 place-items-center rounded-lg hover:bg-[var(--panel)] ${active ? "bg-[var(--panel)] text-[var(--fg)]" : "text-[var(--muted)]"}`}>
      <Icon name="bell" size={16} />
      {unread > 0 && <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-[var(--accent)] px-1 text-[10px] font-semibold tabular-nums text-black">{unread > 99 ? "99+" : unread}</span>}
    </button>
  );
}
