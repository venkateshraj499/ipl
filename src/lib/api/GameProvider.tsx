"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { LIVE } from "@/lib/backend";
import type { BuildState, HomeState } from "@/lib/types";
import type { GameApi } from "./GameApi";
import { liveApi } from "./LiveGameApi";
import { mockApi } from "./MockGameApi";

type Load = { status: "loading" } | { status: "error" } | { status: "ready"; data: HomeState };
type Ctx = { api: GameApi; home: Load; refresh: () => void; reload: () => void };

const GameContext = createContext<Ctx | null>(null);

export function GameProvider({ children }: { children: ReactNode }) {
  const api: GameApi = LIVE ? liveApi : mockApi;
  const [home, setHome] = useState<Load>({ status: "loading" });

  const load = useCallback(
    () =>
      api.getHome().then(
        (data) => setHome({ status: "ready", data }),
        () => setHome({ status: "error" }),
      ),
    [api],
  );

  useEffect(() => {
    void load();
    return api.subscribe(() => void load());
  }, [api, load]);

  const refresh = useCallback(() => void load(), [load]);
  const reload = useCallback(() => {
    setHome({ status: "loading" });
    void load();
  }, [load]);

  const value = useMemo(() => ({ api, home, refresh, reload }), [api, home, refresh, reload]);
  return <GameContext value={value}>{children}</GameContext>;
}

export type Loaded<T> = { status: "loading" } | { status: "error"; error: unknown } | { status: "ready"; data: T };

/** Loads something from the API and reloads it when server state changes. */
export function useLoad<T>(fetch: (api: GameApi) => Promise<T>, live = true) {
  const { api } = useGame();
  const [state, setState] = useState<Loaded<T>>({ status: "loading" });
  const load = useCallback(
    () =>
      fetch(api).then(
        (data) => setState({ status: "ready", data }),
        (error: unknown) => setState({ status: "error", error }),
      ),
    [api, fetch],
  );
  useEffect(() => {
    void load();
    return live ? api.subscribe(() => void load()) : undefined;
  }, [api, load, live]);
  const reload = useCallback(() => {
    setState({ status: "loading" });
    void load();
  }, [load]);
  return { state, setState, reload };
}

const league = (api: GameApi) => api.getLeague();
/** Every counted title result, for the points table, head-to-heads and the line after a match. */
export const useLeague = () => useLoad(league);

/** Catalogue, opponent, draft and lineup for building a team. `vs` is a practice opponent, or null for the title. */
export function useBuild(vs: string | null) {
  const fetch = useCallback((api: GameApi) => api.getBuild(vs), [vs]);
  return useLoad<BuildState>(fetch);
}

export function useGame() {
  const ctx = useContext(GameContext);
  if (!ctx) throw new Error("useGame needs GameProvider");
  return ctx;
}
