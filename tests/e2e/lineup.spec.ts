import { expect, test } from "@playwright/test";
import catalogue from "../../src/data/catalogue.json" with { type: "json" };
import champions from "../../src/data/champions.json" with { type: "json" };
import { check, open, saved } from "./helpers";

// Ravi's XI with a second keeper in place of a batter, still legal against Arjun.
const byId = new Map(catalogue.map((p) => [p.id, p]));
const ravi = champions.ravi;
const cost = (ids: string[]) => ids.reduce((s, id) => s + byId.get(id)!.priceCr, 0);
function twoKeepers(): string[] {
  for (const out of ravi.filter((id) => byId.get(id)!.role === "BAT")) {
    const rest = ravi.filter((id) => id !== out);
    const overseas = rest.filter((id) => byId.get(id)!.overseas).length;
    const add = catalogue.find((p) => p.keeper && !ravi.includes(p.id) && !champions.arjun.includes(p.id) && (!p.overseas || overseas < 4) && cost(rest) + p.priceCr <= 100);
    if (add) return [...rest, add.id];
  }
  throw new Error("no second keeper fits");
}

test("an XI with two keepers chooses who keeps, and the preview shows it", async ({ page }) => {
  const draft = twoKeepers();
  const keepers = draft.map((id) => byId.get(id)!).filter((p) => p.keeper);
  expect(keepers).toHaveLength(2);
  const errors = await open(page, "/setup", { change: { draft } });
  const pick = page.getByRole("group", { name: "Wicketkeeper" });
  await expect(pick).toBeVisible();
  const first = keepers.sort((a, b) => (b.career.stumpings ?? 0) - (a.career.stumpings ?? 0) || b.career.matches - a.career.matches);
  await expect(pick.getByRole("radio", { name: new RegExp(first[0]!.name) })).toBeChecked();
  await pick.getByRole("radio", { name: new RegExp(first[1]!.name) }).check();
  await expect.poll(async () => (await saved(page)).lineup?.keeper).toBe(first[1]!.id);
  await expect(page.getByRole("list", { name: "Batting order" }).getByRole("listitem").filter({ hasText: first[1]!.name })).toContainText("wicketkeeper");
  await check(page, errors);
  await page.getByRole("button", { name: "Continue to preview" }).filter({ visible: true }).first().click();
  await expect(page.getByText("† Wicketkeeper")).toBeVisible();
  await expect(page.getByRole("table", { name: "On paper" })).toBeVisible();
  for (const area of ["Top order", "Powerplay bowling", "Death bowling"]) await expect(page.getByRole("rowheader", { name: area })).toBeVisible();
  await check(page, errors);
});

test("an XI with one keeper just says who keeps", async ({ page }) => {
  await open(page, "/setup");
  await expect(page.getByText(/† Wicketkeeper:/)).toBeVisible();
  await expect(page.getByRole("group", { name: "Wicketkeeper" })).toHaveCount(0);
});

test("a player can name their team from the profile", async ({ page }) => {
  const errors = await open(page, "/profile");
  await page.getByRole("button", { name: "Name your team" }).click();
  await page.getByLabel("Team name").fill("Mumbai  Mavericks ");
  await page.getByRole("button", { name: "Save team name" }).click();
  await expect(page.getByText("Plays as")).toContainText("Mumbai Mavericks");
  await check(page, errors);
  await page.getByRole("button", { name: "Change team name" }).click();
  await page.getByLabel("Team name").fill("");
  await page.getByRole("button", { name: "Save team name" }).click();
  await expect(page.getByText("Plays as")).toContainText("’s XI");
});
