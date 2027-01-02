// Cron matches the person's clock, not the server's, and the cockpit gets titles and the time zone. No server or model needed.
import { mkdtempSync, mkdirSync, writeFileSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const src = join(dirname(fileURLToPath(import.meta.url)), "../proactive");
const dir = mkdtempSync(join(tmpdir(), "opencomma-schedule-"));
// proactive.mjs imports ws; the scheduler itself doesn't need it here.
for (const f of ["proactive.mjs", "notify.mjs", "telegram.mjs", "calendar.mjs", "preamble.md", "builtin-jobs.json"]) copyFileSync(join(src, f), join(dir, f));
mkdirSync(join(dir, "node_modules/ws"), { recursive: true });
writeFileSync(join(dir, "node_modules/ws/package.json"), '{"name":"ws","type":"module","exports":"./i.js"}');
writeFileSync(join(dir, "node_modules/ws/i.js"), "export default class {}");
writeFileSync(join(dir, "client.json"), '{"timezone":"Europe/Moscow"}');
writeFileSync(join(dir, "schedule.json"), JSON.stringify([{ id: "news", title: "Новости", cron: "0 9 * * *", prompt: "x" }]));
Object.assign(process.env, { PROACTIVE_DATA: join(dir, "data"), AGENT_SCHEDULE: join(dir, "schedule.json"), CLIENT_INFO: join(dir, "client.json") });
process.argv.length = 2;
const { cronMatch, timezone, agentJobs } = await import(join(dir, "proactive.mjs"));

let bad = 0;
const check = (name, got, want = true) => { const ok = got === want; if (!ok) bad++; console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok ? "" : `: ${got}`}`); };
const at = (s) => new Date(s);
check("zone from client.json", timezone(), "Europe/Moscow");
check("title is kept", agentJobs()[0].title, "Новости");
check("09:00 in Moscow is 06:00 UTC", cronMatch("0 9 * * *", at("2027-01-04T06:00:00Z"), "Europe/Moscow"));
check("not 09:00 UTC", cronMatch("0 9 * * *", at("2027-01-04T09:00:00Z"), "Europe/Moscow"), false);
check("weekday of the person: Monday 00:30 in Moscow is Sunday in UTC", cronMatch("30 0 * * 1-5", at("2027-01-03T21:30:00Z"), "Europe/Moscow"));
check("midnight is hour 0", cronMatch("0 0 * * *", at("2027-01-03T21:00:00Z"), "Europe/Moscow"));
check("day of month of the person", cronMatch("0 1 1 2 *", at("2027-01-31T22:00:00Z"), "Europe/Moscow"));
check("Sunday as 7", cronMatch("0 12 * * 7", at("2027-01-03T12:00:00Z"), "UTC"));
check("every 3 hours", cronMatch("35 */3 * * *", at("2027-01-04T00:35:00Z"), "Europe/Moscow"));
writeFileSync(join(dir, "client.json"), '{"timezone":"Mars/Base"}');
delete process.env.TZ;
check("unknown zone falls back to UTC", timezone(), "UTC");
process.exit(bad ? 1 : 0);
