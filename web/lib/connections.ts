import { readFileSync } from "node:fs";
import { join } from "node:path";

export type ConnectionCard = { title: string; description?: string };

export function readConnections(user: string, dir = process.env.INTEGRATIONS_DIR ?? "/run/secrets/integrations"): ConnectionCard[] | null {
  let raw: string;
  try { raw = readFileSync(join(dir, `${user}.connections.json`), "utf8"); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
  const cards: unknown = JSON.parse(raw);
  if (!Array.isArray(cards)) throw new Error("Expected a list of connections");
  return cards.map((card) => {
    if (typeof card?.title !== "string" || !card.title.trim() || (card.description !== undefined && typeof card.description !== "string")) {
      throw new Error("Expected a connection title and optional description");
    }
    return { title: card.title.trim(), description: card.description?.trim() };
  });
}
