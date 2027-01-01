// Частота вопросов знакомства (harness/acquaint.mjs) без модели и сервера: node tests/acquaint.mjs
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const cli = join(dirname(fileURLToPath(import.meta.url)), "../harness/acquaint.mjs");
let file, fails = 0;
const fresh = () => { file = join(mkdtempSync(join(tmpdir(), "acquaint-")), "a", "acquaint.json"); };
const at = (h, ...args) => execFileSync(process.execPath, [cli, ...args], { encoding: "utf8", env: { ...process.env, ACQUAINT_FILE: file, ACQUAINT_NOW: new Date(Date.UTC(2027, 0, 1) + h * 3600_000).toISOString() } });
const check = (name, ok) => { console.log(`${ok ? "PASS" : "FAIL"} ${name}`); if (!ok) fails++; };
const yes = (s) => s.startsWith("МОЖНО");

fresh();
check("new user: a question is allowed", at(0).includes("Можно задать один вопрос"));
check("first talk: three questions", ["name", "focus", "interests"].every((t, i) => yes(at(i * 0.1, "ask", t))));
check("first talk: no fourth", !yes(at(0.5, "ask", "goals")));
for (const t of ["name", "focus", "interests"]) at(0.6, "known", t);
check("same day: silent", !yes(at(5, "ask", "goals")));
check("next day: one question", yes(at(25, "ask", "goals")));
check("and no second one that day", !yes(at(26, "ask", "people")));
check("known topic is never asked", !yes(at(60, "ask", "name")));

fresh();
at(0, "ask", "name"); at(0.1, "known", "name");
at(24, "ask", "goals");
check("one unanswered question: still allowed later", yes(at(48, "ask", "people")));
check("two unanswered in a row: pause", !yes(at(72, "ask", "sources")));
check("pause holds for two weeks", !yes(at(72 + 24 * 13, "ask", "sources")));
check("then allowed again", yes(at(72 + 24 * 15, "ask", "sources")));

fresh();
at(0, "ask", "name"); at(0.1, "skip", "name");
check("skipped topic is never asked", !yes(at(24 * 90, "ask", "name")));
at(1, "stop");
check("stop: no questions at all", !yes(at(24 * 365, "ask", "focus")));
at(2, "resume");
check("resume: allowed", yes(at(48, "ask", "focus")));
let code = 0; try { at(0, "ask", "nonsense"); } catch (e) { code = e.status; }
check("unknown topic is an error", code === 2);
process.exit(fails ? 1 : 0);
