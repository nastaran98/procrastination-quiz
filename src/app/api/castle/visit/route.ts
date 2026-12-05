import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/server/db";
import { guard } from "@/lib/server/http";
import { browserCookie, cookieOptions, unavailable } from "@/lib/server/castle";

export const runtime = "nodejs";
export async function POST(request: Request) {
  const blocked = guard(request, "castle-visit", 90); if (blocked) return blocked;
  const db = getDb(); if (!db) return unavailable();
  try {
    const saved = (await cookies()).get(browserCookie)?.value;
    const browserId = z.uuid().safeParse(saved).success ? saved! : randomUUID();
    const visit = await db.castleVisit.create({ data: { browserId } });
    const response = NextResponse.json({ visitId: visit.id }, { headers: { "Cache-Control": "no-store" } });
    response.cookies.set(browserCookie, browserId, cookieOptions);
    return response;
  } catch { return unavailable(); }
}
