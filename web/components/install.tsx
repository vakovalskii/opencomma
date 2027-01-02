"use client";
// "Add to Home Screen". Android/Chrome gives us an install prompt; iOS has no API for it, so we show the steps.
import { useEffect, useState } from "react";
import { t } from "@/lib/i18n";
import { CommaLogo } from "./logo";

type PromptEvent = Event & { prompt: () => Promise<unknown> };

export function InstallButton({ className = "" }: { className?: string }) {
  const [ios, setIos] = useState(false);
  const [prompt, setPrompt] = useState<PromptEvent | null>(null);
  const [help, setHelp] = useState(false);
  useEffect(() => {
    const standalone = matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
    if (standalone) return;
    setIos(/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
    const onPrompt = (e: Event) => { e.preventDefault(); setPrompt(e as PromptEvent); };
    const onInstalled = () => { setPrompt(null); setIos(false); };
    addEventListener("beforeinstallprompt", onPrompt);
    addEventListener("appinstalled", onInstalled);
    return () => { removeEventListener("beforeinstallprompt", onPrompt); removeEventListener("appinstalled", onInstalled); };
  }, []);
  if (!ios && !prompt) return null;
  return (
    <>
      <button type="button" data-install onClick={() => { if (prompt) { void prompt.prompt(); setPrompt(null); } else setHelp(true); }}
        className={`flex items-center justify-center gap-2 rounded-lg border border-[var(--accent)]/40 px-3 py-2.5 text-sm hover:bg-[var(--panel)] ${className}`}>
        <CommaLogo size={18} /> {ios || matchMedia("(pointer: coarse)").matches ? t("Add to Home Screen") : t("Install as an app")}
      </button>
      {help && (
        <div onClick={() => setHelp(false)} className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 sm:items-center">
          <div role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()} className="w-full max-w-sm rounded-2xl border border-[var(--border)] bg-[var(--panel)] p-5 shadow-2xl">
            <h2 className="mb-3 font-semibold">{t("Add to Home Screen")}</h2>
            <ol className="list-decimal space-y-2 pl-5 text-sm text-[var(--muted)]">
              <li>{t("Open this site in Safari.")}</li>
              <li>{t("Tap Share (a square with an arrow up). If you don't see it, open the ••• menu first.")}</li>
              <li>{t("Scroll down and choose “Add to Home Screen”, then “Add”.")}</li>
            </ol>
            <p className="mt-3 text-xs text-[var(--faint)]">{t("The app on the Home Screen may ask you to sign in once more.")}</p>
            <button type="button" onClick={() => setHelp(false)} className="mt-4 w-full rounded-lg bg-[var(--panel-2)] px-3 py-2.5 text-sm">{t("Got it")}</button>
          </div>
        </div>
      )}
    </>
  );
}
