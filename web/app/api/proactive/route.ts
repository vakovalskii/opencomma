// Проактивный слой: задачи пользователя и журнал их запусков. Данные пишет контейнер proactive-<user>,
// морда видит его том только на чтение в /proactive/<user>.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { auth, codexUserOf } from "@/lib/auth";
import type { Job, JobRun } from "@/lib/jobs";

export const dynamic = "force-dynamic";

const HISTORY = 12;

function history(dir: string): JobRun[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith(".md")).sort().reverse().slice(0, HISTORY).map((f) => {
    const raw = readFileSync(join(dir, f), "utf8");
    // Заголовок пишет proactive.mjs: «# <задача> — <ISO> — ok|ok · notify|error»
    const head = raw.slice(0, raw.indexOf("\n")).match(/— (\S+) — (ok|ok · notify|error)$/);
    const text = raw.replace(/^# .*\n+/, "").trim().slice(0, 4000);
    return { at: Date.parse(head?.[1] ?? "") || 0, text, status: head?.[2] === "error" ? "error" : !text || /^[^\p{L}]*нового нет/iu.test(text) ? "quiet" : "ok" };
  });
}

export async function GET(req: Request) {
  const session = await auth.api.getSession({ headers: req.headers }).catch(() => null);
  if (!session) return Response.json({ error: "unauthorized" }, { status: 401 });
  const root = join(process.env.PROACTIVE_ROOT ?? "/proactive", codexUserOf(session.user.email));
  const read = (f: string) => { try { return JSON.parse(readFileSync(join(root, f), "utf8")); } catch { return null; } };
  const own = read("agent-jobs.json");
  const jobs: Job[] = [...(own?.jobs ?? []), ...(read("jobs.json") ?? [])]
    .filter((j: any) => /^[\w-]{1,64}$/.test(j.id))
    .map((j: any) => ({ id: j.id, title: j.title, cron: j.cron, prompt: j.prompt, enabled: j.enabled !== false, builtin: !!j.builtin, agent: !!j.agent, runs: history(join(root, "runs", j.id)) }));
  return Response.json({ jobs, timezone: own?.timezone ?? "UTC" });
}
