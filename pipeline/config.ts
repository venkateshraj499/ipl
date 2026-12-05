/** Every tunable number in the rating and pricing model. */
export const CONFIG = {
  /** canBowlUse: share of a normal bowler's workload. 0.1 is about two balls a match, which rules out Kohli but keeps Raina. */
  eligibility: { minBallsFaced: 300, minBallsBowled: 240, canBowl: 120, canBowlUse: 0.1 },
  /** Runs a wicket costs the batting side: powerplay, middle, death. Measured from first-innings run expectancy. */
  wicketCost: [8.9, 6.02, 2.01],
  /** How the game ability is made up. career = runs added above a replacement player over a whole career; volume = balls played, whatever the rate. */
  weights: { skill: 0.4, career: 0.25, volume: 0.15, consistency: 0.1, peak: 0.1 },
  /** Balls of evidence needed before a phase speciality is half-believed. Measured by split-half reliability. */
  phaseShrink: { bat: [4300, 2400, 900], bowl: [3400, 8500, 1500] },
  /** Same for an individual's record against a bowling type (bat) or batting hand (bowl). */
  matchupShrink: { bat: 2400, bowl: 1500 },
  /** Adds back a share of each player's whole rating (length of career included), so better players stand out more. With sampling luck removed, real
   *  scoring rates are about 1.2 times as spread as the ratings; this makes them about 1.4, on purpose, so that a better team wins more often. Higher
   *  values make scores unrealistic: at twice these, challengers averaged 133 against the best bowling. */
  spread: { batRun: 0.45, bowlRun: 0.5, bowlWkt: 0.1 },
  /** Price comes from the overall rating alone: [rating, ₹cr], straight lines between. 90 and up is the cap. */
  price: { min: 2, max: 18, budget: 100, promotion: 0.4, table: [[60, 2], [65, 3], [70, 4.5], [75, 6.5], [80, 10], [85, 13.5], [90, 18]] as [number, number][] },
  /** How an all-rounder's two ratings make one. 1 would add them up, higher counts the weaker one less. */
  allRound: 3,
};
