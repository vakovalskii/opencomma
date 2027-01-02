"use client";
// Ссылка агента на файл в его контейнере: [шаблон](sandbox:/workspace/…/x.md), (/workspace/…/x.md:12), (file:///…).
// Браузер такой адрес открыть не может, поэтому читаем файл через харнесс и показываем поверх чата.
import { useContext, useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { t } from "@/lib/i18n";
import { Icon } from "./icons";
import { ImageReader, isLocalImage, LocalImage, saveFile } from "./local-image";
import { FileView } from "./markdown";

const MAX_TEXT = 512 * 1024;

// Путь в контейнере или null, если это обычная ссылка.
export function localPath(url: string): string | null {
  const m = url.match(/^(?:sandbox:|file:\/\/)?(\/(?:workspace|home\/codex|tmp)\/.+)$/);
  if (!m) return null;
  const path = m[1].replace(/#.*$/, "").replace(/(:\d+){1,2}$/, "");
  try { return decodeURIComponent(path); } catch { return path; }
}

export function LocalFile({ path, children }: { path: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} title={path} data-local-file={path}
        className="inline-flex max-w-full items-center gap-1 align-baseline text-[var(--accent)] hover:underline">
        <Icon name="file" size={13} className="shrink-0" /><span className="min-w-0 truncate">{children}</span>
      </button>
      {open && createPortal(<Viewer path={path} onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}

function Viewer({ path, onClose }: { path: string; onClose: () => void }) {
  const read = useContext(ImageReader);
  const [data, setData] = useState<string | null>(null);
  const [error, setError] = useState("");
  const name = path.split("/").pop() || path;

  useEffect(() => {
    if (!read) return;
    read(path).then(setData).catch((e) => setError(e.message));
  }, [read, path]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } };
    window.addEventListener("keydown", esc, true);
    return () => window.removeEventListener("keydown", esc, true);
  }, [onClose]);

  let body: ReactNode = <span className="text-sm text-[var(--faint)]">{t("loading…")}</span>;
  if (error) body = <span className="text-sm text-[var(--red)]">{t("Couldn't open the file: {error}", { error })}</span>;
  else if (isLocalImage(path)) body = <LocalImage path={path} alt={name} />;
  else if (data !== null) {
    const bytes = Uint8Array.from(atob(data.slice(data.indexOf(",") + 1)), (c) => c.charCodeAt(0));
    const binary = bytes.subarray(0, 8000).includes(0);
    // Шапку frontmatter прячем: она для агента, человеку нужен текст.
    body = binary || bytes.length > MAX_TEXT
      ? <span className="text-sm text-[var(--muted)]">{t("This file can't be shown here, download it.")}</span>
      : <FileView path={path} content={new TextDecoder().decode(bytes).replace(/\.md$/i.test(path) ? /^---\r?\n[\s\S]*?\r?\n---\r?\n/ : /^(?!)/, "")} />;
  }
  return (
    <div onClick={onClose} role="dialog" aria-modal aria-label={name} className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-8">
      <div onClick={(e) => e.stopPropagation()} className="flex max-h-full w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--bg)] shadow-2xl shadow-black/60" data-file-viewer>
        <div className="flex items-center gap-2 border-b border-[var(--border)] px-4 py-2.5">
          <Icon name="file" size={15} className="shrink-0 text-[var(--teal)]" />
          <span className="min-w-0 flex-1 truncate text-sm font-medium" title={path}>{name}</span>
          <button onClick={() => data && void saveFile(data, path)} disabled={!data} data-download className="rounded-lg bg-[var(--panel)] px-3 py-1 text-sm hover:text-[var(--accent)] disabled:opacity-40">{t("Download")}</button>
          <button onClick={onClose} aria-label={t("Close")} className="grid h-7 w-7 place-items-center rounded-lg text-[var(--muted)] hover:bg-[var(--panel)] hover:text-[var(--fg)]">✕</button>
        </div>
        <div className="min-h-0 overflow-y-auto p-4 sm:p-6">{body}</div>
      </div>
    </div>
  );
}
