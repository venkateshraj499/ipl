import { expect, test } from "@playwright/test";
import { check, open, saved, sizes, skipToResult, startTitle, toss } from "./helpers";

for (const size of sizes) {
  test(`toss, play, break and scorecard on ${size}`, async ({ page }) => {
    const errors = await open(page, "/match/preview", { size, change: { force: "win" } });
    await page.getByRole("button", { name: "Play for the crown" }).click();
    await expect(page.getByRole("heading", { name: "Call the toss" })).toBeVisible();
    await check(page, errors);
    await toss(page);
    await page.getByRole("button", { name: "4x" }).click();
    await expect(page.getByText(/^2\.\d ov$/).first()).toBeVisible({ timeout: 30_000 });
    await page.getByRole("button", { name: "Pause" }).click();
    await check(page, errors);
    for (const t of ["Commentary", "Overs"]) {
      await page.getByRole("tab", { name: t }).click();
      await check(page, errors);
    }
    await skipToResult(page);
    await check(page, errors);
  });

  test(`super over on ${size}`, async ({ page }) => {
    const errors = await open(page, "/match/preview", { size, change: { force: "tie" } });
    await startTitle(page);
    const m = (await saved(page)).matches[0];
    await page.evaluate(([id]) => sessionStorage.setItem(`cricket-crown-play-${id}`, "999"), [m.id]);
    await page.reload();
    await expect(page.getByText(/Super Over/).first()).toBeVisible();
    await page.getByRole("link", { name: "See the result" }).click();
    await expect(page.getByText(/won the Super Over\)/).first()).toBeVisible();
    await expect(page.getByRole("heading", { level: 3, name: /Super Over/ }).first()).toBeVisible();
    await check(page, errors);
  });
}

test("pause holds the score, speed changes it, reload resumes", async ({ page }) => {
  await open(page, "/match/preview");
  await startTitle(page);
  await page.getByRole("button", { name: "4x" }).click();
  await expect(page.getByText(/^1\.\d ov$/).first()).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Pause" }).click();
  const overs = page.getByText(/^\d+\.\d ov$/).first();
  const at = await overs.textContent();
  await page.waitForTimeout(900);
  expect(await overs.textContent()).toBe(at);
  await page.reload();
  await expect(overs).toBeVisible();
  expect(parseFloat((await overs.textContent())!)).toBeGreaterThanOrEqual(1);
});

test("a whole match plays through both innings and the break without help", async ({ page }) => {
  test.setTimeout(120_000);
  await page.clock.install();
  await open(page, "/match/preview", { change: { force: "lose" } });
  await page.getByRole("button", { name: "Play for the crown" }).click();
  await page.getByRole("button", { name: "Heads" }).click();
  await page.clock.runFor(2000);
  const choose = page.getByRole("button", { name: "Bowl first" });
  await choose.or(page.getByRole("button", { name: "Start the match" })).click();
  await page.getByRole("button", { name: "4x" }).click();
  let sawBreak = false;
  for (let i = 0; i < 600; i++) {
    await page.clock.runFor(1000);
    if (await page.getByRole("button", { name: "Start the chase" }).isVisible()) sawBreak = true;
    if (await page.getByRole("link", { name: "See the result" }).isVisible()) break;
  }
  expect(sawBreak).toBe(true);
  await expect(page.getByRole("heading", { name: "Arjun keeps the crown" })).toBeVisible();
});

test("skip asks first, and says a title result counts straight away", async ({ page }) => {
  await open(page, "/match/preview", { change: { force: "win" } });
  await startTitle(page);
  await page.getByRole("button", { name: "Skip" }).click();
  await expect(page.getByText("You’ll see who won now, and the result counts straight away.")).toBeVisible();
  await page.getByRole("button", { name: "Keep watching" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.getByRole("link", { name: "See the result" })).toHaveCount(0);
});

test("leaving keeps the match open and Home leads back to it", async ({ page }) => {
  await open(page, "/match/preview");
  await startTitle(page);
  const { id } = (await saved(page)).matches[0];
  await page.getByRole("link", { name: "Leave" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator(`a[href="/match/${id}"]`)).toBeVisible();
  await page.goto("/setup");
  await expect(page.getByRole("heading", { level: 1, name: "You have a match to finish" })).toBeVisible();
  await page.getByRole("link", { name: "Return to your match" }).click();
  await expect(page.getByRole("tab", { name: "Scorecard" })).toBeVisible();
});

test("an unknown match says so", async ({ page }) => {
  await open(page, "/match/nope");
  await expect(page.getByRole("heading", { level: 1, name: "Nothing here" })).toBeVisible();
  await page.goto("/result/nope");
  await expect(page.getByRole("heading", { level: 1, name: "Nothing here" })).toBeVisible();
});

test("scores in the scorecard add up", async ({ page }) => {
  await open(page, "/match/preview", { change: { force: "win" } });
  await startTitle(page);
  await skipToResult(page);
  await page.getByRole("link", { name: "See the result" }).click();
  await page.getByRole("dialog", { name: "You’re No. 1" }).getByRole("button", { name: "See the result" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Dethroned!" })).toBeVisible();
  const cards = page.locator("section:has(> h3)").filter({ hasText: "Extras" });
  await expect(cards).toHaveCount(2);
  for (let i = 0; i < 2; i++) {
    const card = cards.nth(i);
    const total = Number((await card.locator("h3").textContent())!.match(/(\d+)(?:\/\d+| all out)? \(/)![1]);
    const bat = (await card.locator("table").first().locator("tbody tr td:nth-child(2)").allTextContents()).map(Number);
    const extras = Number((await card.getByText(/^Extras/).textContent())!.match(/^Extras (\d+)/)![1]);
    expect(bat.reduce((a, b) => a + b, 0) + extras).toBe(total);
  }
});
