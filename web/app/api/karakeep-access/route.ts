import { rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { auth, codexUserOf } from "@/lib/auth";

export const dynamic = "force-dynamic";
const root = process.env.KARAKEEP_CONTROL_ROOT ?? "/run/karakeep-control";
const policy = process.env.KARAKEEP_POLICY_ROOT ?? "/run/karakeep-policy";
const origin = new URL(process.env.PUBLIC_URL ?? "http://localhost:3000").origin;

type Mode = "off" | "read" | "add";
export type KarakeepAccess = { mode: Mode; addAvailable: boolean };

function reply(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}

async function userOf(req: Request) {
  const session = await auth.api.getSession({ headers: req.headers }).catch(() => null);
  return session && codexUserOf(session.user.email);
}

function access(dir: string, user: string): KarakeepAccess | null {
  if (!statSync(dir, { throwIfNoEntry: false })?.isDirectory()) return null;
  const readable = statSync(join(dir, "read"), { throwIfNoEntry: false })?.isFile();
  const addAvailable = statSync(join(policy, user, "allow-add"), { throwIfNoEntry: false })?.isFile() ?? false;
  const canAdd = readable && addAvailable && statSync(join(dir, "add"), { throwIfNoEntry: false })?.isFile();
  return { mode: canAdd ? "add" : readable ? "read" : "off", addAvailable };
}

export async function GET(req: Request) {
  const user = await userOf(req);
  if (!user) return reply({ error: "unauthorized" }, 401);
  try { return reply(access(join(root, user), user)); }
  catch { return reply({ error: "Karakeep configuration unavailable" }, 500); }
}

export async function PATCH(req: Request) {
  if (req.headers.get("origin") !== origin) return reply({ error: "invalid origin" }, 403);
  const user = await userOf(req);
  if (!user) return reply({ error: "unauthorized" }, 401);
  const body = await req.json().catch(() => null);
  const mode = body?.mode;
  if (mode !== "off" && mode !== "read" && mode !== "add") return reply({ error: "invalid mode" }, 400);
  const dir = join(root, user);
  try {
    const current = access(dir, user);
    if (!current) return reply({ error: "Karakeep is not configured" }, 404);
    if (mode === "add" && (!current.addAvailable || current.mode === "off")) return reply({ error: "adding is not allowed" }, 403);
    const read = join(dir, "read"), add = join(dir, "add");
    if (mode !== "add") rmSync(add, { force: true });
    if (mode === "off") rmSync(read, { force: true });
    else if (mode === "add") writeFileSync(add, "", { mode: 0o644 });
    else writeFileSync(read, "", { mode: 0o644 });
    return reply({ mode, addAvailable: current.addAvailable });
  } catch { return reply({ error: "Karakeep configuration unavailable" }, 500); }
}
