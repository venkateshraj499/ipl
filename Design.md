# Cricket Crown – Final Game Design Document

_Working title – final name to be confirmed._

## 1. Overview

Cricket Crown is a browser-based T20 cricket team-building and match simulation game inspired by the IPL format.

The core concept is simple:

**Build your own Playing XI, challenge the current champion, defeat them, and become the new No. 1.**

The game follows a Champion vs Challenger model. Every player gets an opportunity to build their own team and compete for the championship title.

Unlike traditional cricket games that focus on tournaments or global leaderboards, the primary objective is to defeat the current champion and take their position.

The game combines:

- All-time IPL player selection.
- Virtual budget management.
- Team-building strategy.
- T20 cricket simulation.
- Player-specific strengths and weaknesses.
- Tactical match decisions.
- A continuous Champion vs Challenger competition.

## 2. Core Game Concept – Champion vs Challenger

The game revolves around two roles.

**Champion**

- The current No. 1 player.
- Has a saved Playing XI.
- Must defend their position against challengers.
- Has a visible reign count showing how many challenges they have successfully defended.

**Challenger**

- A player attempting to defeat the current champion.
- Builds their own Playing XI.
- Becomes the new champion if they win.

At the beginning, the game starts with a predefined Best IPL XI as the initial champion.

Whenever a challenger defeats the current champion, the challenger takes the No. 1 position.

Their selected Playing XI becomes the new champion's team.

The process continues indefinitely, with each new champion defending their title against future challengers.

### Champion Reign Count

Every champion has a visible reign count.

For example:

- Champion A – Defended 8 challenges.
- Champion B – Defended 3 challenges.
- Champion C – Defended 15 challenges.

The count increases every time the champion successfully defeats a challenger.

This creates an additional competitive objective: not just becoming No. 1, but defending the title as many times as possible.

## 3. Player Database – All-Time IPL Players

The game will provide a common player catalogue containing players from IPL history.

The database should include:

- Legendary players from earlier IPL seasons.
- Established international stars.
- Current and recent IPL players.
- Specialist batters.
- Specialist bowlers.
- All-rounders.
- Wicketkeepers.

The objective is to build a substantial all-time IPL player universe using historical IPL performances.

Every user gets access to the same underlying player catalogue.

There are no randomly generated player drafts or selection pools.

The champion's Playing XI will be visible to challengers, allowing them to understand the opposition before building their own team.

## 4. Team Building – Create Your Own Playing XI

Every player receives a virtual budget of ₹100 crore to build their team.

### Team Composition Rules

| Rule             | Requirement                          |
| ---------------- | ------------------------------------ |
| Total budget     | ₹100 crore                           |
| Team size        | Exactly 11 players                   |
| Overseas players | Maximum 4                            |
| Wicketkeeper     | Minimum 1                            |
| Bowling options  | Minimum 5 players capable of bowling |
| Player selection | Shared all-time IPL catalogue        |
| Random draft     | Not included                         |

Players have individual prices based on their quality, IPL performance and contribution to the game.

The budget creates strategic trade-offs.

Players must decide:

- Should they spend heavily on elite opening batters?
- Should they invest in expensive specialist bowlers?
- Are all-rounders worth their price?
- Should they build a balanced XI or prioritise one department?
- Which affordable players provide the best value?

The goal is to build the strongest possible team within the ₹100 crore budget.

### Champion and Challenger Player Exclusivity

The champion and challenger must have completely different Playing XIs.

There should be zero player overlap between the two teams in a championship match.

The champion's 11 players are unavailable to the challenger for that matchup.

The challenger must identify alternative players from the shared IPL catalogue and build a competitive XI within the same ₹100 crore budget.

The restriction applies only to the direct championship matchup. Champion players are not permanently removed from the global player database.

## 5. Playing XI Arrangement

After selecting 11 players, users move to a separate Playing XI setup screen.

They can arrange:

- Batting order.
- Opening pair.
- Middle-order combinations.
- Finisher positions.
- Bowling order.
- Bowling options for different innings phases.

This gives users control over how their selected players will be used during the match.

## 6. Match Format – IPL T20 Rules

The game follows a 20-over-per-side T20 cricket format, similar to the IPL.

### Match Rules

| Rule                     | Format                            |
| ------------------------ | --------------------------------- |
| Overs per innings        | 20                                |
| Players per team         | 11                                |
| Powerplay                | First 6 overs                     |
| Maximum overs per bowler | 4                                 |
| Overseas players         | Maximum 4                         |
| Toss                     | Winner chooses batting or bowling |
| Match result             | One match decides the champion    |
| Tie                      | Super Over                        |

