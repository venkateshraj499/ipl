import { expect, test, type Page } from "@playwright/test";
import { check, open, saved, sizes, startTitle } from "./helpers";

const call = (page: Page) => page.getByRole("heading", { name: /How will you bat\?|Who bowls\?/ });
const over = (page: Page) => page.getByRole("link", { name: "See the result" });

async function answer(page: Page) {
  if (await page.getByRole("heading", { name: "How will you bat?" }).isVisible()) await page.getByRole("button", { name: /^Balanced/ }).click();
  else await page.getByRole("button", { name: /^Bowl / }).click();
}
async function forward(page: Page) {
  await expect(page.getByRole("button", { name: /^(Next call|Skip)$/ }).or(over(page)).or(call(page))).toBeVisible();
  const next = page.getByRole("button", { name: "Next call" });
  const skip = page.getByRole("button", { name: "Skip", exact: true });
  if (await next.isVisible()) await next.click();
  else if (await skip.isVisible()) {
    await skip.click();
    await page.getByRole("button", { name: "Skip to result" }).click();
  }
  await expect(call(page).or(over(page))).toBeVisible();
}

for (const size of sizes) {
  test(`both calls fit and pass checks on ${size}`, async ({ page }) => {
    test.setTimeout(90_000);
    const errors = await open(page, "/match/preview", { size, change: { force: "win" } });
    await startTitle(page, "tactical");
    const seen = new Set<string>();
    for (let k = 0; k < 24 && !(await over(page).isVisible()); k++) {
      await expect(call(page).or(over(page))).toBeVisible();
      if (await over(page).isVisible()) break;
      const name = (await call(page).textContent())!;
      if (!seen.has(name)) {
        seen.add(name);
        await expect(call(page)).toBeInViewport();
        await expect(page.getByRole("button", { name: name.startsWith("How") ? /^Attack/ : /^Bowl / })).toBeInViewport();
        await check(page, errors);
      }
      await answer(page);
      await forward(page);
    }
    expect([...seen].sort()).toEqual(["How will you bat?", "Who bowls?"]);
    const n = (await saved(page)).matches[0].decisions.length;
    expect(n).toBeGreaterThanOrEqual(5);
    expect(n).toBeLessThanOrEqual(12);
  });
}

test("time running out plays what is selected", async ({ page }) => {
  test.setTimeout(60_000);
  await open(page, "/match/preview");
  await startTitle(page, "tactical", "Bat first");
  // Get to a bowling call, whoever bats first.
  for (let k = 0; k < 8 && !(await page.getByRole("heading", { name: "Who bowls?" }).isVisible()); k++) { await answer(page); await forward(page); }
  const options = page.locator("input[name='bowler']");
  await page.locator("label:has(input[name='bowler'])").nth(1).click();
  await expect(options.nth(1)).toBeChecked();
  const label = (await page.getByRole("button", { name: /^Bowl / }).textContent())!;
  const before = (await saved(page)).matches[0].decisions.length;
  await expect.poll(async () => (await saved(page)).matches[0].decisions.length, { timeout: 25_000 }).toBe(before + 1);
  const m = (await saved(page)).matches[0];
  expect(m.decisions.at(-1).bowler).toBeTruthy();
  await page.getByRole("tab", { name: "Commentary" }).click();
  await expect(page.getByText(`${label.replace("Bowl ", "")} to`).first()).toBeVisible({ timeout: 10_000 });
});

test("a reload comes back to the same call, and answered calls stay answered", async ({ page }) => {
  await open(page, "/match/preview");
  await startTitle(page, "tactical");
  await answer(page);
  await forward(page);
  const text = await page.getByRole("region", { name: "Your call" }).locator("p").first().textContent();
  const decisions = (await saved(page)).matches[0].decisions;
  await page.reload();
  await expect(call(page)).toBeVisible();
  expect(await page.getByRole("region", { name: "Your call" }).locator("p").first().textContent()).toBe(text);
  expect((await saved(page)).matches[0].decisions).toEqual(decisions);
});

test("choosing every bowler asks at each over, and can be turned off", async ({ page }) => {
  test.setTimeout(60_000);
  await open(page, "/match/preview");
  await startTitle(page, "tactical", "Bowl first");
  for (let k = 0; k < 8 && !(await page.getByRole("heading", { name: "Who bowls?" }).isVisible()); k++) { await answer(page); await forward(page); }
  await page.getByRole("checkbox", { name: "Pick every bowler" }).check();
  await page.getByRole("button", { name: /^Bowl / }).click();
  await forward(page);
  await expect(page.getByText(/^Over 2\./)).toBeVisible();
  await page.getByRole("button", { name: /^Bowl / }).click();
  await forward(page);
  await expect(page.getByText(/^Over 3\./)).toBeVisible();
  await page.getByRole("checkbox", { name: "Pick every bowler" }).uncheck();
  await expect(page.getByText(/^Over 3\./)).toBeHidden();
  await forward(page);
  await expect(page.getByText(/^Overs 7 to 12\./)).toBeVisible();
});

test("calls work from the keyboard, with no time limit", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("cricket-crown-settings", JSON.stringify({ state: { sound: false, reducedMotion: true, decisionSeconds: 0 }, version: 0 })));
  await open(page, "/match/preview");
  await startTitle(page, "tactical");
  await expect(call(page)).toBeFocused();
  await expect(page.getByRole("timer")).toHaveCount(0);
  await page.keyboard.press("Tab");
  if ((await call(page).textContent()) === "Who bowls?") {
    await page.keyboard.press("ArrowDown");
    while (!(await page.getByRole("button", { name: /^Bowl / }).evaluate((e) => e === document.activeElement))) await page.keyboard.press("Tab");
  }
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await saved(page)).matches[0].decisions.length).toBe(1);
});

test("the result lists each call beside the suggestion", async ({ page }) => {
  test.setTimeout(90_000);
  const errors = await open(page, "/match/preview", { change: { force: "lose" } });
  await startTitle(page, "tactical");
  for (let k = 0; k < 24 && !(await over(page).isVisible()); k++) {
    await expect(call(page).or(over(page))).toBeVisible();
    if (await call(page).isVisible()) await answer(page);
    await forward(page);
  }
  await over(page).click();
  const calls = page.getByRole("region", { name: "Your calls", exact: true });
  await expect(calls).toBeVisible({ timeout: 15_000 });
  await expect(calls.getByText(/You went with the suggestion \d+ of \d+ times/)).toBeVisible();
  await expect(calls.getByRole("listitem").first()).toBeVisible();
  await check(page, errors);
});
