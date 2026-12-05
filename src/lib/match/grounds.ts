// The grounds a champion can defend on. Each one changes how runs and wickets come; a neutral ground is the game as it was before grounds.
// The sizes come from real IPL venues (pipeline/8-grounds.ts checks the balance).

type P3 = [number, number, number];
/** Multipliers on the normal chances, by phase (powerplay, middle, death). */
export type Conditions = {
  run: P3;
  wkt: P3;
  pace: { run: P3; wkt: P3 };
  spin: { run: P3; wkt: P3 };
  /** Extra for wrist spin only. */
  wrist: { run: number; wkt: number } | null;
  /** Six chance. Below 1 the lost sixes become 4s, 2s and 1s; above 1 extra sixes come from dots, 1s and 4s. */
  six: number;
  /** Second innings from the 7th over: a wet ball. */
  dew: { wide: number; spinRun: number; spinWkt: number; paceRun: number; paceWkt: number } | null;
  /** Second innings: the pitch wears and spin bites more. */
  wear: { spinRun: number; spinWkt: number } | null;
};

const ONE: P3 = [1, 1, 1];
export const NEUTRAL: Conditions = { run: ONE, wkt: ONE, pace: { run: ONE, wkt: ONE }, spin: { run: ONE, wkt: ONE }, wrist: null, six: 1, dew: null, wear: null };

export const GROUND_IDS = ["belter", "dust", "green", "big", "dew"] as const;
export type GroundId = (typeof GROUND_IDS)[number];

export type Ground = {
  id: GroundId;
  name: string;
  /** Where it plays like. */
  like: string;
  about: string;
  /** A usual first-innings score. */
  par: number;
  /** What captains who win the toss here usually do. Null: no strong lean. */
  lean: "bat" | "bowl" | null;
  /** One line for the toss screen. */
  tossTip: string;
  /** Who it helps, for the builder's tags. */
  helps: string;
  conditions: Conditions;
};

const with_ = (x: Partial<Conditions>): Conditions => ({ ...NEUTRAL, ...x });

export const GROUNDS: Ground[] = [
  {
    id: "belter", name: "Batting Belter", like: "Plays like Bengaluru", about: "Flat pitch, short boundaries. Sixes fly and spinners leak runs.", par: 190, lean: "bowl",
    tossTip: "Big totals get chased here. Captains usually bowl first.", helps: "big hitters",
    conditions: with_({ run: [1.02, 1.04, 1.04], wkt: [0.95, 0.95, 0.95], six: 1.3, spin: { run: [1.06, 1.06, 1.06], wkt: [0.92, 0.92, 0.92] } }),
  },
  {
    id: "dust", name: "Dust Bowl", like: "Plays like Chennai", about: "Dry and slow. Spinners grip and turn, more so as the match goes on.", par: 164, lean: "bat",
    tossTip: "The pitch gets harder to bat on. Captains usually bat first.", helps: "spinners",
    conditions: with_({
      run: [0.99, 0.97, 0.98], six: 0.85,
      spin: { run: [0.95, 0.94, 0.95], wkt: [1.08, 1.1, 1.08] }, pace: { run: [1.02, 1.03, 1.02], wkt: [0.92, 0.92, 0.95] },
      wear: { spinRun: 0.98, spinWkt: 1.05 },
    }),
  },
  {
    id: "green", name: "Green Top", like: "Plays like Mohali or Dharamsala", about: "Grass on the pitch. Seamers rule the powerplay, then it flattens out.", par: 170, lean: null,
    tossTip: "Early wickets decide it here. Get through the new ball.", helps: "new-ball seamers",
    conditions: with_({ run: [0.95, 0.99, 1], pace: { run: [0.96, 0.98, 1], wkt: [1.3, 1.1, 1] }, spin: { run: [1.03, 1.03, 1.03], wkt: [0.92, 0.92, 0.92] } }),
  },
  {
    id: "big", name: "Big Ground", like: "Plays like Abu Dhabi or Jaipur", about: "Long boundaries. Sixes are a third rarer and leg-spinners thrive.", par: 165, lean: null,
    tossTip: "Runs come in ones and twos here. Keep wickets in hand.", helps: "leg-spinners",
    conditions: with_({ wkt: [1.02, 1.04, 1.05], six: 0.65, wrist: { run: 0.96, wkt: 1.2 } }),
  },
  {
    id: "dew", name: "Dew Ground", like: "Plays like Mumbai under lights", about: "The new ball swings under lights. Then dew settles in the chase and spinners can’t grip.", par: 176, lean: "bowl",
    tossTip: "Dew expected. Captains here bowl first.", helps: "seamers",
    conditions: with_({
      run: [1.02, 1.03, 1.03], six: 1.1, pace: { run: ONE, wkt: [1.2, 1.05, 1.05] }, spin: { run: [1.02, 1.02, 1.02], wkt: [0.95, 0.95, 0.95] },
      dew: { wide: 1.1, spinRun: 1.04, spinWkt: 0.88, paceRun: 1, paceWkt: 1 },
    }),
  },
];

const BY_ID = new Map(GROUNDS.map((g) => [g.id, g]));
export const isGroundId = (x: unknown): x is GroundId => typeof x === "string" && BY_ID.has(x as GroundId);
export const groundOf = (id: GroundId) => BY_ID.get(id)!;
/** Null is a neutral ground: matches from before grounds. */
export const conditionsOf = (id: GroundId | null | undefined): Conditions => (id ? BY_ID.get(id)!.conditions : NEUTRAL);
