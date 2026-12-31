import { chainOf, checkExit, requireAdmin, viaEgress } from "@/lib/proxy";

export const dynamic = "force-dynamic";

// upstream: какой IP видит мир (ipinfo). residential: какой IP видят российские сайты через выход браузера (:8081).
export async function POST(req: Request) {
  const denied = await requireAdmin(req);
  if (denied) return denied;
  try {
    if (chainOf(req) === "residential") {
      const started = Date.now();
      const r = await viaEgress("ip.mail.ru", "/", { "user-agent": "curl/8" }, 8081);
      const ip = r.body.match(/\d+\.\d+\.\d+\.\d+/)?.[0] ?? null;
      return Response.json({ ip, country: "RU-сайты", org: "выход браузера", ms: Date.now() - started });
    }
    return Response.json(await checkExit());
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
}
