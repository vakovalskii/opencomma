// Уведомления в приложении: GET — запуски фоновых задач, которым есть что сказать, и список прочитанного;
// POST { ids } — отметить прочитанным. Предложения агента (/workspace/me/inbox) браузер читает сам через харнесс.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { auth, codexUserOf } from "@/lib/auth";
import { markSeen, seenIds } from "@/lib/notifications";

export const dynamic = "force-dynamic";

async function userOf(req: Request) {
  const session = await auth.api.getSession({ headers: req.headers }).catch(() => null);
  return session ? codexUserOf(session.user.email) : null;
}

export async function GET(req: Request) {
  const user = await userOf(req);
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  const root = join(process.env.PROACTIVE_ROOT ?? "/proactive", user, "runs");
  const runs: { id: string; job: string; at: number; ok: boolean; text: string }[] = [];
  for (const job of existsSync(root) ? readdirSync(root) : []) {
    if (!/^[\w-]{1,64}$/.test(job)) continue;
    let worked = false; // ошибка интересна, только пока задача после неё ни разу не прошла
    for (const f of readdirSync(join(root, job)).sort().reverse().slice(0, 150)) {
      const raw = readFileSync(join(root, job, f), "utf8");
      // Заголовок пишет proactive.mjs: «# <задача> — <ISO> — ok|ok · notify|error»
      const head = raw.slice(0, raw.indexOf("\n")).match(/— (\S+) — (ok|ok · notify|error)$/);
      if (!head) continue;
      if (head[2] !== "error") worked = true;
      if (head[2] === "ok · notify" || (head[2] === "error" && !worked)) runs.push({ id: `r:${job}-${head[1]}`, job, at: Date.parse(head[1]) || 0, ok: head[2] !== "error", text: raw.replace(/^# .*\n+/, "").trim().slice(0, 4000) });
    }
  }
  runs.sort((a, b) => b.at - a.at);
  return Response.json({ runs: runs.slice(0, 30), seen: seenIds(user) });
}

export async function POST(req: Request) {
  const user = await userOf(req);
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  const body = await req.json().catch(() => null);
  const ids = (Array.isArray(body?.ids) ? body.ids : []).filter((i: unknown) => typeof i === "string" && i.length <= 200).slice(0, 100);
  markSeen(user, ids);
  return Response.json({ ok: ids.length });
}
