"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

type Settings = {
  sound: boolean;
  reducedMotion: boolean;
  /** Seconds to make a tactical call, or 0 for no limit. */
  decisionSeconds: number;
  /** Last match speed picked, so the next match starts at it. */
  speed: number;
  set: (s: Partial<Pick<Settings, "sound" | "reducedMotion" | "decisionSeconds" | "speed">>) => void;
};

export const DECISION_TIMES = [10, 20, 0] as const;

export const useSettings = create<Settings>()(
  persist((set) => ({ sound: false, reducedMotion: false, decisionSeconds: 20, speed: 1, set }), { name: "cricket-crown-settings" }),
);
