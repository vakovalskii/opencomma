// Проактивный слой: задачи пользователя и их последние запуски. Данные пишет контейнер proactive-<user>,
// морда видит его том только на чтение в /proactive/<user>.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { auth, codexUserOf } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const session = await auth.api.getSession({ headers: req.headers }).catch(() => null);
  if (!session) return Response.json({ error: "unauthorized" }, { status: 401 });
  const user = codexUserOf(session.user.email);
  const root = join(process.env.PROACTIVE_ROOT ?? "/proactive", user);
  if (!existsSync(join(root, "jobs.json"))) return Response.json({ jobs: [], runs: [] });
  const jobs = JSON.parse(readFileSync(join(root, "jobs.json"), "utf8"));
  const runs: { job: string; at: string; text: string }[] = [];
  // Задачи, которые агент поставил себе сам (agent-*), видны по каталогам запусков.
  const ids = new Set<string>(jobs.map((j: any) => String(j.id)));
  if (existsSync(join(root, "runs"))) for (const d of readdirSync(join(root, "runs"))) if (d.startsWith("agent-")) ids.add(d);
  for (const id of ids) {
    if (!/^[\w-]{1,64}$/.test(id)) continue;
    const dir = join(root, "runs", id);
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir).sort().slice(-5))
      runs.push({ job: id, at: f.replace(".md", ""), text: readFileSync(join(dir, f), "utf8").slice(0, 4000) });
  }
  runs.sort((a, b) => (a.at < b.at ? -1 : 1));
  return Response.json({ jobs, runs: runs.slice(-30) });
}
