// Часовой пояс и язык человека для агента: сервер живёт в UTC и сам их не знает. Читает harness/AGENTS.md.
import { getLang } from "./i18n";

const DIR = "/workspace/.opencomma";

export async function saveClientInfo(request: (method: string, params: unknown) => Promise<any>) {
  const info = JSON.stringify({ timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, language: getLang() });
  const old = await request("fs/readFile", { path: `${DIR}/client.json` }).then((r) => atob(r.dataBase64)).catch(() => "");
  if (old === info) return;
  await request("fs/createDirectory", { path: DIR, recursive: true });
  await request("fs/writeFile", { path: `${DIR}/client.json`, dataBase64: btoa(info) });
}
