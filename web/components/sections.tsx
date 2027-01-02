"use client";
// Разделы кокпита помимо чатов: новости (notifications.tsx), фоновые задачи, память, браузер, подключения, прокси.
import { useCallback, useEffect, useRef, useState } from "react";
import { t } from "@/lib/i18n";
import type { ConnectionCard } from "@/lib/connections";
import { describeCron, fmtWhen, jobAbout, jobTitle, titlesOf, type Job, type JobRun } from "@/lib/jobs";
import { ProxyTab } from "./settings";
import { Icon, type IconName } from "./icons";
import { Markdown } from "./markdown";
import { BackButton, Page, card } from "./page";

export type Section = "notifications" | "jobs" | "space" | "browser" | "connectors" | "proxy";
type Request = (method: string, params: unknown) => Promise<any>;

const sections = (): [Section, string, IconName][] => [
  ["notifications", t("News and reports"), "bell"],
  ["jobs", t("Background jobs"), "refresh"],
  ["space", t("Memory"), "sparkle"],
  ["browser", t("Agent's browser"), "globe"],
  ["connectors", t("Connections"), "plug"],
  ["proxy", t("Proxy"), "branch"],
];

export function useJobs() {
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [timezone, setTimezone] = useState("");
  useEffect(() => {
    const poll = async () => {
      if (document.hidden) return;
      const r = await fetch("/api/proactive").then((x) => (x.ok ? x.json() : null)).catch(() => null);
      if (!r) return;
      setJobs(r.jobs);
      setTimezone(r.timezone);
    };
    void poll();
    const timer = setInterval(poll, 60_000);
    document.addEventListener("visibilitychange", poll);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", poll); };
  }, []);
  return { jobs, timezone };
}
export type Jobs = ReturnType<typeof useJobs>;

export function SectionView({ section, request, jobs, onBack, onDraft, onSection }: { section: Exclude<Section, "notifications">; request: Request; jobs: Jobs; onBack: () => void; onDraft: (text: string) => void; onSection: (s: Section) => void }) {
  if (section === "space") return <Space request={request} onBack={onBack} />;
  if (section === "jobs") return <JobsView {...jobs} onBack={onBack} onDraft={onDraft} />;
  if (section === "connectors") return <ConnectionSettings request={request} onBack={onBack} onDraft={onDraft} onBrowser={() => onSection("browser")} />;
  if (section === "browser") return (
    <div className="flex min-h-0 flex-1 flex-col" data-section>
      <Bar onBack={onBack} text={t("Sign in to Telegram, marketplaces or Bitrix24 here, and the agent will keep working in these sessions.")}>
        <a href="/browser/" target="_blank" rel="noreferrer" className="shrink-0 text-[var(--accent)] hover:underline">{t("open separately")} ↗</a>
      </Bar>
      <iframe src="/browser/" title={t("Agent's browser")} className="w-full flex-1 border-0 bg-black" allow="clipboard-read; clipboard-write" />
    </div>
  );
  return (
    <Page title={t("Proxy")} about={t("How the agent reaches the internet. If everything works, there is nothing to change here.")} onBack={onBack}>
      <section className={card}>
        <h2 className="mb-1 font-semibold">{t("Model and agent")}</h2>
        <p className="mb-4 text-sm text-[var(--muted)]">{t("Needed when the server is in a country where model APIs are blocked.")}</p>
        <ProxyTab chain="upstream" />
      </section>
      <section className={card}>
        <h2 className="mb-3 font-semibold">{t("Agent's browser")}</h2>
        <ProxyTab chain="residential" />
      </section>
    </Page>
  );
}

function Bar({ onBack, text, children }: { onBack: () => void; text: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 border-b border-[var(--border)]/60 px-4 py-2 text-sm text-[var(--muted)]">
      <BackButton onBack={onBack} />
      <span className="hidden min-w-0 flex-1 truncate md:block" title={text}>{text}</span>
      <span className="flex-1 md:hidden" />
      {children}
    </div>
  );
}

const outcome = (r: JobRun) => (r.status === "error" ? t("failed") : r.status === "quiet" ? t("nothing new") : t("there is a report"));
const fold = "cursor-pointer select-none text-sm text-[var(--muted)] hover:text-[var(--fg)]";

