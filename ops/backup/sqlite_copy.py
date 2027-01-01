#!/usr/bin/env python3
"""Целые копии баз SQLite из томов: sqlite_copy.py <куда> <том/_data>... (пути относительно текущей папки).

Базы живые, а открывать их с хоста нельзя: под gVisor блокировки не общие, можно испортить. Поэтому копируем файлы
и проверяем уже копию; не сошлась — пробуем ещё раз в новой папке.
"""
import os
import shutil
import sqlite3
import sys
import time

SKIP = ("/.tmp/", "/plugins/", "/.cache/", "logs_")


def healthy(path):
    try:
        c = sqlite3.connect(path)
        ok = c.execute("pragma integrity_check").fetchone()[0] == "ok"
        c.execute("pragma wal_checkpoint(truncate)")
        c.execute("pragma journal_mode=delete")
        c.close()
        return ok
    except sqlite3.Error:
        return False


def copy(src, out, tries=4):
    for n in range(tries):
        attempt = os.path.join(out, ".try", str(n), src)
        os.makedirs(os.path.dirname(attempt), exist_ok=True)
        for e in ("", "-wal"):
            if os.path.exists(src + e):
                shutil.copy2(src + e, attempt + e)
        if healthy(attempt):
            os.makedirs(os.path.dirname(os.path.join(out, src)), exist_ok=True)
            os.rename(attempt, os.path.join(out, src))
            return True
        time.sleep(2)
    return False


def main(out, roots):
    done, bad = 0, []
    for root in roots:
        if "_browser-" in root:
            continue
        for d, _, files in os.walk(root):
            for f in files:
                p = os.path.join(d, f)
                if f.endswith((".sqlite", ".sqlite3", ".db")) and not os.path.islink(p) and not any(s in p for s in SKIP):
                    if copy(p, out):
                        done += 1
                    else:
                        bad.append(p)
    print(f"баз SQLite: {done}", file=sys.stderr)
    if bad:
        sys.exit("копия не сошлась: " + ", ".join(bad))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2:])
