import { readFileSync } from "node:fs";
const J = (f) => JSON.parse(readFileSync(new URL(`./.cache/${f}`, import.meta.url)));
const r = J("ratings.json"), a = J("attributes.json"), raw = J("raw.json");
const rank = (d, min) => Object.entries(r[d]).filter(([, x]) => x.n >= min).sort((p, q) => q[1].ability - p[1].ability).map((x) => x[0]);
const rb = rank("bat", 300), rw = rank("bowl", 240);
for (const n of ["Virat Kohli","Rohit Sharma","Shikhar Dhawan","MS Dhoni","Suresh Raina","Ajinkya Rahane","Dinesh Karthik","Ambati Rayudu","Robin Uthappa","Kieron Pollard","Hardik Pandya","Ravindra Jadeja","Dwayne Bravo","Andre Russell","Shane Watson","Sunil Narine","Piyush Chawla","Umesh Yadav","Vaibhav Sooryavanshi","Sohail Tanvir","Jacques Kallis","Sachin Tendulkar","Yuvraj Singh","Mohammed Shami","Ishant Sharma"]) {
  const x = Object.values(a).find((p) => p.name === n || p.name.replaceAll(" ", "") === n.replaceAll(" ", "")); if (!x) { console.log("?", n); continue; }
  const b = r.bat[x.id], w = r.bowl[x.id];
  console.log(n.padEnd(21), "m", String(raw.players[x.id].matches).padStart(3), "| bat", b ? `${b.rating} #${rb.indexOf(x.id) + 1} skill ${b.skill.toFixed(3)} z ${b.z.toFixed(2)}` : "-", "| bowl", w && w.n >= 120 ? `${w.rating} #${rw.indexOf(x.id) + 1}` : "-");
}
console.log(rb.length, rw.length);
