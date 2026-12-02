// Batting hand, bowling style, role and country, cross-checked between sources.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { at, exists, readJson, ROOT, writeJson } from "./lib.ts";
import type { Raw } from "./2-aggregate.ts";

export type Style = { arm: "R" | "L"; kind: "pace" | "spin"; label: string };
export type Attr = {
  id: string; cricsheetName: string; name: string; hand: "R" | "L" | null; style: Style | null;
  wikiRole: string; country: string; overseas: boolean; countrySource: string; keeper: boolean; flags: string[];
};

const raw = readJson<Raw>(at("raw.json"));
const UA = { "User-Agent": "cricket-crown-data/0.1 (offline catalogue build)" };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const [head, ...rows] = readFileSync(at("people.csv"), "utf8").trim().split("\n").map((l) => l.split(","));
const col = (n: string) => head!.indexOf(n);
const cricinfo = new Map(rows.map((r) => [r[col("identifier")]!, r[col("key_cricinfo")]!]));
const ids = Object.keys(raw.players);

async function request(url: string | URL, init: RequestInit = {}) {
  for (let attempt = 1; ; attempt++) {
    try {
      const r = await fetch(url, { ...init, headers: UA, signal: AbortSignal.timeout(45_000) });
      if (r.ok) return r;
      throw new Error(`${r.status} from ${new URL(url).host}`);
    } catch (e) {
      if (attempt === 4) throw e;
      await sleep(attempt * 3000);
    }
  }
}

type Wiki = Record<string, { title: string; text: string }>;
async function wiki(): Promise<Wiki> {
  if (exists(at("wiki.json"))) return readJson(at("wiki.json"));
  const rev = new Map(ids.filter((i) => cricinfo.get(i)).map((i) => [cricinfo.get(i)!, i]));
  const title = new Map<string, string>();
  const keys = [...rev.keys()];
  for (let k = 0; k < keys.length; k += 250) {
    const q = `SELECT ?id ?a WHERE { VALUES ?id {${keys.slice(k, k + 250).map((x) => `"${x}"`).join(" ")}} ?p wdt:P2697 ?id. ?a schema:about ?p; schema:isPartOf <https://en.wikipedia.org/>. }`;
    const r = await request("https://query.wikidata.org/sparql?format=json", { method: "POST", body: new URLSearchParams({ query: q }) });
    const j = (await r.json()) as { results: { bindings: { id: { value: string }; a: { value: string } }[] } };
    for (const b of j.results.bindings) title.set(rev.get(b.id.value)!, decodeURIComponent(b.a.value.split("/wiki/")[1]!).replaceAll("_", " "));
    await sleep(1000);
  }
  const out: Wiki = {};
  const list = [...title];
  for (let k = 0; k < list.length; k += 40) {
    const part = list.slice(k, k + 40);
    const u = new URL("https://en.wikipedia.org/w/api.php");
    u.search = new URLSearchParams({ action: "query", prop: "revisions", rvprop: "content", rvslots: "main", rvsection: "0", format: "json", formatversion: "2", redirects: "1", titles: part.map((x) => x[1]).join("|") }).toString();
    const r = await request(u);
    const j = (await r.json()) as { query: { pages: { title: string; revisions?: { slots: { main: { content: string } } }[] }[]; redirects?: { from: string; to: string }[]; normalized?: { from: string; to: string }[] } };
    const map = new Map([...(j.query.normalized ?? []), ...(j.query.redirects ?? [])].map((x) => [x.from, x.to]));
    const pages = new Map(j.query.pages.map((p) => [p.title, p.revisions?.[0]?.slots.main.content]));
    for (const [id, t] of part) {
      const t1 = map.get(t) ?? t, t2 = map.get(t1) ?? t1;
      const text = pages.get(t2);
      if (text) out[id] = { title: t2, text };
    }
    await sleep(1000);
  }
  writeJson(at("wiki.json"), out);
  return out;
}

