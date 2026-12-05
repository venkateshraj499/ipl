import type { Attempts } from "@/lib/types";

/** Rules left off until more people play. Change a value here to bring one back: the server, screens and rules text all follow. */
export const TITLE_RULES: { shieldMinutes: number; limitAttempts: boolean; setupMinutes: number } = {
  /** How long a new champion can't be challenged. 0 for no shield. It was 45. */
  shieldMinutes: 0,
  /** 5 attempts, one back every 15 minutes, more from ads. */
  limitAttempts: false,
  /** How long a new champion has to choose their ground and XI. Nobody can challenge until they lock in or it runs out. */
  setupMinutes: 10,
};

export const MAX_ATTEMPTS = 5;
export const NO_LIMIT: Attempts = { limited: false, left: MAX_ATTEMPTS, max: MAX_ATTEMPTS, nextAt: null, adsLeft: 0 };
