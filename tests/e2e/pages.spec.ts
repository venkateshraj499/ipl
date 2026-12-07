import { expect, test } from "@playwright/test";
import { check, open, saved, sizes, skipToResult, toss } from "./helpers";

const pages: [string, string, string, Parameters<typeof open>[2]][] = [
  ["practice", "/practice", "Practice", {}],
  ["hall of fame", "/hall-of-fame", "Hall of Fame", {}],
  ["a reign", "/hall-of-fame/arjun", "Arjun’s Invincibles", {}],
  ["a past reign", "/hall-of-fame/arjun", "Arjun’s Invincibles", { scenario: "champion" }],
  ["profile", "/profile", "Ravi", {}],
  ["guest profile", "/profile", "Guest", { scenario: "guest" }],
  ["champion profile", "/profile", "Ravi", { scenario: "justWon", change: { shieldUntil: Date.now() + 2_000_000 } }],
  ["a lost title match", "/result/sample-2", "Crown defended", {}],
  ["a practice result", "/result/sample-4", "Practice won", {}],
  ["no such reign", "/hall-of-fame/nobody", "No such reign", {}],
];
for (const size of sizes) {
  for (const [name, url, h1, opts] of pages) {
    test(`${name} on ${size}`, async ({ page }) => {
      const errors = await open(page, url, { ...opts, size });
      await expect(page.getByRole("heading", { level: 1, name: h1, exact: true })).toBeVisible();
      if (url.startsWith("/result/")) await expect(page.getByRole("heading", { name: "Your chance of winning" })).toBeVisible({ timeout: 20_000 });
      await check(page, errors);
      await page.screenshot({ path: `test-results/${name.replaceAll(" ", "-")}-${size}.png`, fullPage: true });
    });
  }
}

for (const [url, text] of [["/practice", "Practice teams didn’t load"], ["/hall-of-fame", "The table didn’t load"], ["/profile", "Your profile didn’t load"], ["/setup", "Your XI didn’t load"], ["/match/preview", "The match didn’t load"]] as const) {
  test(`${url} says when loading fails and can retry`, async ({ page }) => {
    await open(page, url, { scenario: "error" });
    await expect(page.getByRole("heading", { level: 1, name: text })).toBeVisible();
    await page.evaluate(() => {
      const s = JSON.parse(localStorage.getItem("cricket-crown-mock")!);
      localStorage.setItem("cricket-crown-mock", JSON.stringify({ ...s, scenario: "signedIn" }));
    });
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("heading", { level: 1, name: text })).toBeHidden();
  });
}

test("a guest plays a whole practice match without signing in", async ({ page }) => {
  const errors = await open(page, "/practice", { scenario: "guest", size: "phone", change: { draft: [], force: "win" } });
  await page.getByRole("link", { name: /Practise against this XI.*Nets XI/ }).click();
  await expect(page).toHaveURL(/\/build\?vs=nets/);
  await page.getByRole("button", { name: /View XI/ }).click();
  await page.getByRole("button", { name: "Pick for me" }).click();
  await page.getByRole("button", { name: "Continue" }).filter({ visible: true }).first().click();
  await expect(page).toHaveURL(/\/setup\?vs=nets/);
  await page.getByRole("button", { name: "Continue to preview" }).filter({ visible: true }).click();
  await page.getByRole("button", { name: "Play practice match" }).click();
  await toss(page);
  await expect(page.getByText("Practice match")).toBeVisible();
  await skipToResult(page);
  await page.getByRole("link", { name: "See the result" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Practice won" })).toBeVisible();
  await check(page, errors);
  const s = await saved(page);
  expect(s.viewer).toBeNull();
  expect(s.attempts).toBe(5);
  expect(s.draft).toEqual([]);
  await page.getByRole("link", { name: "Play again" }).click();
  await expect(page).toHaveURL(/\/match\/preview\?vs=nets/);
});

test("a past reign leads to practice against it", async ({ page }) => {
  await open(page, "/hall-of-fame", { scenario: "champion" });
  await page.getByRole("tab", { name: "Reigns" }).click();
  await page.getByRole("link", { name: /Arjun’s Invincibles/ }).first().click();
  const xi = page.getByRole("region", { name: "The XI" }).getByRole("button");
  await expect(xi).toHaveCount(11);
  await xi.first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: "Practise against this XI" }).click();
  await expect(page).toHaveURL(/\/build\?vs=arjun/);
});

