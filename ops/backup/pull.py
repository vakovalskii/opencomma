#!/usr/bin/env python3
"""Забрать зашифрованную копию с сервера OpenComma и положить на NAS по WebDAV. Раз в сутки по cron.

Настройки в pull.json рядом: {"ssh": ["ssh", "-i", "<ключ>", "root@<сервер>"], "url": "https://<nas>:5006/<папка>/",
"curl": "<файл настроек curl: user = ...>", "daily": 14, "weekly": 8}. Расшифровать копию эта машина не может.
"""
import datetime
import hashlib
import json
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from urllib.parse import unquote

HERE = Path(__file__).resolve().parent
NAME = re.compile(r"opencomma-(\d{4}-\d\d-\d\d)\.tar\.zst\.gpg")


def keep(dates, daily, weekly):
    """Последние daily копий и по одной, самой ранней, за каждую из последних weekly недель."""
    dates = sorted(set(dates), reverse=True)
    weeks = {}
    for d in dates:
        weeks[datetime.date.fromisoformat(d).isocalendar()[:2]] = d
    return set(dates[:daily]) | {weeks[w] for w in sorted(weeks, reverse=True)[:weekly]}


def sha_of(stream, out=None):
    h = hashlib.sha256()
    while chunk := stream.read(1 << 20):
        h.update(chunk)
        if out:
            out.write(chunk)
    return h.hexdigest()


def main():
    cfg = json.loads((HERE / "pull.json").read_text())
    curl = ["curl", "-sS", "-K", cfg["curl"]]
    url = cfg["url"].rstrip("/") + "/"
    name = f"opencomma-{datetime.date.today()}.tar.zst.gpg"
    if shutil.disk_usage(HERE).free < 20 << 30:
        sys.exit("меньше 20 ГБ на диске, не начинаю")
    with tempfile.TemporaryDirectory(dir=HERE) as tmp:
        f = Path(tmp) / name
        p = subprocess.Popen([*cfg["ssh"], "fetch"], stdout=subprocess.PIPE)
        head = p.stdout.readline().decode().split()
        if len(head) != 2:
            sys.exit("сервер не отдал копию")
        sha, size = head[0], int(head[1])
        with f.open("wb") as out:
            got = sha_of(p.stdout, out)
        if p.wait() or got != sha or f.stat().st_size != size:
            sys.exit("копия пришла битой")
        subprocess.run([*curl, "-X", "MKCOL", "-o", "/dev/null", url], check=True)  # папка уже есть — не ошибка
        subprocess.run([*curl, "--fail", "-T", str(f), url + name], check=True, stdout=subprocess.DEVNULL)
        back = subprocess.Popen([*curl, "--fail", url + name], stdout=subprocess.PIPE)
        if sha_of(back.stdout) != sha or back.wait():
            sys.exit("на NAS лежит не то, что отправили")
    xml = subprocess.run([*curl, "--fail", "-X", "PROPFIND", "-H", "Depth: 1", url], check=True, stdout=subprocess.PIPE).stdout.decode()
    dates = set(NAME.findall(unquote(xml)))
    old = dates - keep(dates, cfg.get("daily", 14), cfg.get("weekly", 8))
    for d in sorted(old):  # только свои файлы: имя собрано из разобранной даты
        subprocess.run([*curl, "--fail", "-X", "DELETE", url + f"opencomma-{d}.tar.zst.gpg"], check=True)
    subprocess.run([*cfg["ssh"], f"ok {sha}"], check=True, stdout=subprocess.DEVNULL)
    print(f"{datetime.datetime.now():%F %T} {name} {size >> 20} МБ, копий на NAS: {len(dates) - len(old)}")


if __name__ == "__main__":
    main()
