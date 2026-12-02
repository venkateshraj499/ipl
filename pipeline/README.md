# Player data

`npm run data` rebuilds `src/data/catalogue.json` and `src/data/champions.json`. About three minutes; downloads are cached in `pipeline/.cache`.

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

`sim.ts` is a calibration tool, not the final match engine. Re-run pricing and balance when that engine exists.
