import { expect, test } from "@playwright/test";
import { age, check, open, saved, sizes, skipToResult, startTitle } from "./helpers";
import champions from "../../src/data/champions.json" with { type: "json" };
import catalogue from "../../src/data/catalogue.json" with { type: "json" };

for (const size of sizes) {
  test(`winning the title on ${size}`, async ({ page }) => {
    const errors = await open(page, "/match/preview", { size, change: { force: "win" } });
    await startTitle(page);
    await skipToResult(page);
    await expect(page.getByRole("heading", { name: "You’ve beaten the champion" })).toBeVisible();
    // The crown is theirs straight away: no wait after the match.
    await page.getByRole("link", { name: "See the result" }).click();
    const moment = page.getByRole("dialog", { name: "You’re No. 1" });
    await expect(moment).toBeVisible({ timeout: 15_000 });
    await expect(moment.getByRole("timer", { name: "Time left to pick your ground" })).toHaveText(/00:[3-5]\d|01:00/);
    await expect(moment.getByRole("link", { name: "Pick your ground" })).toBeVisible();
    await page.waitForTimeout(1300);
    await check(page, errors);
    await moment.getByRole("button", { name: "See the result" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Dethroned!" })).toBeVisible();
    await expect(page.getByText("Your title is protected for")).toHaveCount(0);
    // Ravi starts 4th this week on −1. The crown takes him to 2, level with Meera, who got there first.
    await expect(page.getByText("+3 points for taking the crown. Still 4th this week, level on points with Meera.")).toBeVisible();
    await expect(page.getByText("You and Arjun are level, 1–1.")).toBeVisible();
    const why = page.getByRole("region", { name: "Why you won" });
    await expect(why.getByRole("heading", { name: "Your chance of winning" })).toBeVisible({ timeout: 20_000 });
    for (const label of ["Turning point", "What won it", "Was it luck?"]) await expect(why.getByText(label, { exact: false }).first()).toBeVisible();
    await expect(why.getByText(/in 100 matches|every match/).first()).toBeVisible();
    await check(page, errors);
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: "Dethroned!" })).toBeVisible();
    await page.waitForTimeout(400);
    await expect(moment).toHaveCount(0);

    await page.getByRole("button", { name: "Share your win" }).click();
    for (const f of ["Square", "Wide"]) {
      await page.getByRole("button", { name: f }).click();
      const download = page.waitForEvent("download");
      await page.getByRole("button", { name: "Download image" }).click();
      expect((await download).suggestedFilename()).toContain(f.toLowerCase());
    }
    await check(page, errors);
    await page.keyboard.press("Escape");
    await page.getByRole("link", { name: "View your reign" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "You hold the crown" })).toBeVisible();
    await check(page, errors);
    await page.goto("/hall-of-fame");
    await expect(page.getByRole("row", { name: /Champion:\s*Ravi/ })).toBeVisible();
    await page.getByRole("tab", { name: "Reigns" }).click();
    await expect(page.getByRole("link", { name: /Ravi’s XI/ }).first()).toBeVisible();
  });
}

test("losing shows the defence and blocks the same XI until 3 players change", async ({ page }) => {
  const errors = await open(page, "/match/preview", { size: "phone", change: { force: "lose" } });
  await startTitle(page);
  await skipToResult(page);
  await page.getByRole("link", { name: "See the result" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Crown defended" })).toBeVisible();
  await expect(page.getByText(/Arjun defended the Batting Belter: that’s title defence number 9/)).toBeVisible();
  await expect(page.getByText("−1 point for the failed challenge. Down to 5th this week, 1 point behind Kabir.")).toBeVisible();
  await expect(page.getByText("Arjun leads you 2–0.")).toBeVisible();
  const why = page.getByRole("region", { name: "Why you lost" });
  await expect(why.getByText(/against this one/)).toBeVisible({ timeout: 20_000 });
  await expect(why.getByRole("row", { name: /^Top order/ })).toBeHidden();
  await why.getByText("See the numbers").click();
  await expect(why.getByRole("row", { name: /^Top order/ })).toBeVisible();
  await expect(why.getByRole("heading", { name: "What to change" })).toBeVisible();
  await check(page, errors);
  await page.goto("/setup");
  await expect(page.getByRole("heading", { level: 1, name: "Your XI isn’t ready" })).toBeVisible();
  await expect(page.getByText(/Change 3 more players/)).toBeVisible();
  await page.goto("/");
  await expect(page.getByText(/Ravi/).filter({ visible: true }).first()).toBeVisible();
  expect((await saved(page)).attempts).toBe(4);
  await expect(page.getByRole("img", { name: /attempts left/ })).toHaveCount(0);
  await expect(page.getByText("Challenge as often as you like")).toBeVisible();
});

test("if someone else takes the title first, it’s an exhibition", async ({ page }) => {
  const errors = await open(page, "/match/preview", { change: { force: "win" } });
  await startTitle(page);
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("cricket-crown-mock")!);
    localStorage.setItem("cricket-crown-mock", JSON.stringify({ ...s, scenario: "shield", title: null, shieldUntil: Date.now() + 2_700_000, defended: 0 }));
  });
  await age(page, 121_000);
  await skipToResult(page);
  await page.getByRole("link", { name: "See the result" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Crown already taken" })).toBeVisible();
  await expect(page.getByText("so this match doesn’t count")).toBeVisible();
  await expect(page.getByText("Your attempt is back")).toHaveCount(0);
  await check(page, errors);
  expect((await saved(page)).attempts).toBe(4);
});

test("the title changing while building offers to remove the locked players", async ({ page }) => {
  const meera = champions.meera.map((id) => catalogue.find((p) => p.id === id)!).filter((p) => !champions.arjun.includes(p.id));
  await open(page, "/build", { scenario: "shield", change: { shieldUntil: Date.now() + 2_700_000, draft: meera.slice(0, 3).map((p) => p.id) } });
  await expect(page.getByText(/3 of your players/).first()).toBeVisible();
});

test("copying the link confirms it", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page, "/result/sample-2");
  await page.getByRole("button", { name: "Share", exact: true }).click();
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect(page.getByText("Link copied.")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("/result/sample-2");
});

test("the main path works with the keyboard alone", async ({ page }) => {
  test.setTimeout(60_000);
  await open(page, "/", { change: { force: "lose" } });
  const press = async (role: "link" | "button", name: string | RegExp) => {
    const el = page.getByRole(role, { name }).filter({ visible: true }).first();
    await expect(el).toBeVisible();
    for (let i = 0; i < 150 && !(await el.evaluate((e) => e === document.activeElement)); i++) await page.keyboard.press("Tab");
    await expect(el).toBeFocused();
    await page.keyboard.press("Enter");
  };
  await press("link", "Challenge for the crown");
  await expect(page).toHaveURL(/\/build/);
  await press("button", "Continue");
  await expect(page).toHaveURL(/\/setup/);
  await press("button", "Continue to preview");
  await press("button", "Play for the crown");
  await press("button", "Heads");
  await page.waitForTimeout(2000);
  await press("button", /^(Bat first|Start the match)$/);
  await press("button", "Skip");
  await press("button", "Skip to result");
  await press("link", "See the result");
  await expect(page.getByRole("heading", { level: 1, name: "Crown defended" })).toBeVisible();
});
