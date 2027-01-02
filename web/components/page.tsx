"use client";
// Общая рамка разделов кокпита: заголовок, пояснение и выход обратно к чату.
import type { ReactNode } from "react";
import { t } from "@/lib/i18n";
import { Icon } from "./icons";

export const card = "rounded-xl border border-[var(--border)] bg-[var(--panel)] p-4";

export function BackButton({ onBack }: { onBack: () => void }) {
  return (
    <button onClick={onBack} title="Esc" data-back
      className="-ml-2 flex w-fit shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-sm text-[var(--muted)] hover:bg-[var(--panel)] hover:text-[var(--fg)]">
      <Icon name="chevron" size={14} className="rotate-90" />{t("To the chat")}
    </button>
  );
}

export function Page({ title, about, onBack, children }: { title: string; about?: string; onBack: () => void; children: ReactNode }) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto" data-section>
      <div className="mx-auto flex max-w-3xl flex-col gap-3 px-4 py-5 sm:px-6">
        <BackButton onBack={onBack} />
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        {about && <p className="mb-1 text-sm text-[var(--muted)]">{about}</p>}
        {children}
      </div>
    </div>
  );
}
