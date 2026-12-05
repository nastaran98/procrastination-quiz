import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/server/db";
import { guard, invalidRequest, parseBody } from "@/lib/server/http";
import { castleCookie, castleSession, cookieOptions, newToken, playerData, tokenHash, unavailable } from "@/lib/server/castle";

export const runtime = "nodejs";
export async function GET() {
  if (!getDb()) return unavailable();
  try {
    const session = await castleSession();
    return NextResponse.json({ player: session ? playerData(session.player) : null }, { headers: { "Cache-Control": "no-store" } });
  } catch { return unavailable(); }
}
export async function POST(request: Request) {
  const blocked = guard(request, "castle-login", 20); if (blocked) return blocked;
  let data;
  try { data = await parseBody(request, z.object({ email: z.string().trim().toLowerCase().max(254).pipe(z.email()) }), 1000); } catch { return invalidRequest(); }
  const db = getDb(); if (!db) return unavailable();
  try {
    const player = await db.castlePlayer.upsert({ where: { email: data.email }, create: { email: data.email }, update: {} });
    const token = newToken();
    await db.castleSession.create({ data: { tokenHash: tokenHash(token), playerId: player.id, expiresAt: new Date(Date.now() + cookieOptions.maxAge * 1000) } });
    const response = NextResponse.json({ player: playerData(player) }, { headers: { "Cache-Control": "no-store" } });
    response.cookies.set(castleCookie, token, cookieOptions);
    return response;
  } catch { return unavailable(); }
}