### Match Flow

1. Champion and challenger enter the match.
2. A toss takes place.
3. The toss winner chooses whether to bat or bowl first.
4. The first team bats for 20 overs.
5. The second team chases the target.
6. The match result determines whether the champion retains the title or loses it.

If the match is tied, a Super Over decides the winner.

The target match duration is approximately 2–3 minutes through fast simulation and match presentation.

### Venue and Pitch

For the first version, all championship matches will use one neutral venue with standardised playing conditions.

Venue variety, different pitch conditions and champion home-venue advantages are deferred to future versions.

This ensures that neither team receives an environmental advantage in the initial game.

## 7. Match Experience – Simple Interface, Intelligent Simulation

The game will provide two ways to experience a match.

### Option A – Full Simulation

- The match runs automatically.
- The game handles batting, bowling and tactical decisions.
- Users watch the match unfold.
- Designed for players who prefer a quick experience.

### Option B – Tactical Mode

Users can make selected decisions during the match.

Possible decisions include:

- Choosing which bowler bowls each over.
- Setting batting aggression.
- Selecting defensive or attacking approaches.
- Choosing bowling variations.
- Making tactical decisions during powerplay, middle overs and death overs.
- Taking control at important moments.

The objective is not to make users control every delivery.

Instead, users should make a few meaningful decisions at important moments without complicating the gameplay.

## 8. Player Matchups and Advanced Cricket Simulation

The match engine should understand cricket-specific player strengths and weaknesses.

Examples:

- A batter who struggles against left-arm pace may be more vulnerable against a quality left-arm fast bowler.
- A batter who performs well against spin may have an advantage against a spin-heavy attack.
- A specialist death bowler may be more effective against aggressive finishers.
- An opener with strong powerplay statistics may perform better during the first six overs.
- A batter with a weakness against a particular bowling type may have a higher probability of getting dismissed by that type of bowler.

These matchups should influence probabilities rather than guarantee outcomes.

The game interface should remain simple. The complexity should exist inside the simulation engine.

## 9. Player Ratings and Pricing

Player ratings and prices should be based on historical IPL performance and the actual match simulation model.

### Batting Rating Factors

- Total runs.
- Batting average.
- Strike rate.
- Consistency.
- Powerplay performance.
- Middle-over performance.
- Death-over performance.

### Bowling Rating Factors

- Wickets.
- Bowling average.
- Economy rate.
- Strike rate.
- Powerplay performance.
- Middle-over performance.
- Death-over performance.

All-rounders should be evaluated based on their batting and bowling contributions.

### Simulator-Based Pricing

Instead of assigning prices purely from raw statistics, the simulation engine should evaluate player performance against different types of opponents.

Player prices should reflect:

- Overall match impact.
- Role-specific performance.
- Strength against different bowling or batting styles.
- Performance across different innings phases.
- Consistency and versatility.

### Monthly Player Repricing

Player prices will be reviewed and adjusted monthly based on their performance and usage within the game.

- Frequently selected players may become more expensive.
- Underused players may become cheaper.
- Pricing adjustments should reflect actual in-game effectiveness and selection patterns.
- The aim is to encourage experimentation and prevent the same XI from dominating indefinitely.

Monthly adjustments should be controlled so that prices do not fluctuate excessively.

The exact rating and pricing formula will be established during simulation development.

## 10. Championship Rules and Challenge System

The championship is decided by a single match.

- If the challenger wins, they become the new No. 1 champion.
- If the champion wins, they retain the title.
- Winning margin does not affect the championship.
- If the match is tied, a Super Over decides the result.

There is no Best-of-3 or multi-match requirement.

### Challenge Attempts

To balance repeated challenges and keep competition meaningful, the game will use an attempt-based system.

- Every player starts with 5 challenge attempts.
- One additional attempt is restored every 15 minutes.
- Players can earn one additional attempt by watching a rewarded advertisement.
- Rewarded-ad attempts will have a daily cap.
- A lost Playing XI cannot be reused for another challenge unless at least 3 players are changed.

This encourages players to experiment with different team combinations rather than repeatedly submitting the same losing XI.

The exact daily rewarded-ad limit will be determined during implementation.

### New Champion Protection

Whenever a new champion takes the title, they receive a short protection period.

**Protection duration: 30–60 minutes.**

During this period:

- The title cannot be challenged.
- Other game activities remain available.
- The champion's profile displays a countdown timer.
- Players are notified when the protection period ends and challenges reopen.

