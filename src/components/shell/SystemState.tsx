"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { Toast } from "@/components/ui/Toast";
import { useGame } from "@/lib/api/GameProvider";
import { useSettings } from "@/lib/settings";

function subscribeOnline(f: () => void) {
  addEventListener("online", f);
  addEventListener("offline", f);
  return () => {
    removeEventListener("online", f);
    removeEventListener("offline", f);
  };
}

/** Offline notice, shield-ended notice on every screen, and the reduced-motion setting. */
export function SystemState() {
  const { home, refresh } = useGame();
  const path = usePathname();
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
  const reduced = useSettings((s) => s.reducedMotion);
  const [toast, setToast] = useState({ open: false, message: "" });
  const until = home.status === "ready" ? home.data.champion.protectedUntil : null;
  const mine = home.status === "ready" && home.data.viewerIsChampion;
  // Home says this itself, and a match shouldn't be interrupted.
  const quiet = path === "/" || (path.startsWith("/match/") && path !== "/match/preview");

  useEffect(() => {
    document.documentElement.toggleAttribute("data-reduced-motion", reduced);
  }, [reduced]);

  useEffect(() => {
    if (until === null || quiet) return;
    const t = setTimeout(() => {
      setToast({ open: true, message: mine ? "Your shield has ended. Challengers can play you now." : "Challenges are open again." });
      refresh();
    }, Math.max(0, until - Date.now()));
    return () => clearTimeout(t);
  }, [until, quiet, mine, refresh]);

  const onOpenChange = useCallback((open: boolean) => setToast((x) => ({ ...x, open })), []);
  return (
    <>
      {!online && <p role="status" className="bg-chalk px-4 py-2 text-center font-medium text-ground">You’re offline. Reconnect to start a match or save your team.</p>}
      <Toast open={toast.open} onOpenChange={onOpenChange} message={toast.message} />
    </>
  );
}