function field(text: string, name: string) {
  const m = new RegExp(`\\|[ \\t]*${name}[ \\t]*=[ \\t]*([^\\n]*)`, "i").exec(text);
  return (m?.[1] ?? "").replace(/<!--.*?-->|<ref.*?(\/>|<\/ref>)|<[^>]*>/g, " ").replace(/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/g, "$1").replace(/\{\{[^}]*\|([^}|]*)\}\}/g, "$1").replace(/\{\{[^}]*\}\}/g, "").trim();
}
function parseStyle(s: string): Style | null {
  const t = s.toLowerCase().replaceAll("-", " ");
  if (!t) return null;
  const arm = /left/.test(t) || /slow left|chinaman/.test(t) ? "L" : "R";
  const spin = /spin|break|orthodox|googly|chinaman|wrist|\bslow\b|legbreak|offbreak/.test(t);
  if (spin) {
    const leg = /leg|googly|wrist/.test(t), chin = /chinaman|unorthodox|wrist/.test(t);
    const label = arm === "L" ? (chin ? "Left-arm wrist spin" : "Left-arm spin") : leg ? "Leg spin" : "Off spin";
    return { arm, kind: "spin", label };
  }
  if (!/fast|medium|pace|seam/.test(t)) return null;
  const label = `${arm === "L" ? "Left" : "Right"}-arm ${/fast/.test(t) && !/medium/.test(t) ? "fast" : /fast/.test(t) ? "fast-medium" : "medium"}`;
  return { arm, kind: "pace", label };
}
const DEMONYMS: [RegExp, string][] = [
  [/\bIndian\b/, "India"], [/Australian/, "Australia"], [/\bEnglish\b|British/, "England"], [/New Zealand/, "New Zealand"], [/South African/, "South Africa"],
  [/West Indi|Jamaican|Barbadian|Trinidadian|Guyanese|Antiguan|Saint Lucian|Vincentian|Grenadian|Dominica/, "West Indies"], [/Sri Lankan/, "Sri Lanka"],
  [/Pakistani/, "Pakistan"], [/Bangladeshi/, "Bangladesh"], [/Afghan/, "Afghanistan"], [/Zimbabwean/, "Zimbabwe"], [/Nepal/, "Nepal"], [/Dutch/, "Netherlands"], [/Irish/, "Ireland"], [/American/, "United States"], [/Namibian/, "Namibia"], [/Singapore/, "Singapore"], [/Scottish/, "Scotland"],
];
function normCountry(s: string) {
  if (!s || /[|=]/.test(s)) return "";
  return DEMONYMS.map((d) => d[1]).find((c) => s.startsWith(c)) ?? s;
}
function leadCountry(text: string) {
  const lead = text.replace(/\{\{[\s\S]*?\}\}/g, "").match(/\b(?:is|was) an? [^.]{0,160}/)?.[0] ?? "";
  let best = "", pos = Infinity;
  for (const [re, c] of DEMONYMS) { const i = lead.search(re); if (i >= 0 && i < pos) { best = c; pos = i; } }
  return best;
}

type Overrides = Record<string, Partial<Pick<Attr, "name" | "hand" | "style" | "country" | "keeper">> & { why: string }>;
const overridesPath = join(ROOT, "overrides.json");
const overrides: Overrides = exists(overridesPath) ? readJson(overridesPath) : {};

const pages = await wiki();
const out: Record<string, Attr> = {};
for (const id of ids) {
  const p = raw.players[id]!;
  const w = pages[id];
  const text = w?.text ?? "";
  const flags: string[] = [];
  const batting = field(text, "batting").toLowerCase();
  let hand: Attr["hand"] = /left/.test(batting) ? "L" : /right/.test(batting) ? "R" : null;
  let style = parseStyle(field(text, "bowling"));
  const infobox = normCountry(field(text, "country"));
  const lead = leadCountry(text);
  // Primary: national T20I side. Then infobox, then the article's opening sentence.
  const national = Object.entries(p.teams).filter(([t]) => !/XI|World/.test(t)).sort((x, y) => x[1] - y[1]).map(([t]) => t);
  let country = "", countrySource = "";
  if (national.length) { country = national.includes("India") ? "India" : national.at(-1)!; countrySource = "T20I"; }
  else if (infobox) { country = infobox; countrySource = "infobox"; }
  else if (lead) { country = lead; countrySource = "article"; }
  else { country = "India"; countrySource = "assumed"; flags.push("country assumed"); }
  const claims = new Set([...(national.length ? [country] : []), ...(infobox ? [infobox] : []), ...(lead ? [lead] : [])].map((c) => c === "India"));
  if (claims.size > 1) flags.push(`country sources disagree: T20I ${national.join("/") || "-"}, infobox ${infobox || "-"}, article ${lead || "-"}`);
  const wikiRole = field(text, "role");
  let keeper = p.stumpings >= 2 || (/^wicket[- ]?keeper/i.test(wikiRole) && !/occasional/i.test(wikiRole));
  let name = (w?.title ?? p.name).replace(/\s*\(.*\)$/, "");
  const o = overrides[id];
  if (o) {
    if (o.name) name = o.name;
    if (o.hand !== undefined) hand = o.hand;
    if (o.style !== undefined) style = o.style;
    if (o.country) { country = o.country; countrySource = "override"; }
    if (o.keeper !== undefined) keeper = o.keeper;
  }
  if (o) flags.push(o.why);
  if (!w) flags.push("no Wikipedia article");
  if (!hand) flags.push("no batting hand");
  out[id] = { id, cricsheetName: p.name, name, hand, style, wikiRole, country, overseas: country !== "India", countrySource, keeper, flags };
}
writeJson(at("attributes.json"), out);
const all = Object.values(out);
console.log(`${all.length} players; hand ${all.filter((a) => a.hand).length}; style ${all.filter((a) => a.style).length}; overseas ${all.filter((a) => a.overseas).length}`);
