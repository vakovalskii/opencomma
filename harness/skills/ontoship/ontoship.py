#!/usr/bin/env python3
"""ontoship — личная база знаний поверх md + git: дни, горизонтальная лента фактов и gitmark.

Хранилище — обычный markdown в корне базы (по умолчанию /workspace/me, переменная ONTOSHIP_ROOT):
  days/YYYY-MM-DD.md    node_type: day     — проза дня, дописывается
  ribbon/<thread>.md    node_type: thread  — линия сквозь время, факт = строка «- YYYY-MM-DD HH:MM — текст»
Поиск, lint, индекс, граф и запросы по frontmatter делегируются gitmark.py (OntoShip, MIT).
Только stdlib, без сети.
"""
import argparse
import datetime as dt
import os
import re
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
GITMARK = Path(os.environ.get("GITMARK", HERE.parent / "kb-search" / "gitmark.py"))
GEN = "opencomma/ontoship"
GITMARK_CMDS = ("index", "search", "query", "lint", "map", "toc", "health", "stat", "budget", "secrets", "attrs", "serve")


def root() -> Path:
    return Path(os.environ.get("ONTOSHIP_ROOT", "/workspace/me"))


def today() -> str:
    return dt.date.today().isoformat()


def slug(s: str) -> str:
    s = re.sub(r"[^\w\-]+", "-", s.strip().lower(), flags=re.U).strip("-")
    return s or "misc"


def ensure_index(folder: Path, title: str, about: str):
    folder.mkdir(parents=True, exist_ok=True)
    readme = folder / "README.md"
    if not readme.exists():
        readme.write_text(f"# {title}\n\n{about}\n\n", encoding="utf-8")


def add_to_index(folder: Path, name: str, label: str):
    readme = folder / "README.md"
    text = readme.read_text(encoding="utf-8")
    if f"]({name})" not in text:
        with readme.open("a", encoding="utf-8") as f:
            f.write(f"- [{label}]({name})\n")


def split_fm(text: str):
    if text.startswith("---\n"):
        end = text.find("\n---\n", 4)
        if end != -1:
            return text[4:end], text[end + 5:]
    return "", text


def set_fm(fm: str, key: str, value: str) -> str:
    line = f"{key}: {value}"
    if re.search(rf"^{key}:.*$", fm, flags=re.M):
        return re.sub(rf"^{key}:.*$", line, fm, count=1, flags=re.M)
    return fm + ("\n" if fm and not fm.endswith("\n") else "") + line


def q(s: str) -> str:
    return '"' + s.replace("\\", "\\\\").replace('"', '\\"') + '"'


def read_text(a) -> str:
    return sys.stdin.read().strip() if a.stdin else " ".join(a.text).strip()


# ─────────── дни ───────────
def cmd_note(a):
    text = read_text(a)
    if not text:
        sys.exit("пустой текст дня")
    date = a.date or today()
    dt.date.fromisoformat(date)
    days = root() / "days"
    ensure_index(days, "Дни", "Один день — один файл, проза. Индекс дописывается в конец.")
    p = days / f"{date}.md"
    if p.exists():
        fm, body = split_fm(p.read_text(encoding="utf-8"))
        body = body.rstrip() + "\n\n" + text + "\n"
    else:
        fm = (f"node_type: day\ntitle: {q(date)}\ndescription: {q('')}\ndate: {date}\n"
              f"generated: {{ by: {GEN} }}")
        body = f"\n# {date}\n\n{text}\n"
    if a.title:
        fm = set_fm(fm, "title", q(a.title))
        fm = set_fm(fm, "description", q(a.title))
    elif 'description: ""' in fm:
        fm = set_fm(fm, "description", q(text.splitlines()[0][:140]))
    if a.mood:
        fm = set_fm(fm, "mood", a.mood)
    fm = set_fm(fm, "updated", today())
    p.write_text(f"---\n{fm.strip()}\n---\n{body}", encoding="utf-8")
    add_to_index(days, p.name, date)
    print(f"✓ день {date} → {p}")


def cmd_day(a):
    p = root() / "days" / f"{a.date or today()}.md"
    if not p.exists():
        sys.exit(f"нет записи дня {p.stem}")
    print(p.read_text(encoding="utf-8"))


def cmd_days(a):
    days = sorted((root() / "days").glob("????-??-??.md"), reverse=True)[: a.n]
    for p in days:
        fm, _ = split_fm(p.read_text(encoding="utf-8"))
        m = re.search(r"^title:\s*(.*)$", fm, flags=re.M)
        title = m.group(1).strip().strip('"') if m else ""
        print(f"{p.stem}  {title if title != p.stem else ''}".rstrip())
    if not days:
        print("(дней пока нет)")


