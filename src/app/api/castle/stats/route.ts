import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/server/db";
import { unavailable } from "@/lib/server/castle";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const secret = process.env.ANALYTICS_SECRET;
  const provided = request.headers.get("authorization")?.replace(/^Bearer /, "") || "";
  if (!secret || Buffer.byteLength(provided) !== Buffer.byteLength(secret) || !timingSafeEqual(Buffer.from(provided), Buffer.from(secret))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = getDb(); if (!db) return unavailable();
  const page = Math.max(1, Math.min(100000, Number(new URL(request.url).searchParams.get("page")) || 1));
  try {
    const [pageViews, browsers, playVisits, players, playerProgress] = await Promise.all([
      db.castleVisit.count(), db.$queryRaw<{ count: bigint }[]>`SELECT COUNT(DISTINCT "browserId") AS count FROM "CastleVisit"`,
      db.castleVisit.count({ where: { startedAt: { not: null } } }), db.castlePlayer.count(),
      db.castlePlayer.findMany({ orderBy: [{ lastPlayedAt: "desc" }, { id: "asc" }], skip: (Math.floor(page) - 1) * 100, take: 100, select: { email: true, currentLevel: true, completedLevel: true, createdAt: true, lastPlayedAt: true, _count: { select: { visits: true } } } }),
    ]);
    return NextResponse.json({ pageViews, uniqueBrowsers: Number(browsers[0].count), playVisits, registeredPlayers: players, page: Math.floor(page), pageSize: 100, playerProgress }, { headers: { "Cache-Control": "no-store" } });
  } catch { return unavailable(); }
}
