// Треды фоновых задач (proactive) лежат в том же codex, что и чаты. Узнаём их по первому сообщению:
// proactive.mjs всегда шлёт преамбулу proactive/preamble.md и заголовок «# Задача «id»».
// Меняешь первую строку преамбулы или заголовок — поправь и здесь.
export function backgroundJob(preview?: string | null): string | null {
  if (!preview?.trimStart().startsWith("Ты работаешь проактивно, без человека у экрана")) return null; // i18n-ok
  return preview.match(/# Задача «([^»]+)»/)?.[1] ?? "proactive"; // i18n-ok
}
