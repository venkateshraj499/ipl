import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import champions from "../../src/data/champions.json" with { type: "json" };
import { check, skipToResult, toss } from "../e2e/helpers";

const sql = postgres(process.env.TEST_DATABASE_URL!, { max: 1, max_pipeline: 1, prepare: false, ssl: "require" });
test.beforeEach(async () => {
  // Not "truncate ... cascade", which would take the starting champions too.
  await sql`delete from matches`;
  await sql`delete from reigns where user_id is not null`;
  await sql`delete from users`;
  await sql`update reigns set ended_at = null, defences = 0, shield_until = null where id = 'arjun'`;
});
test.afterAll(() => sql.end());

const team = { draft: champions.ravi, lineup: null, practiceDraft: [], practiceLineup: null, matches: [] };
async function open(page: Page, url: string, local: object | null = team) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript((saved) => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("cricket-crown-intro", "seen");
    if (saved) localStorage.setItem("cricket-crown", JSON.stringify(saved));
  }, local);
  await page.goto(url);
  return errors;
}
async function signIn(page: Page, name = "Asha") {
  await page.getByRole("button", { name: "Sign in" }).first().click();
  await page.getByLabel("Display name").fill(name);
  await page.getByRole("button", { name: /^Save/ }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
}
/** Makes the only match's result what the test needs, confirmed `ms` from now. */
async function decideResult(winner: "champion" | "challenger", ms: number) {
  await sql`update matches set winner = ${winner}, log = jsonb_set(log, '{result,winner}', ${sql.json(winner)}), due_at = now() + ${ms} * interval '1 millisecond', played_at = now() - interval '121 seconds'`;
}
const url = async (page: Page, path: RegExp) => {
  await expect(page).toHaveURL(path, { timeout: 15_000 });
  return page.url();
};

test("a guest sees the real champion and can practise without an account", async ({ page }) => {
  const errors = await open(page, "/");
  await expect(page.getByText("Arjun’s Invincibles")).toBeVisible();
  await expect(page.getByText("States", { exact: true })).toHaveCount(0);
  await check(page, errors);
  await page.goto("/practice");
  await expect(page.getByRole("heading", { name: "Nets XI" })).toBeVisible();
  await page.getByRole("link", { name: /Practise against this XI.*Nets XI/ }).click();
  await page.getByRole("button", { name: "Pick for me" }).first().click();
  await expect(page.getByText("11/11").locator("visible=true").first()).toBeVisible();
  await page.goto("/match/preview?vs=nets");
  await page.getByRole("button", { name: "Play practice match" }).click();
  await toss(page);
  await skipToResult(page);
  await page.getByRole("link", { name: "See the result" }).click();
  await expect(page.getByRole("heading", { name: /Practice (won|lost)/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: /Practice (won|lost)/ })).toBeVisible();
  await page.goto("/profile");
  await expect(page.getByRole("link", { name: /(Beat|Lost to) Nets XI/ })).toBeVisible();
  expect((await sql`select 1 from matches`).length).toBe(0);
  expect((await sql`select 1 from users`).length).toBe(0);
  expect(errors).toEqual([]);
});

test("signing in keeps the team, and it follows the account", async ({ page }) => {
  const errors = await open(page, "/profile");
  await page.getByRole("button", { name: "Sign in" }).first().click();
  await expect(page.getByText("Google sign-in is coming")).toBeVisible();
  await check(page, errors);
  await page.getByLabel("Display name").fill("A");
  await page.getByRole("button", { name: /^Save/ }).click();
  await expect(page.getByRole("alert")).toContainText("at least 2");
  await page.getByLabel("Display name").fill("Asha");
  await page.getByRole("button", { name: /^Save/ }).click();
  await expect(page.getByRole("heading", { name: "Asha", level: 1 })).toBeVisible();
  await page.evaluate(() => localStorage.removeItem("cricket-crown"));
  await page.goto("/match/preview");
  await expect(page.getByRole("button", { name: "Play for the crown" })).toBeVisible();
  await page.goto("/profile");
  await page.getByRole("button", { name: "Change name" }).click();
  await page.getByLabel("Display name").fill("Asha R");
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(page.getByRole("heading", { name: "Asha R", level: 1 })).toBeVisible();
  expect(errors).toEqual([]);
});

test("building a team saves to the account", async ({ page }) => {
  await open(page, "/profile", null);
  await signIn(page);
  await page.goto("/build");
  await page.getByRole("button", { name: "Pick for me" }).first().click();
  await expect.poll(async () => (await sql<{ n: number }[]>`select coalesce(max(cardinality(xi)), 0)::int as n from drafts`)[0]!.n).toBe(11);
  await page.reload();
  await expect(page.getByText("11/11").locator("visible=true").first()).toBeVisible();
});

test("a title loss counts as a defence and explains why", async ({ page }) => {
  const errors = await open(page, "/profile");
  await signIn(page);
  await page.goto("/match/preview");
  await page.getByRole("button", { name: "Play for the crown" }).click();
  await url(page, /\/match\/[0-9a-f-]{36}/);
  await toss(page);
  await decideResult("champion", 60_000);
  await page.reload();
  await skipToResult(page);
  await page.getByRole("link", { name: "See the result" }).click();
  await expect(page.getByRole("heading", { name: "Crown defended" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "What to change" })).toBeVisible({ timeout: 30_000 });
  await page.goto("/");
  await expect(page.getByText("Asha").first()).toBeVisible();
  expect((await sql`select defences from reigns where id = 'arjun'`)[0]!.defences).toBe(1);
  expect(errors).toEqual([]);
});

test("a title win takes the crown for everyone", async ({ page, browser }) => {
  const errors = await open(page, "/profile");
  await signIn(page);
  await page.goto("/match/preview");
  await page.getByRole("button", { name: "Play for the crown" }).click();
  await url(page, /\/match\/[0-9a-f-]{36}/);
  await toss(page);
  await decideResult("challenger", 4_000);
  await page.reload();
  await skipToResult(page);
  await page.getByRole("link", { name: "See the result" }).click();
  await expect(page.getByText("You’re No. 1").first()).toBeVisible({ timeout: 20_000 });
  const other = await browser.newPage();
  await other.goto("/");
  await expect(other.getByText("Asha’s XI")).toBeVisible();
  await expect(other.getByRole("button", { name: /Challenge for the crown/i })).toHaveCount(0);
  await other.goto("/hall-of-fame");
  await expect(other.getByText("Arjun").first()).toBeVisible();
  await other.close();
  expect(errors).toEqual([]);
});

test("a new champion picks a ground, then locks in their XI, and challenges open", async ({ page, browser }) => {
  await open(page, "/profile");
  await signIn(page);
  await page.goto("/match/preview");
  await page.getByRole("button", { name: "Play for the crown" }).click();
  await url(page, /\/match\/[0-9a-f-]{36}/);
  await toss(page);
  await decideResult("challenger", 60_000);
  await page.reload();
  await skipToResult(page);
  await page.getByRole("link", { name: "See the result" }).click();
  await page.getByRole("dialog", { name: "You’re No. 1" }).getByRole("link", { name: "Pick your ground" }).click();
  await expect(page.getByRole("radio", { name: /Batting Belter/ })).toBeDisabled();
  await page.getByRole("radio", { name: /Dust Bowl/ }).check();
  await page.getByRole("button", { name: "Play at the Dust Bowl" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Choose your XI" })).toBeVisible();
  const other = await browser.newPage();
  await other.goto("/");
  await expect(other.getByText("Groundstaff preparing. Challenges open within")).toBeVisible();
  await page.getByRole("button", { name: "Lock in your XI" }).click();
  await expect(page.getByText("Defends at the Dust Bowl")).toBeVisible();
  // The test database doesn't push changes to open pages, so look again.
  await other.reload();
  await expect(other.getByRole("button", { name: /Challenge for the crown/i })).toBeVisible();
  await other.close();
  expect((await sql`select ground, setup_until <= now() as open from reigns where ended_at is null`)[0]).toEqual({ ground: "dust", open: true });
});

test("a device whose clock is 10 minutes fast still gets its crown and its setup countdown", async ({ page }) => {
  await page.clock.install({ time: Date.now() + 600_000 });
  await page.clock.resume();
  await open(page, "/profile");
  await signIn(page);
  await page.goto("/match/preview");
  await page.getByRole("button", { name: "Play for the crown" }).click();
  await url(page, /\/match\/[0-9a-f-]{36}/);
  await toss(page);
  await decideResult("challenger", 60_000);
  await page.reload();
  await skipToResult(page);
  await page.getByRole("link", { name: "See the result" }).click();
  const moment = page.getByRole("dialog", { name: "You’re No. 1" });
  await expect(moment).toBeVisible({ timeout: 20_000 });
  await expect(moment.getByRole("timer", { name: "Time left to pick your ground" })).toHaveText(/00:[3-5]\d|01:00/);
});

test("a tactical match resumes at the same call after a reload", async ({ page }) => {
  await open(page, "/profile");
  await signIn(page);
  await page.goto("/match/preview");
  await page.getByRole("radio", { name: /Tactical/ }).check();
  await page.getByRole("button", { name: "Play for the crown" }).click();
  await url(page, /\/match\/[0-9a-f-]{36}/);
  await toss(page);
  const body = await page.evaluate(async (id) => (await fetch("/api/game", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ method: "getMatch", args: [id] }) })).text(), page.url().split("/").pop());
  expect(JSON.parse(body).data.log.pending).not.toBeNull();
  expect(body).not.toContain("secret");
  await page.reload();
  await expect(page.getByRole("tab", { name: "Scorecard" })).toBeVisible();
  const again = await page.evaluate(async (id) => (await fetch("/api/game", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ method: "getMatch", args: [id] }) })).text(), page.url().split("/").pop());
  expect(JSON.parse(again).data.log).toEqual(JSON.parse(body).data.log);
});

