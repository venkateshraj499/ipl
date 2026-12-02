// Downloads Cricsheet data (ODC-BY) into pipeline/.cache.
import { execFileSync } from "node:child_process";
import { mkdirSync, renameSync } from "node:fs";
import { at, exists } from "./lib.ts";

const files = {
  ipl: "https://cricsheet.org/downloads/ipl_json.zip",
  t20i: "https://cricsheet.org/downloads/t20s_male_json.zip",
};

function download(url: string, to: string) {
  const part = `${to}.part`;
  execFileSync("curl", ["-fsSL", "--retry", "3", "--connect-timeout", "20", "--speed-limit", "1000", "--speed-time", "30", "--max-time", "300", "-o", part, url]);
  renameSync(part, to);
}

mkdirSync(at("zip"), { recursive: true });
for (const [name, url] of Object.entries(files)) {
  const zip = at("zip", `${name}.zip`);
  if (!exists(zip)) download(url, zip);
  if (!exists(at(name))) {
    mkdirSync(at(name));
    execFileSync("unzip", ["-qo", zip, "-d", at(name)]);
  }
}
if (!exists(at("people.csv"))) download("https://cricsheet.org/register/people.csv", at("people.csv"));
console.log("fetched");