# ─────────── лента фактов ───────────
FACT = re.compile(r"^- (\d{4}-\d{2}-\d{2})(?: (\d{2}:\d{2}))? — (.+)$")


def cmd_fact(a):
    text = read_text(a)
    if not text:
        sys.exit("пустой факт")
    rib = root() / "ribbon"
    ensure_index(rib, "Лента фактов", "Горизонтальные линии сквозь время: проект, тема, человек. Один файл — одна линия.")
    name = slug(a.thread)
    p = rib / f"{name}.md"
    when = a.date or today()
    stamp = when if a.date else dt.datetime.now().strftime("%Y-%m-%d %H:%M")
    if not p.exists():
        p.write_text(
            f"---\nnode_type: thread\ntitle: {q(a.thread)}\ndescription: {q('Линия фактов: ' + a.thread)}\n"
            f"updated: {when}\ngenerated: {{ by: {GEN} }}\n---\n\n# {a.thread}\n\n", encoding="utf-8")
    fm, body = split_fm(p.read_text(encoding="utf-8"))
    fm = set_fm(fm, "updated", today())
    line = f"- {stamp} — {' '.join(text.split())}"
    p.write_text(f"---\n{fm.strip()}\n---\n{body.rstrip()}\n{line}\n", encoding="utf-8")
    add_to_index(rib, p.name, a.thread)
    print(f"✓ факт → {a.thread}: {line[2:]}")


def facts(thread_file: Path):
    for ln in thread_file.read_text(encoding="utf-8").splitlines():
        m = FACT.match(ln)
        if m:
            yield m.group(1), m.group(2) or "", m.group(3)


def cmd_ribbon(a):
    rib = root() / "ribbon"
    files = sorted(p for p in rib.glob("*.md") if p.name != "README.md") if rib.is_dir() else []
    if not a.thread:
        for p in files:
            fs = list(facts(p))
            last = fs[-1][0] if fs else "-"
            print(f"{p.stem:24} {len(fs):4} фактов  последний {last}")
        if not files:
            print("(линий пока нет)")
        return
    p = rib / f"{slug(a.thread)}.md"
    if not p.exists():
        sys.exit(f"нет линии {a.thread}; все линии: ontoship ribbon")
    for d, t, txt in list(facts(p))[-a.n:]:
        print(f"{d} {t:5} {txt}")


def cmd_feed(a):
    """Все линии вперемешку за последние N дней — для утреннего брифа."""
    since = (dt.date.today() - dt.timedelta(days=a.days)).isoformat()
    rows = []
    rib = root() / "ribbon"
    for p in (rib.glob("*.md") if rib.is_dir() else []):
        if p.name == "README.md":
            continue
        rows += [(d, t, p.stem, txt) for d, t, txt in facts(p) if d >= since]
    for d, t, th, txt in sorted(rows):
        print(f"{d} {t:5} [{th}] {txt}")
    if not rows:
        print(f"(фактов с {since} нет)")


# ─────────── поиск ───────────
def cmd_recall(a):
    """Факты ленты по подстроке + ранжированный поиск gitmark по всей базе."""
    words = [w.lower() for w in a.query.split() if len(w) > 2]
    rib = root() / "ribbon"
    hits = []
    for p in (rib.glob("*.md") if rib.is_dir() else []):
        if p.name == "README.md":
            continue
        for d, t, txt in facts(p):
            if any(w in txt.lower() for w in words):
                hits.append(f"{d} [{p.stem}] {txt}")
    if hits:
        print("── лента")
        print("\n".join(sorted(hits)[-20:]))
        print("── база")
    sys.stdout.flush()
    subprocess.call([sys.executable, str(GITMARK), "--root", str(root()), "index"], stdout=subprocess.DEVNULL)
    sys.exit(gitmark(["search", a.query, "-k", str(a.k)]))


def gitmark(args) -> int:
    r = root()
    if not r.is_dir():
        print(f"нет базы {r}: ontoship init", file=sys.stderr)
        return 2
    return subprocess.call([sys.executable, str(GITMARK), "--root", str(r), *args])


