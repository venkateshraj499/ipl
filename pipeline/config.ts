/** Every tunable number in the rating and pricing model. */
export const CONFIG = {
  /** canBowlUse: share of a normal bowler's workload. 0.1 is about two balls a match, which rules out Kohli but keeps Raina. */
  eligibility: { minBallsFaced: 300, minBallsBowled: 240, canBowl: 120, canBowlUse: 0.1 },
  /** Runs a wicket costs the batting side: powerplay, middle, death. Measured from first-innings run expectancy. */
  wicketCost: [8.9, 6.02, 2.01],
  /** How the game ability is made up. career = runs added above a replacement player over a whole career; volume = balls played, whatever the rate. */
  weights: { skill: 0.4, career: 0.25, volume: 0.15, consistency: 0.1, peak: 0.1 },
  /** Balls of evidence needed before a phase speciality is half-believed. Measured by split-half reliability. */
  phaseShrink: { bat: [4300, 2400, 470], bowl: [3400, 8500, 1500] },
  /** Same for an individual's record against a bowling type (bat) or batting hand (bowl). */
  matchupShrink: { bat: 2400, bowl: 1500 },
  /** Ratings shrink towards average, which leaves players more alike than their careers. These powers put back the spread of real
   *  strike rates, economy rates and wicket rates (measured on players with 150+ overs or 1,200+ balls). Dismissal rates needed none. */
  spread: { batRun: 1.6, batWkt: 1, bowlRun: 1.8, bowlWkt: 1.3 },
  price: { min: 2, max: 18, budget: 100, promotion: 0.4 },
};
