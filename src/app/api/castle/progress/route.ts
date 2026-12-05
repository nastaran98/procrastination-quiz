import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/server/db";
import { guard, invalidRequest, parseBody } from "@/lib/server/http";
import { browserCookie, castleSession, playerData, unavailable } from "@/lib/server/castle";

export const runtime = "nodejs";
export async function POST(request: Request) {
  const blocked = guard(request, "castle-progress", 120); if (blocked) return blocked;
  let data;
  try { data = await parseBody(request, z.object({ action: z.enum(["start", "complete"]), level: z.number().int().min(1).max(10), visitId: z.uuid() }), 1000); } catch { return invalidRequest(); }
  const db = getDb(); if (!db) return unavailable();
  try {
    const session = await castleSession();
    if (!session) return NextResponse.json({ error: "برای ادامه ایمیلت رو وارد کن." }, { status: 401 });
    const browserId = (await cookies()).get(browserCookie)?.value;
    const result = await db.$transaction(async tx => {
      const visit = await tx.castleVisit.findFirst({ where: { id: data.visitId, browserId: browserId || "00000000-0000-0000-0000-000000000000" } });
      if (!visit) return null;
      // Conditional writes enforce sequential unlocks even across simultaneous tabs.
      const updated = await tx.castlePlayer.updateMany({
        where: { id: session.playerId, completedLevel: { gte: data.level - 1 }, ...(data.action === "complete" ? { OR: [{ currentLevel: data.level }, { completedLevel: { gte: data.level } }] } : {}) },
        data: { lastPlayedAt: new Date(), ...(data.action === "start" ? { currentLevel: data.level } : {}) },
      });
      if (!updated.count) return null;
      if (data.action === "complete") await tx.castlePlayer.updateMany({ where: { id: session.playerId, completedLevel: data.level - 1 }, data: { completedLevel: data.level, currentLevel: Math.min(10, data.level + 1) } });
      await tx.castleVisit.update({ where: { id: visit.id }, data: { playerId: session.playerId, startedAt: visit.startedAt || new Date() } });
      return tx.castlePlayer.findUniqueOrThrow({ where: { id: session.playerId } });
    });
    if (!result) return NextResponse.json({ error: "اول مرحله‌ی قبلی رو تموم کن، یا صفحه رو دوباره باز کن." }, { status: 409 });
    return NextResponse.json({ player: playerData(result) }, { headers: { "Cache-Control": "no-store" } });
  } catch { return unavailable(); }
}