function JobsView({ jobs, timezone, onBack, onDraft }: Jobs & { onBack: () => void; onDraft: (text: string) => void }) {
  const titles = titlesOf(jobs ?? []);
  const list = (title: string, part: Job[]) => part.length > 0 && (
    <section className="flex flex-col gap-3">
      <h2 className="mt-3 text-[11px] font-medium uppercase tracking-wider text-[var(--faint)]">{title}</h2>
      {part.map((j) => {
        const last = j.runs[0];
        const about = jobAbout(j.id);
        const name = jobTitle(j.id, titles);
        return (
          <article key={j.id} className={card} data-job={j.id}>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <b className="text-[15px]">{name}</b>
              <span className="text-sm text-[var(--muted)]">{describeCron(j.cron)}{j.enabled ? "" : ` · ${t("paused")}`}</span>
            </div>
            {about && <p className="mt-1.5 text-sm text-[var(--fg)]/70">{about}</p>}
            <p className="mt-1.5 text-xs text-[var(--faint)]">
              {last ? <>{t("Last run")}: {fmtWhen(last.at)} · <span className={last.status === "error" ? "text-[var(--red)]" : ""}>{outcome(last)}</span></> : t("Hasn't run yet")}
            </p>
            <div className="mt-3 flex flex-col gap-2">
              {j.runs.length > 0 && (
                <details>
                  <summary className={fold}>{t("Run log")}</summary>
                  <div className="mt-2 flex flex-col divide-y divide-[var(--border)]/60">
                    {j.runs.map((r) => r.status === "quiet"
                      ? <div key={r.at} className="py-1.5 text-sm text-[var(--faint)]">{fmtWhen(r.at)} · {outcome(r)}</div>
                      : (
                        <details key={r.at} className="py-1.5">
                          <summary className="cursor-pointer text-sm">{fmtWhen(r.at)} · <span className={r.status === "error" ? "text-[var(--red)]" : ""}>{outcome(r)}</span></summary>
                          <div className="mt-2 text-sm text-[var(--fg)]/80"><Markdown text={r.text} /></div>
                        </details>
                      ))}
                  </div>
                </details>
              )}
              <details>
                <summary className={fold}>{t("Instructions to the agent")}</summary>
                <p className="mt-2 whitespace-pre-wrap text-sm text-[var(--fg)]/70">{j.prompt}</p>
              </details>
            </div>
            {j.agent && (
              <button onClick={() => onDraft(t("Change the background job “{title}”: ", { title: name }))} data-edit-job
                className="mt-3 rounded-lg bg-[var(--panel-2)] px-3 py-1.5 text-sm hover:text-[var(--accent)]">{t("Change in chat")}</button>
            )}
          </article>
        );
      })}
    </section>
  );
  return (
    <Page title={t("Background jobs")} about={`${t("What the agent does by itself. Findings go to “News and reports”.")} ${timezone ? t("Times are in the {tz} time zone.", { tz: timezone }) : ""}`} onBack={onBack}>
      <button onClick={() => onDraft(t("Keep an eye on "))} data-new-job
        className="flex w-fit items-center gap-2 rounded-lg bg-[var(--panel)] px-3 py-2 text-sm font-medium hover:bg-[var(--panel-2)]">
        <Icon name="plus" size={15} className="text-[var(--accent)]" />{t("Ask to watch something")}
      </button>
      {!jobs && <div className="text-sm text-[var(--faint)]">{t("loading…")}</div>}
      {list(t("Set up for you"), (jobs ?? []).filter((j) => j.agent))}
      {list(t("Always running"), (jobs ?? []).filter((j) => !j.agent && !(j.id === "bootstrap" && j.runs.some((r) => r.status !== "error"))))}
    </Page>
  );
}

// Файл уходит в инбокс агента, дальше его разбирает задача sources (proactive/builtin-jobs.json).
const MAX_EXPORT = 20 * 1024 * 1024; // кадр WebSocket — до 32 МБ, base64 добавляет треть
const readBase64 = (f: File) => new Promise<string>((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(String(r.result).split(",")[1] ?? "");
  r.onerror = () => rej(r.error);
  r.readAsDataURL(f);
});

