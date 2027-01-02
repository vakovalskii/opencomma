"use client";
// Длинная вставка из поля ввода: посмотреть целиком, поправить или развернуть прямо в поле.
import { useEffect, useState } from "react";
import { t } from "@/lib/i18n";

export function PasteView({ text, title, onSave, onInline, onClose }: { text: string; title: string; onSave: (text: string) => void; onInline: (text: string) => void; onClose: () => void }) {
  const [value, setValue] = useState(text);
  // Esc и клик мимо закрывают с сохранением: правки не должны пропадать молча.
  const done = () => { if (value !== text) onSave(value); onClose(); };
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); done(); } };
    window.addEventListener("keydown", esc, true);
    return () => window.removeEventListener("keydown", esc, true);
  });
  const btn = "rounded-lg px-3 py-1.5 text-sm";
  return (
    <div onClick={done} role="dialog" aria-modal aria-label={title} className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-8">
      <div onClick={(e) => e.stopPropagation()} data-paste-view className="flex h-[80dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--bg)] shadow-2xl shadow-black/60">
        <div className="border-b border-[var(--border)] px-4 py-2.5 text-sm font-medium">{title}</div>
        <textarea autoFocus value={value} onChange={(e) => setValue(e.target.value)} spellCheck={false}
          className="min-h-0 flex-1 resize-none bg-transparent p-4 text-base leading-relaxed outline-none sm:text-sm" />
        <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border)] px-3 py-2.5">
          <button type="button" onClick={() => { onInline(value); onClose(); }} data-paste-inline className={`${btn} bg-[var(--panel)] hover:text-[var(--accent)]`}>{t("Expand in the message")}</button>
          <button type="button" onClick={done} data-paste-done className={`${btn} bg-[var(--accent)] font-medium text-black`}>{t("Done")}</button>
        </div>
      </div>
    </div>
  );
}