test("profile: rename, settings, history and sign out", async ({ page }) => {
  await open(page, "/profile");
  await expect(page.getByRole("heading", { name: "Attempts" })).toHaveCount(0);
  await page.getByRole("button", { name: "Change name" }).click();
  await page.getByLabel("Display name").fill(" ");
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(page.getByText("Enter at least 2 characters.")).toBeVisible();
  await page.getByLabel("Display name").fill("Venkat");
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Venkat" })).toBeVisible();

  await page.getByLabel("Reduce motion").check();
  await expect(page.locator("html")).toHaveAttribute("data-reduced-motion", "");
  await page.locator("label:has(input[name='decision'])", { hasText: "20 sec" }).click();
  await page.getByLabel("Match sounds").check();
  await page.reload();
  await expect(page.getByLabel("Reduce motion")).toBeChecked();
  await expect(page.getByLabel("Match sounds")).toBeChecked();
  await expect(page.getByRole("radio", { name: "20 sec" })).toBeChecked();

  await page.getByRole("link", { name: /Lost to Arjun/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Crown defended" })).toBeVisible();
  await page.getByRole("button", { name: "Watch again" }).click();
  await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
  await page.goto("/profile");
  await page.getByRole("button", { name: "How it works" }).click();
  await expect(page.getByRole("dialog")).toContainText("Challenge as often as you like");
  await expect(page.getByRole("dialog")).not.toContainText(/shield|attempts/);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Guest" })).toBeVisible();
});

test("profile: an ad attempt while attempts are limited", async ({ page }) => {
  await open(page, "/profile", { scenario: "noAttempts", change: { attempts: 2, nextAt: Date.now() + 600_000 } });
  await page.getByRole("button", { name: /Watch an ad for 1 attempt \(3 left/ }).click();
  await expect(page.getByRole("button", { name: /\(2 left/ })).toBeVisible();
  expect((await saved(page)).attempts).toBe(3);
});

test("a champion's profile leaves out the shield when there isn't one", async ({ page }) => {
  await open(page, "/profile", { scenario: "champion" });
  await expect(page.getByText("Title defences")).toBeVisible();
  await expect(page.getByText("Shield", { exact: true })).toHaveCount(0);
});

test("first visit explains the game once", async ({ page }) => {
  await page.goto("/");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.waitForTimeout(500);
  await expect(dialog).toBeHidden();
});

test("offline shows a notice", async ({ page, context }) => {
  await open(page, "/practice");
  await expect(page.getByRole("heading", { level: 1, name: "Practice" })).toBeVisible();
  await context.setOffline(true);
  await expect(page.getByText("You’re offline.")).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByText("You’re offline.")).toBeHidden();
});

test("the shield ending is announced on other screens", async ({ page }) => {
  await open(page, "/practice", { scenario: "shield", change: { shieldUntil: Date.now() + 4000 } });
  await expect(page.getByText("Challenges are open again.").first()).toBeVisible({ timeout: 10_000 });
});

test("a wrong address shows a 404 page", async ({ page }) => {
  await open(page, "/nope");
  await expect(page.getByRole("heading", { level: 1, name: "No such page" })).toBeVisible();
  await page.getByRole("link", { name: "Back to Home" }).click();
  await expect(page).toHaveURL(/\/$/);
});

test("reduced motion stops animation", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, "/match/preview");
  await page.getByRole("button", { name: "Play for the crown" }).click();
  await toss(page);
  const longest = await page.evaluate(() => Math.max(0, ...document.getAnimations().map((a) => Number(a.effect?.getComputedTiming().duration) || 0)));
  expect(longest).toBeLessThanOrEqual(200);
});
