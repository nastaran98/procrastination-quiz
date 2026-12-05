import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import type { CastlePlayer } from "@prisma/client";
import { getDb } from "@/lib/server/db";

export const castleCookie = "castle_session";
export const browserCookie = "castle_browser";
export const cookieOptions = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/", maxAge: 60 * 60 * 24 * 90 };
export const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");
export const newToken = () => randomBytes(32).toString("hex");
export const unavailable = () => NextResponse.json({ error: "ذخیره‌سازی در دسترس نیست. کمی بعد دوباره امتحان کن." }, { status: 503 });
export const playerData = (player: CastlePlayer) => ({ email: player.email, completedLevel: player.completedLevel, currentLevel: player.currentLevel, unlockedLevel: Math.min(10, player.completedLevel + 1) });
export async function castleSession() {
  const db = getDb();
  const token = (await cookies()).get(castleCookie)?.value;
  if (!db || !token) return null;
  return db.castleSession.findFirst({ where: { tokenHash: tokenHash(token), expiresAt: { gt: new Date() } }, include: { player: true } });
}
