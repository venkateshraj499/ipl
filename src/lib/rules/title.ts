import type { Attempts } from "@/lib/types";

/** Rules left off until more people play. Change a value here to bring one back: the server, screens and rules text all follow. */
export const TITLE_RULES: { shieldMinutes: number; limitAttempts: boolean; groundMinutes: number; squadMinutes: number; squadChanges: number } = {
  /** How long a new champion can't be challenged. 0 for no shield. It was 45. */
  shieldMinutes: 0,
  /** 5 attempts, one back every 15 minutes, more from ads. */
  limitAttempts: false,
  /**
   * A new champion's setup, during which nobody can challenge. First they pick a ground: if time runs out, one is picked at random and they keep their winning XI.
   * Once they pick, they can change up to `squadChanges` players from their winning XI, until they lock in or time runs out.
   */
  groundMinutes: 1,
  squadMinutes: 2,
  squadChanges: 3,
};

export const MAX_ATTEMPTS = 5;
export const NO_LIMIT: Attempts = { limited: false, left: MAX_ATTEMPTS, max: MAX_ATTEMPTS, nextAt: null, adsLeft: 0 };
