/** "mock" keeps the game in this browser, with preview controls. Anything else uses the game server, so a site with a missing setting can't show a made-up champion. */
export const LIVE = process.env.NEXT_PUBLIC_BACKEND !== "mock";
