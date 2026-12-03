# Player data

`npm run data` rebuilds everything in `src/data`: the catalogue, champion and past-champion XIs, and the numbers the match engine uses (`sim.json`). About three minutes; downloads are cached in `pipeline/.cache`. Then run `npm run db:seed` to send players and prices to the database.

| Step | Does |
|---|---|
| `1-fetch` | Cricsheet IPL and T20I files (ODC-BY) |
| `2-aggregate` | Ball-by-ball totals per player, season and phase |
| `3-attributes` | Hand, bowling style, role, country from Wikipedia; corrections in `overrides.json` |
| `4-rate` | Ratings |
| `5-price` | Simulates innings with and without each player, then sets prices |
| `6-balance` | Searches for the strongest XIs and tests the champion/challenger contest |
| `7-export` | Catalogue, champion XIs, `player-review.csv` |

## Ratings
- Every ball is compared with the same season and phase.
- A wicket costs 8.9, 6.0 or 2.0 runs (powerplay, middle, death), measured from first-innings run expectancy.
- Small samples shrink towards what players with similar careers achieve.
- Ability = 40% skill, 25% career value above replacement, 15% volume, 10% consistency, 10% peak. Longevity is in the ability, so the match and the price both reflect it.
- Phase and matchup effects shrink by amounts measured with split-half reliability. Batting hand against bowling type is the only strong matchup.

## Prices
Runs added above a replacement player in simulated innings, mapped to ₹2–18cr. All tunable numbers are in `config.ts`.

`spread` in `config.ts` puts back the gap between good and weak players that shrinking ratings towards average takes out. It is set from real strike, economy and wicket rates, and the match engine uses the same numbers. After changing it, or any rating or price, search for new champion XIs: run steps 5 and 6, then `node pipeline/7-export.ts --data-only`, search, put the names into `7-export.ts` and run it in full.

`sim.ts` sets prices. The match engine (`src/lib/match/engine.ts`) plays from the same probabilities.

## Champions
Arjun's and Meera's XIs in `7-export.ts` were found by searching with the match engine and are written in by hand. If ratings or prices change, search again: step 7 only checks they are still legal.
