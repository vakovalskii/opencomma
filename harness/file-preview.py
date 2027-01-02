#!/usr/bin/env python3
"""file-preview <файл>: PPTX, PDF, DOCX и родня -> картинки страниц. Печатает JSON {"pages": [пути], "total": N}.

Зовут двое: интерфейс (просмотр в чате) и сам агент (проверить, как выглядят его слайды).
Кеш в /tmp по пути, времени и размеру файла; одновременно идёт одна конвертация, чтобы LibreOffice не съел память.
"""
import fcntl, hashlib, json, os, shutil, subprocess, sys, zipfile
from pathlib import Path

ROOT = Path(os.environ.get("PREVIEW_DIR", "/tmp/opencomma-preview"))
OFFICE = {".pptx", ".ppt", ".ppsx", ".odp", ".docx", ".doc", ".odt", ".rtf"}
ZIPPED = {".pptx", ".ppsx", ".odp", ".docx", ".odt"}
MAX_PAGES, KEEP = 150, 20


def fail(msg):
    print(msg, file=sys.stderr)
    sys.exit(1)


def run(cmd, timeout):
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
    except subprocess.TimeoutExpired:
        fail(f"{cmd[0]}: timeout after {timeout} s")
    if r.returncode:
        fail((r.stderr or r.stdout).strip()[-400:] or f"{cmd[0]}: exit {r.returncode}")


def main():
    if len(sys.argv) != 2:
        fail("usage: file-preview <file.pptx|pdf|docx|…>")
    src = Path(sys.argv[1]).resolve()
    ext = src.suffix.lower()
    if not src.is_file():
        fail(f"no such file: {src}")
    if ext != ".pdf" and ext not in OFFICE:
        fail(f"unsupported type: {ext or 'no extension'}")
    # Битый файл LibreOffice открывает как текст и рисует мусор вместо ошибки.
    if ext in ZIPPED and not zipfile.is_zipfile(src):
        fail(f"the file is damaged or is not a real {ext}")
    st = src.stat()
    out = ROOT / hashlib.sha256(f"{src}\0{st.st_mtime_ns}\0{st.st_size}".encode()).hexdigest()[:24]
    done = out / "done.json"
    ROOT.mkdir(parents=True, exist_ok=True)
    with open(ROOT / "lock", "w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        if not done.exists():
            shutil.rmtree(out, ignore_errors=True)
            out.mkdir()
            pdf = src
            if ext != ".pdf":
                copy = out / f"in{ext}"  # имя файла бывает любым, конвертеру даём простое
                shutil.copyfile(src, copy)
                run(["soffice", f"-env:UserInstallation=file://{ROOT}/profile", "--headless", "--norestore",
                     "--convert-to", "pdf", "--outdir", str(out), str(copy)], 150)
                pdf = out / "in.pdf"
                if not pdf.exists():
                    fail("LibreOffice could not open the file")
            run(["pdftoppm", "-jpeg", "-jpegopt", "quality=85", "-scale-to-x", "1600", "-scale-to-y", "-1",
                 "-l", str(MAX_PAGES), str(pdf), str(out / "p")], 120)
            pages = sorted(out.glob("p-*.jpg"), key=lambda p: int(p.stem.split("-")[1]))
            if not pages:
                fail("the file has no pages")
            info = subprocess.run(["pdfinfo", str(pdf)], capture_output=True, text=True).stdout
            total = next((int(l.split()[1]) for l in info.splitlines() if l.startswith("Pages:")), len(pages))
            done.write_text(json.dumps({"pages": [str(p) for p in pages], "total": total}))
            old = sorted((d for d in ROOT.iterdir() if (d / "done.json").exists()), key=lambda d: d.stat().st_mtime)
            for d in old[:-KEEP]:
                shutil.rmtree(d, ignore_errors=True)
        print(done.read_text())


main()
