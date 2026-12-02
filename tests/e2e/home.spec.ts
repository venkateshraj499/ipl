import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { seed, type Scenario } from "./seed";

async function open(page: Page, scenario: Scenario, change: Record<string, unknown> = {}) {
  await seed(page, scenario, change);
  await page.goto("/");
}

const states: [Scenario, string, string][] = [
  ["guest", "Arjun holds the crown", "Challenging needs a sign-in"],
  ["signedIn", "Arjun holds the crown", "A challenge uses 1 of your 4 attempts"],
  ["shield", "Meera just took the crown", "Challenges reopen in"],
  ["noAttempts", "Arjun holds the crown", "No attempts left"],
  ["justWon", "You hold the crown", "Your title is protected for"],
  ["champion", "You hold the crown", "Practise against past champions"],
  ["error", "The champion didn’t load", "Try again"],
];

for (const width of [390, 768, 1280]) {
  for (const [scenario, title, text] of states) {
    test(`${scenario} at ${width}px`, async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      await open(page, scenario);
      await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
      await expect(page.getByText(text).first()).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
      expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(" | ")}`)).toEqual([]);
      await page.screenshot({ path: `test-results/home-${scenario}-${width}.png`, fullPage: true });
      expect(errors).toEqual([]);
    });
  }
}

test("guest signs in on the way to a challenge", async ({ page }) => {
  await open(page, "guest");
  await page.getByRole("button", { name: "Challenge for the crown" }).click();
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await page.getByRole("button", { name: "Save and build my XI" }).click();
  await expect(page.getByText("Enter at least 2 characters.")).toBeVisible();
  await page.getByLabel("Display name").fill("Venkat");
  await page.getByRole("button", { name: "Save and build my XI" }).click();
  await expect(page).toHaveURL(/\/build$/);
  await page.reload();
  await expect(page.getByText("Venkat")).toBeVisible();
});

test("an expired shield reopens challenges without a reload", async ({ page }) => {
  await open(page, "shield", { shieldUntil: Date.now() + 4000 });
  await expect(page.getByText("Challenges reopen in")).toBeVisible();
  await expect(page.getByRole("link", { name: "Challenge for the crown" })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole("heading", { level: 1, name: "Meera holds the crown" })).toBeVisible();
  await expect(page.getByText("Challenges are open again.").first()).toBeVisible();
});

test("a refilled attempt unlocks the challenge", async ({ page }) => {
  await open(page, "noAttempts", { nextAt: Date.now() + 4000 });
  await expect(page.getByRole("link", { name: "Challenge for the crown" })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole("img", { name: "1 of 5 attempts left" })).toBeVisible();
});

test("an ad attempt unlocks the challenge", async ({ page }) => {
  await open(page, "noAttempts");
  await page.getByRole("button", { name: "Watch an ad for 1 attempt" }).click();
  await expect(page.getByRole("link", { name: "Challenge for the crown" })).toBeVisible();
});

test("no ad button once the daily cap is used", async ({ page }) => {
  await open(page, "noAttempts", { adsLeft: 0 });
  await expect(page.getByRole("button", { name: "No more ad attempts today" })).toBeDisabled();
});

test("phone shows the champion's XI in a sheet", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "guest");
  await page.getByRole("button", { name: "See the XI" }).click();
  const dialog = page.getByRole("dialog", { name: "Arjun’s Invincibles" });
  await expect(dialog.getByRole("listitem")).toHaveCount(11);
  await page.waitForTimeout(400);
  await page.screenshot({ path: "test-results/home-xi-sheet-390.png" });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "See the XI" })).toBeFocused();
});

test("keyboard reaches the challenge, and champion data appears quickly", async ({ page }) => {
  await open(page, "guest");
  const start = Date.now();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(Date.now() - start).toBeLessThan(1500);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Challenge for the crown" })).toBeFocused();
});
