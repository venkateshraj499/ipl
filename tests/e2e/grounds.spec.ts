import { expect, test } from "@playwright/test";
import champions from "../../src/data/champions.json" with { type: "json" };
import { check, open, saved, sizes, toss } from "./helpers";

const MIN = 60_000;

for (const size of sizes) {
  test(`a new champion prepares their ground on ${size}`, async ({ page }) => {
    const errors = await open(page, "/", { size, scenario: "justWon", change: { shieldUntil: null, setupUntil: Date.now() + 10 * MIN, wonOn: "belter", ground: "green" } });
    await expect(page.getByText("Lock in your ground within")).toBeVisible();
    await check(page, errors);
    await page.getByRole("link", { name: "Prepare your ground" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Prepare your ground" })).toBeVisible();
    // The ground they won on can't be picked.
    await expect(page.getByRole("radio", { name: /Batting Belter/ })).toBeDisabled();
    await expect(page.getByText("You won the crown here. Defend somewhere new.")).toBeVisible();
    await expect(page.getByText(/Suits your XI|OK for your XI|Doesn’t suit your XI/).first()).toBeVisible({ timeout: 15_000 });
    await check(page, errors);
    await page.getByRole("radio", { name: /Dust Bowl/ }).check();
    await page.getByRole("button", { name: "Lock in the Dust Bowl" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "You hold the crown" })).toBeVisible();
    await expect(page.getByText("Defends at the Dust Bowl")).toBeVisible();
    expect(await saved(page)).toMatchObject({ ground: "dust" });
    await expect(page.getByRole("link", { name: "Prepare your ground" })).toHaveCount(0);
  });
}

test("a new champion can defend with a new XI", async ({ page }) => {
  const errors = await open(page, "/defend", { scenario: "justWon", change: { shieldUntil: null, setupUntil: Date.now() + 10 * MIN, wonOn: "belter", ground: "green" } });
  await page.getByRole("link", { name: "Build a new XI" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Build your defending XI" })).toBeVisible();
  await expect(page.getByText("You defend at the Green Top.")).toBeVisible();
  await page.getByRole("button", { name: "Clear XI" }).filter({ visible: true }).first().click();
  await page.getByRole("button", { name: "Pick for me" }).filter({ visible: true }).first().click();
  await page.getByRole("button", { name: "Continue" }).filter({ visible: true }).first().click();
  await page.getByRole("button", { name: "Continue to your ground" }).filter({ visible: true }).first().click();
  await expect(page.getByRole("radio", { name: /Your new XI/ })).toBeChecked();
  await check(page, errors);
  await page.getByRole("button", { name: "Lock in the Green Top" }).click();
  await expect(page.getByText("Defends at the Green Top")).toBeVisible();
  const s = await saved(page);
  expect(s.defence.order).toHaveLength(11);
  expect([...s.defence.order].sort()).toEqual([...s.draft].sort());
});

test("challengers wait while the champion prepares, then play on their ground", async ({ page }) => {
  const errors = await open(page, "/", { change: { setupUntil: Date.now() + 4_000 } });
  await expect(page.getByText("Groundstaff preparing. Challenges open in")).toBeVisible();
  await expect(page.getByRole("link", { name: "Challenge for the crown" })).toHaveCount(0);
  await check(page, errors);
  await expect(page.getByRole("link", { name: "Challenge for the crown" })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText("Defends at the Batting Belter")).toBeVisible();
  await page.goto("/build");
  await expect(page.getByText("Arjun’s ground: the Batting Belter.")).toBeVisible();
  await page.getByRole("button", { name: "Suits the Batting Belter" }).click();
  await expect(page.getByText("Suits the Batting Belter").nth(1)).toBeVisible();
  await page.goto("/match/preview");
  await expect(page.getByText("At the Batting Belter · Par 190")).toBeVisible();
  await page.getByRole("button", { name: "Play for the crown" }).click();
  await expect(page.getByText("At the Batting Belter · Par 190")).toBeVisible();
  await page.getByRole("button", { name: "Heads" }).click();
  await expect(page.getByText("Big totals get chased here. Captains usually bowl first.").or(page.getByRole("button", { name: "Start the match" }))).toBeVisible();
});

test("practice can be played on any ground", async ({ page }) => {
  const errors = await open(page, "/match/preview?vs=arjun", { size: "tablet", change: { practiceDraft: champions.ravi } });
  await expect(page.getByRole("radio", { name: /Batting Belter/ })).toBeChecked();
  await page.getByRole("radio", { name: /Dew Ground/ }).check();
  await check(page, errors);
  await page.getByRole("button", { name: "Play practice match" }).click();
  await toss(page);
  await expect(page.getByText("At the Dew Ground · Par 176 · Dew expected")).toBeVisible();
});
