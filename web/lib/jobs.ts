// Фоновые задачи человеческими словами: название вместо id, расписание вместо cron. Задачи описаны в proactive/.
import { locale, t } from "./i18n";

export type JobRun = { at: number; status: "ok" | "quiet" | "error"; text: string };
export type Job = { id: string; title?: string; cron: string; prompt: string; enabled: boolean; builtin: boolean; agent: boolean; runs: JobRun[] };
export type Titles = Record<string, string>;

const builtin = (): Record<string, [string, string]> => ({
  bootstrap: [t("Memory setup"), t("Creates the knowledge base on the first day. After that there is nothing to do.")],
  sources: [t("Import of conversations"), t("Picks up new ChatGPT and Telegram exports, Bitrix24 and unread chats from Telegram Web, if they are connected.")],
  observe: [t("Observation"), t("Looks through what you discussed and did, writes down what matters and suggests what to finish.")],
  morning: [t("Morning brief"), t("Picks 1–3 things worth doing today from your goals, projects and recent days.")],
  curate: [t("Nightly memory cleanup"), t("Merges duplicates, updates stale notes, draws a picture of the day.")],
});

export function jobTitle(id: string, titles: Titles = {}): string {
  const known = builtin()[id]?.[0] ?? titles[id];
  if (known) return known;
  const s = id.replace(/^agent-/, "").replace(/[-_]+/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}
export const jobAbout = (id: string): string | null => builtin()[id]?.[1] ?? null;
export const titlesOf = (jobs: Job[]): Titles => Object.fromEntries(jobs.filter((j) => j.title).map((j) => [j.id, j.title!]));

// Непривычный cron показываем как есть, чем врать.
export function describeCron(cron: string): string {
  const [m, h, dom, mon, dow] = cron.trim().split(/\s+/);
  if (!/^\d{1,2}$/.test(m) || mon !== "*") return cron;
  const mm = m.padStart(2, "0");
  const every = h.match(/^\*(?:\/(\d+))?$/);
  const hours = h.split(",");
  if (!every && !hours.every((x) => /^\d{1,2}$/.test(x))) return cron;
  const time = every ? (every[1] && every[1] !== "1" ? t("every {n} h", { n: every[1] }) : t("every hour"))
    : t("at {time}", { time: hours.map((x) => `${x.padStart(2, "0")}:${mm}`).join(", ") });
  if (dom !== "*") return dow === "*" && /^\d+$/.test(dom) ? `${t("on day {n} of the month", { n: dom })} ${time}` : cron;
  if (dow === "*") return every ? time : `${t("every day")} ${time}`;
  if (dow === "1-5") return `${t("on weekdays")} ${time}`;
  if (!/^[0-7](,[0-7])*$/.test(dow)) return cron;
  // 3 января 2027 — воскресенье
  const names = dow.split(",").map((d) => new Date(2027, 0, 3 + (Number(d) % 7)).toLocaleDateString(locale(), { weekday: "short" }));
  return `${names.join(", ")} ${time}`;
}

export const fmtWhen = (ms: number) => (ms ? new Date(ms).toLocaleString(locale(), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");
