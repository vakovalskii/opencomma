"use client";
// Просмотр файлов агента: HTML-страница в песочнице, презентация или документ — картинками страниц с показом на весь экран.
import { useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { t } from "@/lib/i18n";
import { standaloneHtml } from "@/lib/preview";
import { Icon } from "./icons";
import { ImageReader } from "./local-image";

// Страницу написал агент, возможно по чужим материалам: без allow-same-origin она не видит ни сессию, ни интерфейс.
export function HtmlPreview({ path, html }: { path: string; html: string }) {
  const read = useContext(ImageReader);
  const [doc, setDoc] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    if (read) void standaloneHtml(path, html, read).then((d) => { if (live) setDoc(d); });
    return () => { live = false; };
  }, [path, html, read]);
  if (doc === null) return <p className="p-4 text-sm text-[var(--faint)]">{t("loading…")}</p>;
  return (
    <iframe srcDoc={doc} title={path.split("/").pop()} sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" data-html-preview
      onLoad={(e) => e.currentTarget.focus()} className="block h-full w-full border-0 bg-white" />
  );
}

function PageImage({ path, n, eager, className }: { path: string; n: number; eager?: boolean; className: string }) {
  const read = useContext(ImageReader);
  const [src, setSrc] = useState<string | null>(null);
  const [near, setNear] = useState(!!eager);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (near || !box.current) return;
    const seen = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) setNear(true); }, { rootMargin: "800px" });
    seen.observe(box.current);
    return () => seen.disconnect();
  }, [near]);
  useEffect(() => {
    let live = true;
    if (near && read) read(path).then((s) => { if (live) setSrc(s); }, () => {});
    return () => { live = false; };
  }, [near, read, path]);
  return src ? <img src={src} alt={String(n)} data-page={n} className={className} />
    : <div ref={box} className="aspect-video w-full animate-pulse rounded-lg bg-[var(--panel-2)]" />;
}

export function PagesPreview({ path }: { path: string }) {
  const read = useContext(ImageReader);
  const [res, setRes] = useState<{ pages: string[]; total: number } | null>(null);
  const [error, setError] = useState("");
  const [show, setShow] = useState<number | null>(null); // номер страницы в показе на весь экран

  useEffect(() => {
    let live = true;
    read?.request("command/exec", { command: ["file-preview", path], cwd: "/workspace", timeoutMs: 300_000 })
      .then((r) => {
        if (r.exitCode) throw new Error(r.stderr.trim() || `exit ${r.exitCode}`);
        if (live) setRes(JSON.parse(r.stdout));
      })
      .catch((e) => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [read, path]);

  if (error) return <p className="text-sm text-[var(--red)]">{t("Couldn't show the file: {error}. You can download it.", { error })}</p>;
  if (!res) return <p className="text-sm text-[var(--faint)]">{t("Preparing the pages, the first time takes up to a minute…")}</p>;
  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-3 text-sm text-[var(--muted)]">
        <span>{res.total > res.pages.length ? t("Shown: {n} of {total}", { n: res.pages.length, total: res.total }) : t("Pages: {n}", { n: res.total })}</span>
        <button onClick={() => setShow(0)} data-present className="rounded-lg bg-[var(--panel)] px-3 py-1 hover:text-[var(--accent)]">{t("Full screen")}</button>
      </div>
      <div className="mx-auto flex max-w-4xl flex-col gap-3">
        {res.pages.map((p, i) => (
          <button key={p} onClick={() => setShow(i)} className="block w-full">
            <PageImage path={p} n={i + 1} className="w-full rounded-lg border border-[var(--border)]" />
          </button>
        ))}
      </div>
      {show !== null && createPortal(<Slides pages={res.pages} at={show} go={setShow} />, document.body)}
    </>
  );
}

function Slides({ pages, at, go }: { pages: string[]; at: number; go: (n: number | null) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const touch = useRef(0);
  const step = (d: number) => go(Math.min(pages.length - 1, Math.max(0, at + d)));
  const latest = useRef(step);
  latest.current = step;
  const close = useRef(() => go(null));

  useEffect(() => {
    // iPhone не умеет Fullscreen API для страниц: там показ просто занимает всё окно.
    void box.current?.requestFullscreen?.().catch(() => {});
    let entered = false;
    const change = () => { if (document.fullscreenElement) entered = true; else if (entered) close.current(); };
    const key = (e: KeyboardEvent) => {
      const d = { ArrowRight: 1, ArrowDown: 1, PageDown: 1, " ": 1, ArrowLeft: -1, ArrowUp: -1, PageUp: -1 }[e.key];
      if (e.key !== "Escape" && !d) return;
      e.preventDefault();
      e.stopImmediatePropagation(); // Esc закрывает показ, а не весь файл (Viewer при открытом показе его пропускает)
      d ? latest.current(d) : close.current();
    };
    document.addEventListener("fullscreenchange", change);
    window.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("fullscreenchange", change);
      window.removeEventListener("keydown", key, true);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    };
  }, []);

  return (
    <div ref={box} data-slides className="fixed inset-0 z-[60] flex items-center justify-center bg-black"
      onTouchStart={(e) => { touch.current = e.touches[0].clientX; }}
      onTouchEnd={(e) => { const d = e.changedTouches[0].clientX - touch.current; if (Math.abs(d) > 40) { e.preventDefault(); step(d < 0 ? 1 : -1); } }}>
      <PageImage key={pages[at]} path={pages[at]} n={at + 1} eager className="max-h-full max-w-full object-contain" />
      {at + 1 < pages.length && <div key={pages[at + 1]} className="hidden"><PageImage path={pages[at + 1]} n={at + 2} eager className="" /></div>}
      <button onClick={() => step(-1)} aria-label={t("Previous")} className="absolute inset-y-0 left-0 w-1/3 cursor-w-resize" />
      <button onClick={() => step(1)} aria-label={t("Next")} className="absolute inset-y-0 right-0 w-2/3 cursor-e-resize" />
      <span className="absolute bottom-3 rounded-md bg-black/60 px-2 py-1 font-mono text-xs text-white/70">{at + 1} / {pages.length}</span>
      <button onClick={() => go(null)} aria-label={t("Close")} className="absolute right-3 top-[max(0.75rem,env(safe-area-inset-top))] rounded-lg bg-black/60 p-2.5 text-white/80 hover:text-white">
        <Icon name="plus" size={16} className="rotate-45" />
      </button>
    </div>
  );
}
