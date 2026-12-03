import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import catalogue from "../../src/data/catalogue.json" with { type: "json" };
import champions from "../../src/data/champions.json" with { type: "json" };
import { seed, type Scenario } from "./seed";

const DESKTOP = { width: 1280, height: 900 };
const PHONE = { width: 390, height: 844 };

async function open(page: Page, scenario: Scenario = "signedIn", change: Record<string, unknown> = {}) {
  await seed(page, scenario, change);
  await page.goto("/build");
  if (scenario !== "error" && scenario !== "champion") await expect(page.getByRole("heading", { level: 1, name: "Build your XI" })).toBeVisible();
}
const search = (page: Page, q: string) => page.getByLabel("Search players").fill(q);
async function add(page: Page, name: string) {
  await search(page, name);
  await page.getByRole("button", { name: `Add ${name}`, exact: true }).click();
}
const left = (page: Page) => page.locator("dd:visible").first();
const audit = async (page: Page) => (await new AxeBuilder({ page }).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).slice(0, 3).join(" | ")}`);

for (const [name, size] of [["phone", PHONE], ["tablet", { width: 768, height: 1024 }], ["desktop", DESKTOP]] as const) {
  test(`layout and accessibility on ${name}`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    await page.setViewportSize(size);
    await open(page);
    expect(await audit(page)).toEqual([]);
    await page.screenshot({ path: `test-results/build-empty-${name}.png` });
    if (name === "desktop") await page.getByRole("button", { name: "Pick for me" }).click();
    else { await page.getByRole("button", { name: /View XI/ }).click(); await page.getByRole("button", { name: "Pick for me" }).click(); }
    await expect(page.getByText("11 players added").first()).toBeVisible();
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    const clipped = await page.locator("button:visible").evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1 && !e.className.includes("truncate") && !e.closest(".sr-only")).map((e) => e.textContent));
    expect(clipped).toEqual([]);
    const spilling = await page.locator("article:visible").evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.textContent));
    expect(spilling).toEqual([]);
    expect(await audit(page)).toEqual([]);
    await page.screenshot({ path: `test-results/build-full-${name}.png` });
    if (name !== "desktop") {
      await page.getByRole("button", { name: /View XI/ }).click();
      await page.waitForTimeout(400);
      expect(await audit(page)).toEqual([]);
      await page.screenshot({ path: `test-results/build-xi-${name}.png` });
    }
    expect(errors).toEqual([]);
  });
}

test("build an XI by hand, save it, continue to setup", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await open(page);
  const names = ["Shikhar Dhawan", "Manish Pandey", "Rahul Tripathi", "Jitesh Sharma", "Cameron Green", "Rahul Tewatia", "Amit Mishra", "Praveen Kumar", "Ashok Dinda", "Dhawal Kulkarni"];
  for (const n of names) await add(page, n);
  await expect(page.locator("dd:visible", { hasText: "10/11" })).toBeVisible();
  const spent = names.reduce((s, n) => s + catalogue.find((p) => p.name === n)!.priceCr, 0);
  await expect(page.locator("aside[aria-label='Your team'] dd").first()).toContainText(`₹${(100 - spent).toFixed(1)}`);

  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Pick 1 more player." })).toBeFocused();

  await search(page, "");
  await page.getByLabel("Only players I can add").check();
  await page.getByRole("button", { name: /^Add / }).first().click();
  await page.reload();
  await expect(page.locator("dd:visible", { hasText: "11/11" })).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/setup$/);
});

test("champion's players are visible but locked", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await open(page);
  for (const id of champions.arjun) {
    const p = catalogue.find((x) => x.id === id)!;
    await search(page, p.name);
    await expect(page.getByRole("heading", { name: p.name }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: `Add ${p.name}`, exact: true })).toHaveCount(0);
  }
  await expect(page.getByText("In the champion’s XI").first()).toBeVisible();
});

test("the overseas limit blocks a fifth with a reason", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await open(page);
  const abroad = catalogue.filter((p) => p.overseas && p.priceCr < 12 && !champions.arjun.includes(p.id)).slice(0, 5).map((p) => p.name);
  for (const n of abroad.slice(0, 4)) await add(page, n);
  await search(page, abroad[4]!);
  await expect(page.getByText("You already have 4 overseas players")).toBeVisible();
  await expect(page.getByRole("button", { name: `Add ${abroad[4]}` })).toHaveCount(0);
  await page.getByRole("button", { name: `Remove ${abroad[0]} from XI` }).click();
  await expect(page.getByRole("button", { name: `Add ${abroad[4]}` })).toBeVisible();
});

test("the budget blocks with a reason", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await open(page);
  // The three dearest Indian players, two more that keep it under, then the dearest that still leaves ₹2cr each for the last five.
  const free = catalogue.filter((p) => !champions.arjun.includes(p.id)).sort((x, y) => y.priceCr - x.priceCr);
  const spare = free.filter((p) => !p.overseas);
  const xi = [...spare.slice(0, 3), ...spare.filter((p) => p.priceCr <= 10).slice(0, 2)];
  const money = () => 100 - xi.reduce((s, p) => s + p.priceCr, 0);
  xi.push(spare.find((p) => !xi.includes(p) && money() - p.priceCr >= 10)!);
  for (const p of xi) await add(page, p.name);
  const dear = free.find((p) => !xi.includes(p) && p.priceCr > money())!;
  await search(page, dear.name);
  await expect(page.getByText(`₹${(dear.priceCr - money()).toFixed(1)}cr over your budget`)).toBeVisible();
  const tight = spare.find((p) => !xi.includes(p) && p.priceCr <= money() && money() - p.priceCr < 8)!;
  await search(page, tight.name);
  await expect(page.getByText("Leaves too little for your other 4 players")).toBeVisible();
  await expect(page.getByRole("button", { name: `Add ${tight.name}` })).toHaveCount(0);
});

test("clear can be undone", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await open(page);
  await add(page, "Rohit Sharma");
  await page.getByRole("button", { name: "Clear XI" }).click();
  await expect(page.locator("dd:visible", { hasText: "0/11" })).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.locator("dd:visible", { hasText: "1/11" })).toBeVisible();
});

test("filters, sort, no results and show more", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await open(page);
  await expect(page.getByRole("article")).toHaveCount(30);
  await page.getByRole("button", { name: /Show more/ }).click();
  await expect(page.getByRole("article")).toHaveCount(60);
  await page.getByRole("button", { name: "Keepers", exact: true }).click();
  const n = catalogue.filter((p) => p.role === "WK").length;
  await expect(page.getByRole("heading", { name: `${n} players` })).toBeVisible();
  await page.getByLabel("Players from").selectOption("overseas");
  await expect(page.getByRole("heading", { name: `${catalogue.filter((p) => p.role === "WK" && p.overseas).length} players` })).toBeVisible();
  await page.getByLabel("Sort").selectOption("cheap");
  await search(page, "zzzz");
  await expect(page.getByText("No players match.")).toBeVisible();
  await page.getByRole("button", { name: "Clear search and filters" }).click();
  await expect(page.getByRole("heading", { name: `${catalogue.length} players` })).toBeVisible();
});

test("player details open, add, and return focus", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await open(page);
  const bowler = catalogue.find((p) => p.role === "BOWL" && !champions.arjun.includes(p.id))!.name;
  await search(page, bowler);
  await page.getByRole("button", { name: new RegExp(`^${bowler} ?, details$`) }).click();
  const d = page.getByRole("dialog", { name: bowler });
  await expect(d.getByRole("meter", { name: "Death overs" })).toBeVisible();
  await page.waitForTimeout(400);
  expect(await audit(page)).toEqual([]);
  await page.screenshot({ path: "test-results/build-details-phone.png" });
  await d.getByRole("button", { name: "Add to XI" }).click();
  await expect(d.getByRole("button", { name: "Remove from XI" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "View XI (1)" })).toBeVisible();
});

test("a losing XI must change by three", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await open(page, "lost", { draft: champions.ravi });
  await expect(page.getByText("Change 3 more players from your losing XI to challenge again.")).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Change 3 more players from your losing XI." })).toBeVisible();
  await page.screenshot({ path: "test-results/build-lost-desktop.png" });
  const drop = champions.ravi.slice(0, 3).map((id) => catalogue.find((p) => p.id === id)!.name);
  for (const n of drop) await page.getByRole("button", { name: `Remove ${n} from XI` }).click();
  await page.getByRole("button", { name: "Fill the rest" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/setup$/);
});

test("a new champion locks players already in the draft", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await open(page, "shield", { draft: champions.meera.slice(0, 3) });
  await expect(page.getByRole("alert").filter({ hasText: "New champion: Meera." })).toContainText("3 of your players are now locked");
  await page.screenshot({ path: "test-results/build-locked-desktop.png" });
  await page.getByRole("button", { name: "Remove these players" }).click();
  await expect(page.locator("dd:visible", { hasText: "0/11" })).toBeVisible();
  await expect(page.getByText("New champion: Meera.")).toHaveCount(0);
});

test("a guest signs in only when continuing", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await open(page, "guest");
  await page.getByRole("button", { name: /View XI/ }).click();
  await page.getByRole("button", { name: "Pick for me" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await page.getByLabel("Display name").fill("Venkat");
  await page.getByRole("button", { name: /^Save/ }).click();
  await expect(page).toHaveURL(/\/setup$/);
  await page.goto("/build");
  await expect(page.locator("dd:visible", { hasText: "11/11" })).toBeVisible();
});

test("the champion can't challenge themselves, and load failure can be retried", async ({ page }) => {
  await open(page, "champion");
  await expect(page.getByRole("heading", { name: "You hold the crown" })).toBeVisible();
  await page.evaluate(() => { const k = "cricket-crown-mock"; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k)!), scenario: "error" })); });
  await page.reload();
  await expect(page.getByRole("heading", { name: "The players didn’t load" })).toBeVisible();
  await page.evaluate(() => { const k = "cricket-crown-mock"; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k)!), scenario: "signedIn" })); });
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { name: "Build your XI" })).toBeVisible();
});

test("keyboard alone can add a player", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await open(page);
  await page.getByLabel("Search players").focus();
  await page.keyboard.type("Rohit Sharma");
  await page.getByRole("button", { name: "Add Rohit Sharma" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Remove Rohit Sharma", exact: true })).toBeFocused();
  await expect(left(page)).toBeVisible();
});
