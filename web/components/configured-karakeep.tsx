"use client";
import { useEffect, useState } from "react";
import type { KarakeepAccess } from "@/app/api/karakeep-access/route";
import { t } from "@/lib/i18n";
import { card } from "./page";

const endpoint = "/api/karakeep-access";
const action = "rounded-lg bg-[var(--panel-2)] px-3 py-1.5 text-sm disabled:opacity-50";

export function ConfiguredKarakeep() {
  const [access, setAccess] = useState<KarakeepAccess | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint, { signal: controller.signal }).then(async (res) => {
      if (!res.ok) throw new Error("Karakeep unavailable");
      setAccess(await res.json());
    }).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, []);

  async function change(mode: KarakeepAccess["mode"]) {
    setBusy(true);
    setError(false);
    try {
      const res = await fetch(endpoint, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ mode }) });
      if (!res.ok) throw new Error("Karakeep update failed");
      setAccess(await res.json());
    } catch { setError(true); } finally { setBusy(false); }
  }

  if (!access && !error) return null;
  const connected = access && access.mode !== "off";
  return (
    <section className={card} data-configured-karakeep>
      <h2 className="font-semibold">Karakeep</h2>
      <p className="mt-1 text-sm text-[var(--muted)]">{t("Search and read saved bookmarks.")}</p>
      {connected && <p className="mt-2 text-sm">{access.mode === "add" ? t("Read and add bookmarks") : t("Read only")}</p>}
      {error && <p role="alert" className="mt-2 text-sm text-[var(--red)]">{t("Couldn't update Karakeep access.")}</p>}
      {access && <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={action} disabled={busy} onClick={() => void change(connected ? "off" : "read")}>
          {connected ? t("Disconnect Karakeep") : t("Connect Karakeep for reading")}
        </button>
        {connected && access.addAvailable && <button type="button" className={action} disabled={busy} onClick={() => void change(access.mode === "add" ? "read" : "add")}>
          {access.mode === "add" ? t("Disable adding bookmarks") : t("Allow adding bookmarks")}
        </button>}
      </div>}
    </section>
  );
}
