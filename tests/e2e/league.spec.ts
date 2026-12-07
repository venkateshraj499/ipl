import { expect, test } from "@playwright/test";
import { check, open, sizes } from "./helpers";

// The preview's sample results: Arjun took the crown 50 hours ago and has defended it since. All are over a day old.

for (const size of sizes) {
  test(`the points table on ${size}`, async ({ page }) => {
    const errors = await open(page, "/hall-of-fame", { size, scenario: "guest" });
    await expect(page.getByRole("tab", { name: "Table", selected: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "7 days", pressed: true })).toBeVisible();
    const rows = page.getByRole("table").getByRole("row");
    await expect(rows).toHaveCount(6);
    await expect(rows.nth(1)).toContainText("Arjun");
    await expect(rows.nth(1)).toContainText("8");
    // Kabir's crown 190 hours ago has dropped out of the last 7 days, so he's slipped below Meera.
    await expect(rows.nth(3)).toContainText("Meera");
    await expect(rows.nth(3).getByText("Up 1 place since yesterday")).toBeAttached();
    await expect(rows.nth(4).getByText("Down 1 place since yesterday")).toBeAttached();
    await expect(rows.nth(5)).toContainText("−3");
    const leaders = page.getByRole("region", { name: /Leaders/ });
    await expect(leaders.getByText("Most defences")).toBeVisible();
    await expect(leaders.getByText("Arjun").nth(1)).toBeVisible();
    await check(page, errors);

    // Over all time Kabir's crown counts again: level with Sana on 3, but she got there first.
    await page.getByRole("button", { name: "All time" }).click();
    await expect(rows.nth(3)).toContainText("Kabir");
    await page.getByRole("button", { name: "Today" }).click();
    await expect(page.getByText("No title matches yet today. Be the first on today’s table.")).toBeVisible();
    await expect(page.getByRole("table")).toHaveCount(0);
    await check(page, errors);

    await page.getByRole("tab", { name: "Reigns" }).click();
    await expect(page.getByRole("heading", { name: "Every reign" })).toBeVisible();
  });
}

test("home shows the top 3 and how far you are behind", async ({ page }) => {
  const errors = await open(page, "/", { size: "phone" });
  const top = page.getByRole("region", { name: "This week’s table" });
  await expect(top.getByRole("listitem")).toHaveCount(4);
  await expect(top.getByRole("listitem").first()).toContainText("Arjun");
  await expect(top.getByRole("listitem").last()).toContainText("Ravi");
  await expect(top.getByText("You’re 4th, 3 points behind Meera.")).toBeVisible();
  await check(page, errors);
  await top.getByRole("link", { name: "See the full table" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Hall of Fame" })).toBeVisible();
});

test("a guest sees the table on home without a row of their own", async ({ page }) => {
  await open(page, "/", { scenario: "guest" });
  const top = page.getByRole("region", { name: "This week’s table" });
  await expect(top.getByRole("listitem")).toHaveCount(3);
  await expect(top.getByText("Take the crown for 3 points. Each defence adds 1.")).toBeVisible();
});

test("the champion sees their rivals on their profile", async ({ page }) => {
  const errors = await open(page, "/profile", { scenario: "champion" });
  const rivals = page.getByRole("region", { name: "Rivals" });
  await expect(rivals.getByRole("listitem")).toHaveCount(3);
  await expect(rivals.getByRole("listitem").filter({ hasText: "Arjun" })).toContainText("You took the crown from them once.");
  await expect(rivals.getByRole("listitem").filter({ hasText: "Sana" })).toContainText("You lead after 1 match.");
  await expect(rivals.getByRole("img", { name: "Last 1, newest first: won" }).first()).toBeVisible();
  await check(page, errors);
});

test("a guest's profile has no rivals", async ({ page }) => {
  await open(page, "/profile", { scenario: "guest" });
  await expect(page.getByRole("heading", { level: 1, name: "Guest" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Rivals" })).toHaveCount(0);
});
