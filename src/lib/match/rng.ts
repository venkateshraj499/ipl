/** Small seeded random generator (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A number, or a function giving one number per delivery. The server uses the second, so its matches can't be predicted. */
export type Seed = number | ((innings: number, ball: number) => number);

/** A generator for one delivery, so a match can be replayed from any ball. */
export function ballRng(seed: Seed, innings: number, ball: number) {
  const r = rng(typeof seed === "function" ? seed(innings, ball) : seed ^ Math.imul(innings + 1, 0x9e3779b1) ^ Math.imul(ball + 1, 0x85ebca6b));
  r();
  return r;
}
