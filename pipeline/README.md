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
- **`reviewed-ratings.csv` sets every player's main skill**, out of 99, judged from their record, season run and wicket charts, awards, length of career and standing. Both skills are set for all-rounders. To change a rating, edit the number and run steps 4 to 7.
- `4-rate` also measures each player from every ball, and prints how far the reviewed ratings are from that and who was moved most. They should stay in broad agreement (rank correlation about 0.9).
- The measured side: every ball is compared with the same season and phase. A wicket costs 8.9, 6.0 or 2.0 runs (powerplay, middle, death). Small samples shrink towards similar players. Ability = 40% skill, 25% career value, 15% volume, 10% consistency, 10% peak.
- A skill with no reviewed number (a bowler's batting, an occasional bowler) keeps its measured place, up to 62 for batting and 60 for bowling.
- Phase ratings, style and matchups always come from the record, centred on the rating. The match engine plays from the same numbers, so a higher rating is a better player in a match.
- **Overall** is the main skill. For an all-rounder it joins both: `50 + ((bat - 50)^3 + (bowl - 50)^3)^(1/3)`, capped at 99.

## Prices
**Price depends only on the overall rating** (`price.table` in `config.ts`): 90 and up is ₹18cr, 80 is ₹10cr, 70 is ₹4.5cr, 60 and under is ₹2cr. The table was set so that price follows what a rating is worth in runs. `5-price` prints that by role: players in the same ten should be worth about the same runs whatever they do.

`spread` in `config.ts` puts back the gap between good and weak players that shrinking ratings towards average takes out. It is set from real strike, economy and wicket rates, and the match engine uses the same numbers. After changing it, or any rating or price, search for new champion XIs: run steps 5 and 6, then `node pipeline/7-export.ts --data-only`, search, put the names into `7-export.ts` and run it in full.

`sim.ts` sets prices. The match engine (`src/lib/match/engine.ts`) plays from the same probabilities.

## Champions
Arjun's and Meera's XIs in `7-export.ts` were found by searching with the match engine and are written in by hand. If ratings or prices change, search again: step 7 only checks they are still legal.