def cmd_init(a):
    r = root()
    r.mkdir(parents=True, exist_ok=True)
    if not (r / ".git").exists():
        subprocess.call(["git", "init", "-q", str(r)])
    if not (r / "AGENTS.md").exists():
        (r / "AGENTS.md").write_text(
            "# Память\n\nЛичная база знаний: markdown + git в формате ontoship. Каждая папка — README-индекс.\n\n"
            "- [days/](days/README.md) — дни, проза\n- [ribbon/](ribbon/README.md) — лента фактов по линиям\n",
            encoding="utf-8")
    if not (r / "CLAUDE.md").exists():
        (r / "CLAUDE.md").write_text("@AGENTS.md\n", encoding="utf-8")
    gi = r / ".gitignore"
    if ".gitmark/" not in (gi.read_text() if gi.exists() else ""):
        with gi.open("a") as f:
            f.write(".gitmark/\ndocs/docs-map.html\n")
    ensure_index(r / "days", "Дни", "Один день — один файл, проза. Индекс дописывается в конец.")
    ensure_index(r / "ribbon", "Лента фактов", "Горизонтальные линии сквозь время: проект, тема, человек. Один файл — одна линия.")
    print(f"✓ база {r}")


def commit(msg: str) -> None:
    """Каждое изменение базы — коммит: история того, что и когда агент узнал, и откат ошибок."""
    r = root()
    if not (r / ".git").exists():
        return
    subprocess.call(["git", "-C", str(r), "add", "-A"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    if subprocess.call(["git", "-C", str(r), "diff", "--cached", "--quiet"]) == 0:
        return
    env = {**os.environ, "GIT_AUTHOR_NAME": os.environ.get("GIT_AUTHOR_NAME", "OpenComma"),
           "GIT_AUTHOR_EMAIL": os.environ.get("GIT_AUTHOR_EMAIL", "agent@opencomma.local")}
    env.setdefault("GIT_COMMITTER_NAME", env["GIT_AUTHOR_NAME"]); env.setdefault("GIT_COMMITTER_EMAIL", env["GIT_AUTHOR_EMAIL"])
    subprocess.call(["git", "-C", str(r), "commit", "-q", "-m", msg[:200]], env=env, stdout=subprocess.DEVNULL)


def cmd_commit(a):
    commit(" ".join(a.message) or "update")
    print("✓ commit")


def main(argv=None):
    argv = sys.argv[1:] if argv is None else argv
    if argv and argv[0] in GITMARK_CMDS:
        sys.exit(gitmark(argv))
    ap = argparse.ArgumentParser(
        prog="ontoship",
        description="Личная база знаний (md+git): дни, лента фактов, поиск. "
                    f"Также команды gitmark: {', '.join(GITMARK_CMDS)}. Корень: $ONTOSHIP_ROOT (сейчас {root()}).")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("init", help="создать базу: git, AGENTS.md, days/, ribbon/")
    n = sub.add_parser("note", help="записать или дописать день")
    n.add_argument("text", nargs="*"); n.add_argument("--date"); n.add_argument("--title"); n.add_argument("--mood")
    n.add_argument("--stdin", action="store_true")
    d = sub.add_parser("day", help="показать день"); d.add_argument("date", nargs="?")
    ds = sub.add_parser("days", help="последние дни"); ds.add_argument("-n", type=int, default=14)
    f = sub.add_parser("fact", help="положить факт в линию ленты")
    f.add_argument("text", nargs="*"); f.add_argument("--thread", required=True); f.add_argument("--date")
    f.add_argument("--stdin", action="store_true")
    rb = sub.add_parser("ribbon", help="линии ленты или факты одной линии")
    rb.add_argument("--thread"); rb.add_argument("-n", type=int, default=30)
    fd = sub.add_parser("feed", help="факты всех линий за N дней"); fd.add_argument("--days", type=int, default=7)
    rc = sub.add_parser("recall", help="вспомнить: лента + поиск по базе")
    rc.add_argument("query"); rc.add_argument("-k", type=int, default=8)
    cm = sub.add_parser("commit", help="закоммитить изменения базы"); cm.add_argument("-m", "--message", nargs="*", default=[])
    for name in GITMARK_CMDS:
        sub.add_parser(name, help=f"gitmark {name} по базе (см. gitmark {name} --help)")
    a = ap.parse_args(argv)
    {"init": cmd_init, "note": cmd_note, "day": cmd_day, "days": cmd_days, "fact": cmd_fact,
     "ribbon": cmd_ribbon, "feed": cmd_feed, "recall": cmd_recall, "commit": cmd_commit}[a.cmd](a)
    if a.cmd in ("init", "note", "fact"):
        commit({"init": "init", "note": f"день: {getattr(a, 'date', None) or today()}",
                "fact": f"факт [{getattr(a, 'thread', '')}]"}[a.cmd])


if __name__ == "__main__":
    main()
