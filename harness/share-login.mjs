// Один аккаунт ChatGPT на несколько пользователей: держит auth.json одинаковым в их томах.
// Refresh-токен одноразовый, а Codex заменяет auth.json целиком (rename), поэтому ни копия, ни общий bind-файл не годятся.
// Запуск: node share-login.mjs /homes/<владелец> /homes/<другой>... — контейнер без сети, см. docs/ops/share-login.md.
import { readFileSync, writeFileSync, renameSync, existsSync } from "node:fs";
import { join } from "node:path";

const [owner, ...members] = process.argv.slice(2);
const file = (home) => join(home, "auth.json");
const read = (home) => {
  try {
    const raw = readFileSync(file(home), "utf8");
    const j = JSON.parse(raw);
    if (!j.tokens?.refresh_token || !j.tokens.account_id || Number.isNaN(Date.parse(j.last_refresh))) return null;
    return { raw, account: j.tokens.account_id, at: Date.parse(j.last_refresh) };
  } catch { return null; }
};
const write = (home, raw) => {
  const tmp = file(home) + ".share";
  writeFileSync(tmp, raw, { mode: 0o600 });
  renameSync(tmp, file(home));
};

// Кто ещё не вошёл — получает вход владельца один раз, при старте. Вышел сам позже — не возвращаем.
const first = read(owner);
if (first) for (const m of members) if (!existsSync(file(m))) { write(m, first.raw); console.log(`login given to ${m}`); }

function sync() {
  const o = read(owner);
  if (!o) return;
  // Вошёл в свой аккаунт — account_id другой, его не трогаем. Время из будущего не принимаем.
  const same = [owner, ...members].map((home) => ({ home, a: read(home) }))
    .filter((x) => x.a && x.a.account === o.account && x.a.at < Date.now() + 60_000);
  const newest = same.reduce((best, x) => (!best || x.a.at > best.a.at ? x : best), null);
  if (!newest) return;
  for (const x of same) if (x.a.at < newest.a.at) { write(x.home, newest.a.raw); console.log(`${new Date().toISOString()} ${newest.home} -> ${x.home}`); }
}
sync();
setInterval(sync, 1000);
