import { expect, test, type Page } from "@playwright/test";
import { check, open, saved, sizes, startTitle } from "./helpers";

async function names(page: Page) {
  const rows = page.getByRole("list", { name: "Batting order" }).locator("li .font-medium");
  await expect(rows).toHaveCount(11);
  return rows.allTextContents();
}

for (const size of sizes) {
  test(`setup and preview on ${size}`, async ({ page }) => {
    const errors = await open(page, "/setup", { size });
    await expect(page.getByRole("heading", { level: 1, name: "Set up your XI" })).toBeVisible();
    await check(page, errors);
    await page.getByRole("tab", { name: "Bowling" }).click();
    await check(page, errors);
    await page.getByRole("button", { name: /^Over 1 ?,/ }).click();
    await expect(page.getByRole("dialog", { name: "Over 1" })).toBeVisible();
    await check(page, errors);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Continue to preview" }).filter({ visible: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Playing for the crown" })).toBeVisible();
    await check(page, errors);
  });
}

test("batting order moves by arrow, keeps focus, undoes and survives a reload", async ({ page }) => {
  await open(page, "/setup");
  const before = await names(page);
  const down = page.getByRole("button", { name: `Move ${before[0]} down` });
  await down.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await expect(down).toBeFocused();
  const after = await names(page);
  expect(after.slice(0, 3)).toEqual([before[1], before[2], before[0]]);
  await expect(page.getByText(`${before[0]} now bats 3`)).toBeAttached();
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(await names(page)).toEqual(after);
  await page.getByRole("button", { name: "Auto-arrange" }).click();
  expect(await names(page)).toEqual(before);
  await page.getByRole("button", { name: "Undo" }).click();
  expect(await names(page)).toEqual(after);
});

test("batting order moves by dragging", async ({ page }) => {
  await open(page, "/setup");
  const before = await names(page);
  const grips = page.getByTitle("Drag to move");
  const from = (await grips.nth(0).boundingBox())!;
  const to = (await grips.nth(2).boundingBox())!;
  await page.mouse.move(from.x + 10, from.y + 30);
  await page.mouse.down();
  await page.mouse.move(from.x + 10, from.y + 60, { steps: 4 });
  await page.mouse.move(to.x + 10, to.y + 34, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => names(page)).toEqual([before[1], before[2], before[0], ...before.slice(3)]);
});

test("bowling plan swaps overs and stays legal", async ({ page }) => {
  await open(page, "/setup");
  await page.getByRole("tab", { name: "Bowling" }).click();
  const first = page.getByRole("button", { name: /^Over 1 ?,/ });
  const was = await first.textContent();
  await first.click();
  await page.getByRole("dialog").getByRole("button", { name: /Swaps with over/ }).first().click();
  await expect(page.getByRole("dialog")).toBeHidden();
  expect(await first.textContent()).not.toBe(was);
  await expect(page.getByText(/bowls over 1\. .* takes over/)).toBeVisible();
  const overs: string[] = (await saved(page)).lineup.overs;
  expect(overs).toHaveLength(20);
  for (const id of new Set(overs)) expect(overs.filter((x) => x === id).length).toBeLessThanOrEqual(4);
  overs.forEach((id, i) => expect(overs[i + 1]).not.toBe(id));
});

test("the plan made in setup is the one that plays", async ({ page }) => {
  await open(page, "/setup", { change: { force: "lose" } });
  const order = await names(page);
  await page.getByRole("button", { name: `Move ${order[1]} up` }).click();
  await page.getByRole("button", { name: "Continue to preview" }).filter({ visible: true }).click();
  await startTitle(page);
  const s = await saved(page);
  expect(s.matches[0].challenger.order).toEqual(s.lineup.order);
  expect(s.matches[0].challenger.overs).toEqual(s.lineup.overs);
});

test("an unfinished XI can’t go on", async ({ page }) => {
  for (const url of ["/setup", "/match/preview"]) {
    await open(page, url, { change: { draft: [] } });
    await expect(page.getByRole("heading", { level: 1, name: "Your XI isn’t ready" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Go to team builder" })).toHaveAttribute("href", "/build");
  }
});

test("a guest signs in at the preview, then plays", async ({ page }) => {
  await open(page, "/match/preview", { scenario: "guest" });
  await page.getByRole("button", { name: "Play for the crown" }).click();
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await page.getByLabel("Display name").fill("Venkat");
  await page.getByRole("dialog").getByRole("button", { name: /^Save/ }).click();
  await expect(page.getByText("You’ll sign in first.")).toHaveCount(0);
  await expect(page.getByText("Uses 1 of your")).toHaveCount(0);
  expect(page.url()).toContain("/match/preview");
  await page.getByRole("button", { name: "Play for the crown" }).click();
  await expect(page.getByRole("heading", { name: "Call the toss" })).toBeVisible();
});

test("the preview blocks during a shield and with no attempts", async ({ page }) => {
  await open(page, "/match/preview", { scenario: "noAttempts", change: { nextAt: Date.now() + 600_000 } });
  await expect(page.getByText("No attempts left").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Play for the crown" })).toHaveCount(0);
});
