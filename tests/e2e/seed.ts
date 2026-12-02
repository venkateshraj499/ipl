import type { Page } from "@playwright/test";

export type Scenario = "guest" | "signedIn" | "shield" | "noAttempts" | "justWon" | "champion" | "error" | "lost";

export async function seed(page: Page, scenario: Scenario, change: Record<string, unknown> = {}) {
  await page.addInitScript(
    ([s, c]) => {
      if (sessionStorage.getItem("seeded")) return;
      sessionStorage.setItem("seeded", "1");
      localStorage.setItem("cricket-crown-intro", "seen");
      const now = Date.now();
      const min = 60_000;
      localStorage.setItem("cricket-crown-mock", JSON.stringify({
        scenario: s,
        viewer: s === "guest" ? null : "Ravi",
        attempts: s === "noAttempts" ? 0 : s === "guest" ? 5 : 4,
        nextAt: s === "guest" ? null : now + 12 * min,
        adsLeft: 3,
        shieldUntil: s === "shield" || s === "justWon" ? now + 45 * min : null,
        draft: [],
        ...c,
      }));
    },
    [scenario, change] as const,
  );
}
