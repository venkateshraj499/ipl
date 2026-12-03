import { describe, expect, test } from "vitest";
import { catalogue, championXIs } from "@/lib/mock/catalogue";
import { teamIssues } from "@/lib/rules/team";
import { formatAgo } from "@/lib/types";

const get = (n: string) => {
  const p = catalogue.find((x) => x.name === n);
  if (!p) throw new Error(n);
  return p;
};
const free = { locked: new Set<string>(), lostXIs: [] };

describe("catalogue", () => {
  test("every record is complete and in range", () => {
    expect(catalogue.length).toBeGreaterThan(350);
    expect(new Set(catalogue.map((p) => p.id)).size).toBe(catalogue.length);
    expect(new Set(catalogue.map((p) => p.name)).size).toBe(catalogue.length);
    for (const p of catalogue) {
      expect(p.priceCr, p.name).toBeGreaterThanOrEqual(2);
      expect(p.priceCr, p.name).toBeLessThanOrEqual(18);
      expect(p.priceCr * 2, p.name).toBe(Math.round(p.priceCr * 2));
      for (const r of [p.bat, p.bowl ?? 50, ...p.batPhase, ...(p.bowlPhase ?? [])]) { expect(r, p.name).toBeGreaterThanOrEqual(20); expect(r, p.name).toBeLessThanOrEqual(99); }
      expect(["L", "R"], p.name).toContain(p.hand);
      expect(p.country, p.name).toMatch(/^[A-Z][A-Za-z ]+$/);
      expect(p.overseas, p.name).toBe(p.country !== "India");
      expect(p.bowl === null, p.name).toBe(p.bowling === null);
      if (p.role === "WK") expect(p.keeper, p.name).toBe(true);
      if (p.role === "BOWL" || p.role === "AR") expect(p.bowl, p.name).not.toBeNull();
    }
  });

  // Public career totals, as a check that the ball-by-ball totals are right.
  test.each([["Chris Gayle", 4965], ["AB de Villiers", 5162], ["Suresh Raina", 5528], ["Shane Watson", 3874], ["Kieron Pollard", 3412]])("%s has %i IPL runs", (name, runs) => {
    expect(get(name).career.runs).toBe(runs);
  });
  test.each([["Lasith Malinga", 170], ["Dwayne Bravo", 183], ["Amit Mishra", 174], ["Harbhajan Singh", 150]])("%s has %i IPL wickets", (name, wickets) => {
    expect(get(name).career.wickets).toBe(wickets);
  });

  test("price follows the overall rating: same rating, same price, and 90 and up is the cap", () => {
    for (const p of catalogue) {
      for (const q of catalogue) if (p.rating > q.rating) expect(p.priceCr, `${p.name} ${q.name}`).toBeGreaterThanOrEqual(q.priceCr);
      expect(p.priceCr === 18, p.name).toBe(p.rating >= 90);
      expect(p.rating, p.name).toBe(p.role === "BOWL" ? p.bowl : p.role === "AR" ? p.rating : p.bat);
      if (p.role === "AR") expect(p.rating, p.name).toBeGreaterThanOrEqual(Math.max(p.bat, p.bowl!));
    }
  });

  test("the names every fan knows are at the top", () => {
    for (const n of ["Virat Kohli", "MS Dhoni", "Rohit Sharma", "AB de Villiers", "Chris Gayle", "David Warner", "Suresh Raina", "Jasprit Bumrah", "Lasith Malinga", "Sunil Narine", "Rashid Khan", "Andre Russell", "Dwayne Bravo", "Kieron Pollard", "Ravindra Jadeja"]) expect(get(n).priceCr, n).toBe(18);
  });

  test("longevity counts", () => {
    expect(get("Virat Kohli").priceCr).toBeGreaterThan(get("Vaibhav Sooryavanshi").priceCr);
    expect(get("Rohit Sharma").priceCr).toBeGreaterThan(get("Vaibhav Sooryavanshi").priceCr);
    const tanvir = catalogue.find((p) => p.name === "Sohail Tanvir");
    expect(get("Lasith Malinga").priceCr).toBeGreaterThan((tanvir?.priceCr ?? 0) + 4);
  });

  test("occasional bowlers don't count as bowling options", () => {
    for (const n of ["Virat Kohli", "Rohit Sharma"]) expect(get(n).bowl, n).toBeNull();
    for (const n of ["Suresh Raina", "Yuvraj Singh", "Glenn Maxwell"]) expect(get(n).bowl, n).not.toBeNull();
  });

  test("champion XIs are legal and challengers share no players with the team they beat", () => {
    for (const xi of Object.values(championXIs)) expect(teamIssues(xi, free)).toEqual([]);
    const arjun = new Set(championXIs.arjun.map((p) => p.id));
    expect([...championXIs.meera, ...championXIs.ravi].filter((p) => arjun.has(p.id))).toEqual([]);
  });
});

test.each([[0, "just now"], [59, "just now"], [60, "1 min ago"], [3599, "59 min ago"], [3600, "1 hr ago"], [86400, "1 day ago"], [172800, "2 days ago"]])("%i seconds is %s", (s, text) => {
  expect(formatAgo(0, s * 1000)).toBe(text);
});
