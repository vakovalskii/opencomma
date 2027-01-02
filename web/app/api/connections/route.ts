import { auth, codexUserOf } from "@/lib/auth";
import { readConnections } from "@/lib/connections";

export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(req: Request) {
  const session = await auth.api.getSession({ headers: req.headers }).catch(() => null);
  if (!session) return Response.json({ error: "unauthorized" }, { status: 401, headers });
  try {
    return Response.json({ connections: readConnections(codexUserOf(session.user.email)) }, { headers });
  } catch {
    return Response.json({ error: "invalid connection catalog" }, { status: 500, headers });
  }
}
