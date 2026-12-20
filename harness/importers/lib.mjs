// Общее для импортёров: каждый диалог — один markdown в /workspace/sources/<источник>/, дописываем только новое.
import { mkdirSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
export const SOURCES = process.env.SOURCES_DIR ?? "/workspace/sources";
export const slug = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 60) || "chat";
export function writeChat(source, id, title, lines) {
  const dir = join(SOURCES, source);
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${slug(title)}-${slug(id)}.md`);
  const head = `---\nnode_type: source\nsource: ${source}\ntitle: ${JSON.stringify(title)}\nupdated: ${new Date().toISOString().slice(0, 10)}\n---\n\n`;
  const body = lines.map((l) => `- ${l.at} **${l.from}**: ${String(l.text).replace(/\n+/g, " ")}`).join("\n");
  const old = existsSync(file) ? readFileSync(file, "utf8") : "";
  if (old.endsWith(body + "\n")) return false;
  writeFileSync(file, head + body + "\n");
  return true;
}
