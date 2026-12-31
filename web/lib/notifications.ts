// Что из уведомлений пользователь уже видел. На сервере, а не в localStorage: телефон и ноутбук должны совпадать.
import { db } from "./auth";

db.exec(`CREATE TABLE IF NOT EXISTS notif_seen (
  user TEXT NOT NULL,
  id TEXT NOT NULL,
  seen_at INTEGER NOT NULL,
  PRIMARY KEY (user, id)
)`);

const insert = db.prepare("INSERT OR IGNORE INTO notif_seen (user, id, seen_at) VALUES (?, ?, ?)");
const trim = db.prepare("DELETE FROM notif_seen WHERE user = ? AND id NOT IN (SELECT id FROM notif_seen WHERE user = ? ORDER BY seen_at DESC LIMIT 1000)");

export const markSeen = db.transaction((user: string, ids: string[]) => {
  for (const id of ids) insert.run(user, id, Date.now());
  trim.run(user, user);
});

export const seenIds = (user: string) => (db.prepare("SELECT id FROM notif_seen WHERE user = ?").all(user) as { id: string }[]).map((r) => r.id);
