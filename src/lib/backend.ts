/** "live" uses the game server and Supabase. Anything else keeps the game in this browser, with preview controls. */
export const LIVE = process.env.NEXT_PUBLIC_BACKEND === "live";
