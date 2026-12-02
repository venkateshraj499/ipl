import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

for (const width of [390, 768, 1200]) {
  test(`styleguide at ${width}px`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/styleguide");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(" | ")}`)).toEqual([]);
    const clipped = await page.locator("button").evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.textContent));
    expect(clipped).toEqual([]);
    await page.screenshot({ path: `test-results/styleguide-${width}.png`, fullPage: true });

    await page.getByRole("button", { name: "Bowl a ball" }).click();
    await expect(page.getByText("148 for 4 in 15.4 overs")).toBeAttached();

    await page.getByRole("button", { name: "Add Virat Kohli" }).click();
    await expect(page.getByRole("button", { name: "Remove Virat Kohli" })).toBeVisible();
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByRole("button", { name: "Add Virat Kohli" })).toBeVisible();

    await page.getByRole("button", { name: "Open player sheet" }).click();
    await expect(page.getByRole("dialog", { name: "Virat Kohli" })).toBeVisible();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `test-results/sheet-${width}.png` });
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}