test("leaving a match and coming back offers to resume it", async ({ page }) => {
  await open(page, "/profile");
  await signIn(page);
  await page.goto("/match/preview");
  await page.getByRole("button", { name: "Play for the crown" }).click();
  const at = await url(page, /\/match\/[0-9a-f-]{36}/);
  await page.goto("/match/preview");
  await page.getByRole("link", { name: /match/i }).last().click();
  await expect(page).toHaveURL(at);
});

test("signing out warns first", async ({ page }) => {
  const errors = await open(page, "/profile");
  await signIn(page);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("dialog")).toContainText("can’t get back into it");
  await check(page, errors);
  await page.getByRole("button", { name: "Stay signed in" }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { name: "Guest" })).toBeVisible();
});

test("another person’s match can’t be opened", async ({ page, browser }) => {
  await open(page, "/profile");
  await signIn(page);
  await page.goto("/match/preview");
  await page.getByRole("button", { name: "Play for the crown" }).click();
  const at = await url(page, /\/match\/[0-9a-f-]{36}/);
  const other = await browser.newPage();
  await other.goto(at);
  await expect(other.getByText(/didn’t load|isn’t|Sign in/).first()).toBeVisible();
  await expect(other.getByText("Call the toss")).toHaveCount(0);
  await other.close();
});

test("a server failure shows a retry, and the server gives nothing away", async ({ page, request }) => {
  await page.route("**/api/game", (r) => r.fulfill({ status: 500, contentType: "application/json", body: '{"code":"failed","message":"x"}' }));
  await open(page, "/");
  await expect(page.getByRole("button", { name: /try again|retry/i }).first()).toBeVisible();
  await page.unroute("**/api/game");
  await page.getByRole("button", { name: /try again|retry/i }).first().click();
  await expect(page.getByText("Arjun’s Invincibles")).toBeVisible();
  const post = (data: string, type = "application/json") => request.post("/api/game", { headers: { "content-type": type }, data });
  expect((await post("{")).status()).toBe(400);
  expect((await post("null")).status()).toBe(400);
  expect((await post('{"method":"getHome","args":[]}', "text/plain")).status()).toBe(400);
  expect((await post(JSON.stringify({ method: "getHome", args: ["x".repeat(9000)] }))).status()).toBe(400);
  expect((await post('{"method":"startMatch","args":["full",[],null]}')).status()).toBe(401);
  expect((await request.get("/api/game")).status()).toBe(405);
});
