import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import champions from "../../src/data/champions.json" with { type: "json" };
import { seed, type Scenario } from "./seed";

export const SIZES = { phone: { width: 390, height: 844 }, tablet: { width: 768, height: 1024 }, desktop: { width: 1280, height: 800 } } as const;
export type Size = keyof typeof SIZES;
export const sizes = Object.keys(SIZES) as Size[];

/** Opens a page with a legal XI saved. Returns the list errors are added to. */
export async function open(page: Page, url: string, opts: { scenario?: Scenario; size?: Size; change?: Record<string, unknown> } = {}) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.setViewportSize(SIZES[opts.size ?? "desktop"]);
  await seed(page, opts.scenario ?? "signedIn", { draft: champions.ravi, nextAt: null, ...opts.change });
  await page.goto(url);
  return errors;
}

/** No sideways scrolling, no axe violations, no cut-off button labels. */
export async function check(page: Page, errors: string[]) {
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  const clipped = await page.locator("button:visible, a:visible").evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline" && !e.querySelector(".truncate") && !e.className.includes("sr-only")).map((e) => e.textContent));
  expect(clipped).toEqual([]);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).slice(0, 3).join(" | ")}`)).toEqual([]);
  expect(errors).toEqual([]);
}

export async function toss(page: Page, choice: "Bat first" | "Bowl first" = "Bowl first") {
  await page.getByRole("button", { name: "Heads" }).click();
  const choose = page.getByRole("button", { name: choice });
  const start = page.getByRole("button", { name: "Start the match" });
  await expect(choose.or(start)).toBeVisible();
  await choose.or(start).click();
  await expect(page.getByRole("tab", { name: "Scorecard" })).toBeVisible();
}

export async function startTitle(page: Page, mode: "full" | "tactical" = "full", choice?: "Bat first" | "Bowl first") {
  if (mode === "tactical") await page.getByRole("radio", { name: /Tactical/ }).check();
  await page.getByRole("button", { name: "Play for the crown" }).click();
  await toss(page, choice);
}

export async function skipToResult(page: Page) {
  await page.getByRole("button", { name: "Skip" }).click();
  await page.getByRole("button", { name: "Skip to result" }).click();
  await expect(page.getByRole("link", { name: "See the result" })).toBeVisible();
}

export const saved = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("cricket-crown-mock")!));
/** Moves a match's first ball back in time, so its 2-minute window is nearly over. */
export const age = (page: Page, ms: number) => page.evaluate((by) => {
  const s = JSON.parse(localStorage.getItem("cricket-crown-mock")!);
  s.matches[0].playedAt -= by;
  localStorage.setItem("cricket-crown-mock", JSON.stringify(s));
}, ms);
