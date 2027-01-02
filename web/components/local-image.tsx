// Картинки из файлов харнесса (генерации, вложения): браузер тянет их через fs/readFile окна и показывает миниатюрами.
import { createContext, useContext, useEffect, useState } from "react";
import { t } from "@/lib/i18n";
import { Icon } from "./icons";

type Request = (m: string, p: unknown) => Promise<any>;
type Reader = ((path: string) => Promise<string>) & { request: Request }; // → data: URL; request — для просмотра, которому нужна команда в контейнере
export const ImageReader = createContext<Reader | null>(null);

const cache = new Map<string, Promise<string>>();
const mime = (p: string) => (/\.jpe?g$/i.test(p) ? "image/jpeg" : /\.webp$/i.test(p) ? "image/webp" : /\.gif$/i.test(p) ? "image/gif" : /\.png$/i.test(p) ? "image/png" : "application/octet-stream");

export function makeReader(request: Request): Reader {
  const read = (path: string): Promise<string> => {
    // Картинки не меняются, а документ агент мог только что поправить: его читаем заново.
    if (!isLocalImage(path)) return request("fs/readFile", { path }).then((r) => `data:${mime(path)};base64,${r.dataBase64}`);
    if (!cache.has(path))
      cache.set(path, request("fs/readFile", { path }).then((r) => `data:${mime(path)};base64,${r.dataBase64}`).catch((e) => {
        cache.delete(path);
        throw e;
      }));
    return cache.get(path)!;
  };
  return Object.assign(read, { request });
}

export const isLocalImage = (src: string) => src.startsWith("/") && /\.(png|jpe?g|webp|gif)$/i.test(src);

// iPhone не скачивает data:-ссылки, а открывает их вместо страницы. На телефоне отдаём файл в «Поделиться»
// (там «Сохранить изображение»), на компьютере — обычная загрузка через blob:.
export async function saveFile(src: string, path: string) {
  const type = mime(path);
  const bytes = Uint8Array.from(atob(src.slice(src.indexOf(",") + 1)), (c) => c.charCodeAt(0));
  const file = new File([bytes], path.split("/").pop() || "image.png", { type });
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; }
    catch (e) { if ((e as Error).name === "AbortError") return; } // закрыли окно сами
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function LocalImage({ path, alt, size = "md" }: { path: string; alt?: string; size?: "sm" | "md" }) {
  const read = useContext(ImageReader);
  const [src, setSrc] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!read) return;
    read(path).then(setSrc).catch((e) => setErr(e.message));
  }, [read, path]);

  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [open]);

  const box = size === "sm" ? "h-24 w-24" : "max-h-80 max-w-full";
  if (err) return <span className="inline-block rounded-lg border border-[var(--border)] px-2 py-1 font-mono text-xs text-[var(--red)]">{path.split("/").pop()}: {err}</span>;
  if (!src) return <span className={`inline-block animate-pulse rounded-xl bg-[var(--panel-2)] ${size === "sm" ? "h-24 w-24" : "h-48 w-48"}`} />;

  return (
    <>
      <button onClick={() => setOpen(true)} title={alt || path} className="group/img relative inline-block overflow-hidden rounded-xl border border-[var(--border)] align-top">
        <img src={src} alt={alt ?? ""} className={`${box} object-cover transition-transform group-hover/img:scale-[1.02]`} />
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-black/85 p-6" onClick={() => setOpen(false)}>
          <img src={src} alt={alt ?? ""} className="max-h-[85vh] max-w-[92vw] rounded-lg shadow-2xl" />
          <div className="flex items-center gap-3 font-mono text-xs text-[var(--muted)]" onClick={(e) => e.stopPropagation()}>
            <span className="hidden truncate sm:inline">{path}</span>
            <button onClick={() => void saveFile(src, path)} data-save-image className="flex shrink-0 items-center gap-1 rounded-md border border-[var(--border)] px-3 py-2 hover:text-[var(--fg)]">
              <Icon name="arrowUp" size={12} className="rotate-180" /> {t("download")}
            </button>
            <button onClick={() => setOpen(false)} title={t("Close")} aria-label={t("Close")} className="shrink-0 rounded-md border border-[var(--border)] p-2 hover:text-[var(--fg)]">
              <Icon name="plus" size={14} className="rotate-45" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
