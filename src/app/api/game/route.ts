import { cookies } from "next/headers";
import { GameError, type GameErrorCode } from "@/lib/api/GameApi";
import { db } from "@/server/db";
import { rpc } from "@/server/rpc";
import { SESSION_DAYS } from "@/server/users";

const COOKIE = "cricket-crown-session";
const MAX_BODY = 8_000;
const STATUS: Partial<Record<GameErrorCode, number>> = { signIn: 401, notFound: 404, badRequest: 400 };

const refuse = (e: GameError) => Response.json({ code: e.code, message: e.message }, { status: STATUS[e.code] ?? 409 });

export async function POST(request: Request) {
  // A form on another site can't send JSON, so this also stops cross-site requests.
  if (!request.headers.get("content-type")?.startsWith("application/json")) return refuse(new GameError("badRequest", "Send JSON."));
  const body = await request.text();
  if (body.length > MAX_BODY) return refuse(new GameError("badRequest", "That request is too long."));
  try {
    let call: { method?: unknown; args?: unknown } | null;
    try {
      call = JSON.parse(body);
    } catch {
      call = null;
    }
    const jar = await cookies();
    const data = await rpc(
      db(),
      {
        token: jar.get(COOKIE)?.value,
        set: (token) => jar.set(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: SESSION_DAYS * 86_400 }),
        clear: () => jar.delete(COOKIE),
      },
      call?.method,
      call?.args,
    );
    return Response.json({ data: data ?? null, now: Date.now() }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    if (e instanceof GameError) return refuse(e);
    console.error("Game request failed", e);
    return Response.json({ code: "failed", message: "Something went wrong." }, { status: 500 });
  }
}