function Upload({ request, kind }: { request: Request; kind: "telegram" | "chatgpt" }) {
  const input = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const send = async (f: File) => {
    if (f.size > MAX_EXPORT) return setState({ ok: false, text: t("The file is larger than 20 MB. Export fewer chats or a shorter period, without photos and files.") });
    setBusy(true);
    setState(null);
    try {
      JSON.parse(await f.text());
    } catch {
      setBusy(false);
      return setState({ ok: false, text: t("This is not a JSON export. Choose the JSON format when exporting.") });
    }
    try {
      const dir = `/workspace/inbox/${kind}`;
      await request("fs/createDirectory", { path: dir, recursive: true });
      await request("fs/writeFile", { path: `${dir}/${new Date().toISOString().replace(/[:.]/g, "-")}.json`, dataBase64: await readBase64(f) });
      setState({ ok: true, text: t("Uploaded. The agent will go through it at the next import, at 08:00 or 20:00.") });
    } catch (e) {
      setState({ ok: false, text: e instanceof Error ? e.message : t("failed") });
    }
    setBusy(false);
  };
  return (
    <>
      <input ref={input} type="file" accept=".json,application/json" className="hidden" data-upload={kind}
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void send(f); }} />
      <button onClick={() => input.current?.click()} disabled={busy} className={action}>{busy ? t("uploading…") : t("Upload export")}</button>
      {state && <span role="status" className={`text-sm ${state.ok ? "text-[var(--green)]" : "text-[var(--red)]"}`}>{state.text}</span>}
    </>
  );
}

const action = "rounded-lg bg-[var(--panel-2)] px-3 py-1.5 text-sm hover:text-[var(--accent)] disabled:opacity-50";

type ConnectionProps = { request: Request; onBack: () => void; onDraft: (text: string) => void; onBrowser: () => void };

function ConnectionSettings(props: ConnectionProps) {
  const [connections, setConnections] = useState<ConnectionCard[] | null | "loading" | "error">("loading");
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/connections", { signal: controller.signal }).then(async (res) => {
      if (!res.ok) throw new Error("Cannot load connections");
      const data = await res.json();
      setConnections(data.connections);
    }).catch(() => { if (!controller.signal.aborted) setConnections("error"); });
    return () => controller.abort();
  }, []);

  if (connections === null) return <Connections {...props} />;
  return (
    <Page title={t("Connections")} onBack={props.onBack}>
      {connections === "loading" ? <p role="status">{t("loading…")}</p> :
        connections === "error" ? <p role="alert">{t("Couldn't load connections.")}</p> :
        connections.length === 0 ? <p>{t("No configured connections.")}</p> :
        connections.map(({ title, description }, index) => (
          <section key={index} className={card}>
            <h2 className="font-semibold">{title}</h2>
            {description && <p className="mt-1 text-sm text-[var(--muted)]">{description}</p>}
          </section>
        ))}
    </Page>
  );
}

