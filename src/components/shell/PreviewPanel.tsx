"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { forced, mockApi, scenarios, type Forced, type Scenario } from "@/lib/api/MockGameApi";

const item = "min-h-11 w-full rounded-sm px-3 text-left hover:bg-board-raised";

/** Development only: switch the mock between states. */
export function PreviewPanel() {
  const path = usePathname();
  const [force, setForce] = useState<Forced>("any");
  useEffect(() => {
    const t = setTimeout(() => setForce(mockApi.getForce()), 0);
    return () => clearTimeout(t);
  }, []);
  if (path.startsWith("/match/") && path !== "/match/preview") return null;
  return (
    <details className="fixed bottom-20 right-4 z-40 rounded-md border border-control bg-ground text-sm open:w-56 md:bottom-4">
      <summary className="flex min-h-11 cursor-pointer items-center justify-center px-3 font-semibold">States</summary>
      <div className="max-h-[60dvh] overflow-y-auto border-t border-rule p-1">
        <label className="flex flex-col gap-1 px-3 py-2">
          Next match
          <select
            value={force}
            onChange={(e) => { const f = e.target.value as Forced; setForce(f); mockApi.setForce(f); }}
            className="min-h-11 rounded-md border border-control bg-ground px-2"
          >
            {(Object.keys(forced) as Forced[]).map((f) => <option key={f} value={f}>{forced[f]}</option>)}
          </select>
        </label>
        {(Object.keys(scenarios) as Scenario[]).map((s) => <button key={s} type="button" onClick={() => mockApi.setScenario(s)} className={item}>{scenarios[s]}</button>)}
        <div className="border-t border-rule">
          <button type="button" onClick={() => mockApi.stealTitle()} className={item}>Someone takes the title</button>
          <button type="button" onClick={() => mockApi.hurry()} className={item}>End timers in 5s</button>
        </div>
      </div>
    </details>
  );
}