The objective is to give a new champion a brief opportunity to enjoy their achievement without making the title unavailable for too long.

## 11. Practice Mode and Hall of Fame

The game will include an unlimited practice mode.

Players can challenge teams belonging to past champions without risking the current championship title.

### Practice Mode Rules

- Past champion teams are stored in a Hall of Fame.
- Practice matches do not affect the current championship.
- There are no title stakes.
- Practice attempts are unlimited.
- Players can experiment with different Playing XIs and tactics.
- New players can use practice mode to understand the game before entering the main championship.

The Hall of Fame preserves historical champion teams and provides a collection of opponents to practise against.

Practice is optional. Every player can also directly challenge the current champion.

## 12. Shareable Match Results

After every match, the game will generate a shareable result card.

The card can include:

- Challenger name.
- Champion name.
- Final scores.
- Match result.
- Both Playing XIs.
- New champion announcement, if applicable.
- Champion reign count.

Example:

**CRICKET CROWN**

DETHRONED!

Challenger defeated the current champion.

Challenger: 186/5  
Champion: 172/8

NEW NO. 1 CHAMPION

The objective is to make match victories easy to share across WhatsApp, Instagram and other social platforms.

## 13. Complete Game Rules – Summary

| Feature                | Final Direction                          |
| ---------------------- | ---------------------------------------- |
| Game Name              | Cricket Crown (working title)            |
| Platform               | Browser-based                            |
| Cricket Format         | IPL-style T20                            |
| Player Database        | All-time IPL players                     |
| Player Catalogue       | Common catalogue for everyone            |
| Team Budget            | ₹100 crore                               |
| Team Size              | 11 players                               |
| Overseas Limit         | Maximum 4                                |
| Wicketkeeper           | Minimum 1                                |
| Bowling Options        | Minimum 5                                |
| Team Selection         | Manual selection                         |
| Random Draft           | Removed                                  |
| Champion vs Challenger | Core game structure                      |
| Player Overlap         | Zero                                     |
| Match Format           | One 20-over match                        |
| Match Duration Target  | Approximately 2–3 minutes                |
| Venue                  | One neutral venue in v1                  |
| Toss                   | Winner chooses batting or bowling        |
| Tie-breaker            | Super Over                               |
| Match Experience       | Full Simulation or Tactical Mode         |
| Player Matchups        | Included                                 |
| Challenge Attempts     | 5 initial attempts                       |
| Attempt Recovery       | 1 attempt every 15 minutes               |
| Rewarded Ads           | Additional attempt, subject to daily cap |
| Lost XI Reuse          | Requires at least 3 player changes       |
| New Champion Shield    | 30–60 minutes                            |
| Champion Reign Count   | Displayed                                |
| Practice Mode          | Unlimited                                |
| Hall of Fame           | Past champions' teams                    |
| Shareable Results      | Included                                 |
| Monthly Repricing      | Based on in-game usage and performance   |

## 14. Future Enhancements and Deferred Decisions

The following are intentionally excluded from the initial version or will be finalised during technical development.

1. **Match Simulation Engine:** Ball-by-ball outcome calculations, probabilities, player matchups and tactical logic.
2. **Player Rating Formula:** Exact calculation of batting, bowling and overall ratings.
3. **Player Pricing Formula:** How simulation performance translates into player prices and monthly adjustments.
4. **Detailed Tactical Controls:** Exact decisions available in Tactical Mode.
5. **Technical Architecture:** Backend, database, simulation execution and anti-cheat mechanisms.
6. **Venue Variety:** Multiple stadiums, pitch conditions and champion home-venue advantages.
7. **Player Identity and Licensing:** Decide whether to use real IPL player names and imagery or fictional alternatives before public launch.
8. **Monetisation:** Rewarded advertisements for extra attempts are included in the proposed design. Other monetisation options can be evaluated later.
9. **Cash Prizes:** No cash prizes or real-money competitions are planned.

## 15. Product Philosophy

**Simple Interface. Sophisticated Cricket Engine.**

Cricket Crown aims to deliver a quick, addictive and strategically interesting cricket experience.

Players should be able to build their Playing XI quickly, challenge the current champion, make meaningful tactical decisions and experience the excitement of taking the No. 1 position.

The complexity should exist inside the cricket simulation engine, while the user experience remains intuitive and accessible.

The core gameplay loop is:

**Build Your XI → Challenge the Champion → Play the Match → Win or Lose → Rebuild and Challenge Again.**

The ultimate objective is to become the champion and defend the title against everyone who comes next.
