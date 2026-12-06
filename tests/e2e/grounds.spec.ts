import { expect, test } from "@playwright/test";
import champions from "../../src/data/champions.json" with { type: "json" };
import catalogue from "../../src/data/catalogue.json" with { type: "json" };
import { check, open, saved, sizes, toss } from "./helpers";

const MIN = 60_000;

const name = (id: string) => catalogue.find((p) => p.id === id)!.name;

for (const size of sizes) {
  test(`a new champion picks their ground, then their XI, on ${size}`, async ({ page }) => {
    const errors = await open(page, "/", { size, scenario: "justWon", change: { shieldUntil: null, setupUntil: Date.now() + MIN, groundAt: null, wonOn: "belter", ground: "green" } });
    await expect(page.getByText("Pick your ground within")).toBeVisible();
    await check(page, errors);
    await page.getByRole("link", { name: "Pick your ground" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Pick your ground" })).toBeVisible();
    // The ground they won on can't be picked, and nothing is picked for them.
    await expect(page.getByRole("radio", { name: /Batting Belter/ })).toBeDisabled();
    await expect(page.getByText("You won the crown here. Defend somewhere new.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Pick a ground" })).toBeDisabled();
    await expect(page.getByText(/Suits your XI|OK for your XI|Doesn’t suit your XI/).first()).toBeVisible({ timeout: 15_000 });
    await check(page, errors);
    await page.getByRole("radio", { name: /Dust Bowl/ }).check();
    await page.getByRole("button", { name: "Play at the Dust Bowl" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Choose your XI" })).toBeVisible();
    await expect(page.getByRole("timer", { name: "Time left to lock in your XI" })).toHaveText(/0[12]:\d\d/);
    expect(await saved(page)).toMatchObject({ ground: "dust", groundAt: expect.any(Number) });
    await check(page, errors);
    await page.getByRole("button", { name: "Lock in your XI" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "You hold the crown" })).toBeVisible();
    await expect(page.getByText("Defends at the Dust Bowl")).toBeVisible();
    await expect(page.getByRole("link", { name: /Pick your ground|Choose your XI/ })).toHaveCount(0);
  });
}

test("a new champion can change up to 3 players", async ({ page }) => {
  const [gambhir, sehwag, , nair, tiwary] = champions.ravi.map(name);
  const errors = await open(page, "/defend", { size: "desktop", scenario: "justWon", change: { shieldUntil: null, setupUntil: Date.now() + 2 * MIN, groundAt: Date.now(), wonOn: "belter", ground: "green" } });
  await page.getByRole("link", { name: "Change up to 3 players" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Build your defending XI" })).toBeVisible();
  await expect(page.getByText("You defend at the Green Top.")).toBeVisible();
  await expect(page.getByText("Lock in your XI within")).toBeVisible();
  await expect(page.getByText("This is the XI you won with.")).toBeVisible();
  const add = async (who: string) => {
    await page.getByLabel("Search players").fill(who);
    await page.getByRole("button", { name: `Add ${who}`, exact: true }).click();
  };
  for (const who of [gambhir!, nair!, tiwary!]) await page.getByRole("button", { name: `Remove ${who} from XI` }).click();
  for (const who of ["Paul Valthaty", "Shahrukh Khan", "Abdul Samad"]) await add(who);
  await expect(page.getByText("3 of 3 changes made.")).toBeVisible();
  // A fourth change isn't allowed, but a winning player can come back.
  await page.getByRole("button", { name: `Remove ${sehwag} from XI` }).click();
  await page.getByLabel("Search players").fill("Sarfaraz Khan");
  await expect(page.getByText("You’ve made all 3 changes")).toBeVisible();
  await expect(page.getByRole("button", { name: "Add Sarfaraz Khan", exact: true })).toHaveCount(0);
  await check(page, errors);
  await add(sehwag!);
  await page.getByRole("button", { name: "Continue", exact: true }).filter({ visible: true }).first().click();
  await page.getByRole("button", { name: "Continue to lock in" }).filter({ visible: true }).first().click();
  await expect(page.getByRole("radio", { name: /Your new XI/ })).toBeChecked();
  await expect(page.getByText("3 players changed")).toBeVisible();
  await check(page, errors);
  await page.getByRole("button", { name: "Lock in your XI" }).click();
  await expect(page.getByText("Defends at the Green Top")).toBeVisible();
  const s = await saved(page);
  expect(s.defence.order).toHaveLength(11);
  expect([...s.defence.order].sort()).toEqual([...s.draft].sort());
  expect(s.draft.filter((id: string) => !champions.ravi.includes(id))).toHaveLength(3);
});

test("challengers wait while the champion prepares, then play on their ground", async ({ page }) => {
  const errors = await open(page, "/", { change: { setupUntil: Date.now() + 4_000 } });
  await expect(page.getByText("Groundstaff preparing. Ground picked within")).toBeVisible();
  await expect(page.getByText("Picking a ground")).toBeVisible();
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
