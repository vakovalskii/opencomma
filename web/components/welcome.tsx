"use client";
// Первый запуск: вместо тура — одно действие «познакомиться» и примеры дел, которые подставляются черновиком.
// Поле ввода под карточкой работает как обычно: написал дело — знакомство подождёт.
import { t } from "@/lib/i18n";

export function Welcome({ disabled, onMeet, onDraft }: { disabled: boolean; onMeet: () => void; onDraft: (text: string) => void }) {
  const ideas = [
    [t("Keep an eye on news"), t("Keep an eye on the news about ")],
    [t("Find and compare"), t("Find and compare for me: ")],
    [t("Remind me"), t("Remind me to ")],
  ];
  return (
    <div className="mb-6 flex w-full max-w-xl flex-col items-center text-center" data-welcome>
      <h1 className="text-2xl font-semibold tracking-tight md:text-[28px]">{t("Hi, I am OpenComma,")}</h1>
      <p className="mt-3 text-[var(--fg)]/80">{t("your own agent. I search, keep an eye on things, remind and remember what we agreed on, also while you are away.")}</p>
      <p className="mt-2 text-sm text-[var(--muted)]">{t("Give me something to do right away, or let's get acquainted: one question at a time, stop whenever you like.")}</p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <button type="button" onClick={onMeet} disabled={disabled} data-meet
          className="rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-medium text-black disabled:opacity-40">{t("Let's get acquainted")}</button>
        {ideas.map(([label, text]) => (
          <button key={label} type="button" onClick={() => onDraft(text)} data-idea
            className="rounded-full border border-[var(--border)] px-4 py-2 text-sm text-[var(--muted)] hover:text-[var(--fg)]">{label}</button>
        ))}
      </div>
    </div>
  );
}