function Connections({ request, onBack, onDraft, onBrowser }: ConnectionProps) {
  const [on, setOn] = useState<{ bot: boolean; bitrix: boolean } | null>(null);
  useEffect(() => {
    const has = (dir: string, name: string) => request("fs/readDirectory", { path: dir }).then((r) => r.entries.some((e: any) => e.fileName === name)).catch(() => false);
    void Promise.all([has("/workspace/.opencomma", "notify.json"), has("/workspace/sources", "bitrix24")]).then(([bot, bitrix]) => setOn({ bot, bitrix }));
  }, [request]);
  const item = (title: string, about: string, state: boolean | null, children?: React.ReactNode) => (
    <div className={card}>
      <div className="flex items-center gap-2">
        <b className="text-[15px]">{title}</b>
        {state !== null && <span className={`ml-auto shrink-0 text-xs ${state ? "text-[var(--green)]" : "text-[var(--faint)]"}`}>{state ? t("connected") : t("not connected")}</span>}
      </div>
      <p className="mt-1 text-sm text-[var(--muted)]">{about}</p>
      {children && <div className="mt-3 flex flex-wrap items-center gap-3">{children}</div>}
    </div>
  );
  return (
    <Page title={t("Connections")} about={t("The more the agent sees, the more useful its briefs and suggestions are.")} onBack={onBack}>
      {item(t("Telegram bot"), t("News and reports come to Telegram, and you can write to the agent from there."), on && on.bot,
        on && !on.bot && <button onClick={() => onDraft(t("Connect a Telegram bot for notifications and chatting. What do you need from me?"))} className={action}>{t("Connect in chat")}</button>)}
      {item(t("Telegram chats"), t("Open web.telegram.org in the agent's browser and sign in with the QR code: the agent will read unread chats. It sends nothing on your behalf."), null,
        <button onClick={onBrowser} className={action}>{t("Open the browser")}</button>)}
      {item(t("Telegram history"), t("In Telegram Desktop: Settings → Advanced → Export Telegram data, JSON format. Upload the result.json file."), null, <Upload request={request} kind="telegram" />)}
      {item("ChatGPT", t("In ChatGPT: Settings → Data controls → Export data. Upload conversations.json from the archive."), null, <Upload request={request} kind="chatgpt" />)}
      {item("Bitrix24", t("The server administrator sets an incoming webhook with access to chats (BITRIX24_WEBHOOK). New chats are picked up twice a day."), on && on.bitrix)}
    </Page>
  );
}

// Память: граф знаний о человеке (ontoship map) из /workspace/me, собирается по кнопке
// и каждую ночь задачей curate. HTML самодостаточный, показываем в песочнице iframe.
function Space({ request, onBack }: { request: Request; onBack: () => void }) {
  const MAP = "/workspace/me/docs/docs-map.html";
  const [html, setHtml] = useState<string | null>(null);
  const [state, setState] = useState("");
  const load = useCallback(async () => {
    const r = await request("fs/readFile", { path: MAP }).catch(() => null);
    if (r?.dataBase64) setHtml(new TextDecoder().decode(Uint8Array.from(atob(r.dataBase64), (ch) => ch.charCodeAt(0))));
    else setState(t("The map isn't built yet, press “Refresh”."));
  }, [request]);
  const build = async () => {
    setState(t("refreshing…"));
    const r = await request("command/exec", { command: ["sh", "-lc", "ontoship init >/dev/null 2>&1; ontoship map -o " + MAP], cwd: "/workspace/me" }).catch((e: Error) => ({ error: e.message }));
    setState(r && "error" in r ? r.error : "");
    await load();
  };
  useEffect(() => { const timer = setTimeout(load, 300); return () => { clearTimeout(timer); }; }, [load]);
  return (
    <div className="flex min-h-0 flex-1 flex-col" data-section>
      <Bar onBack={onBack} text={t("What the agent knows about you: people, projects, preferences, goals and days. Something wrong? Tell it in chat.")}>
        {html && <span className="shrink-0 text-[var(--faint)]">{state}</span>}
        <button onClick={build} className="shrink-0 rounded-lg bg-[var(--panel)] px-3 py-1 hover:bg-[var(--panel-2)]">{t("Refresh")}</button>
      </Bar>
      {html ? <iframe srcDoc={html} title={t("Memory")} sandbox="allow-scripts" className="w-full flex-1 border-0 bg-white" /> : <div className="p-6 text-[var(--faint)]">{state || t("loading…")}</div>}
    </div>
  );
}

export function SectionNav({ section, unread, onSection }: { section: Section | null; unread: number; onSection: (s: Section | null) => void }) {
  return (
    <div className="border-t border-[var(--border)] px-2 py-2">
      {sections().map(([k, label, icon]) => (
        <button key={k} onClick={() => onSection(section === k ? null : k)} data-nav={k}
          className={`flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-left text-sm ${section === k ? "bg-[var(--panel-2)] text-[var(--fg)]" : "text-[var(--fg)]/80 hover:bg-[var(--panel)]"}`}>
          <Icon name={icon} size={14} className="text-[var(--muted)]" />{label}
          {k === "notifications" && unread > 0 && <span className="ml-auto rounded-full bg-[var(--accent)] px-1.5 text-[11px] font-semibold tabular-nums text-black">{unread > 99 ? "99+" : unread}</span>}
        </button>
      ))}
    </div>
  );
}
