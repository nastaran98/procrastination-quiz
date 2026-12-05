// @vitest-environment node
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { POST as login, GET as resume } from "@/app/api/castle/player/route";
import { POST as progress } from "@/app/api/castle/progress/route";
import { POST as visit } from "@/app/api/castle/visit/route";
import { GET as stats } from "@/app/api/castle/stats/route";
import { tokenHash } from "@/lib/server/castle";

const state = vi.hoisted(() => ({ db: null as unknown, cookies: new Map<string, string>() }));
vi.mock("@/lib/server/db", () => ({ getDb: () => state.db }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (name: string) => state.cookies.has(name) ? { value: state.cookies.get(name) } : undefined }) }));
const visitId = "00000000-0000-4000-8000-000000000001";
const browserId = "00000000-0000-4000-8000-000000000002";
const player = { id: "00000000-0000-4000-8000-000000000003", email: "player@example.com", completedLevel: 0, currentLevel: 1 };
const request = (path: string, data: unknown) => new Request(`http://localhost/api/castle/${path}`, { method: "POST", headers: { "Content-Type": "application/json", Origin: "http://localhost" }, body: JSON.stringify(data) });
function database() {
  const db = {
    castleSession: { findFirst: vi.fn().mockResolvedValue({ playerId: player.id, player }), create: vi.fn().mockResolvedValue({}) },
    castlePlayer: { upsert: vi.fn().mockResolvedValue(player), updateMany: vi.fn().mockResolvedValue({ count: 1 }), findUniqueOrThrow: vi.fn().mockResolvedValue({ ...player, completedLevel: 1, currentLevel: 2 }) },
    castleVisit: { findFirst: vi.fn().mockResolvedValue({ id: visitId, startedAt: null }), create: vi.fn().mockResolvedValue({ id: visitId }), update: vi.fn().mockResolvedValue({}) },
    $transaction: vi.fn(),
  };
  db.$transaction.mockImplementation(callback => callback(db));
  state.db = db;
  state.cookies.set("castle_session", "opaque-token");
  state.cookies.set("castle_browser", browserId);
  return db;
}
beforeEach(() => { state.db = null; state.cookies.clear(); });
afterEach(() => vi.unstubAllEnvs());

describe("castle player persistence and access", () => {
  it("requires database storage instead of silently losing progress", async () => {
    expect((await login(request("player", { email: player.email }))).status).toBe(503);
    expect((await visit(request("visit", {}))).status).toBe(503);
    expect((await resume()).status).toBe(503);
  });
  it("normalizes email and issues a private opaque session", async () => {
    const db = database();
    const response = await login(request("player", { email: " Player@Example.COM " }));
    expect(response.status).toBe(200);
    expect(db.castlePlayer.upsert).toHaveBeenCalledWith(expect.objectContaining({ where: { email: player.email }, update: {} }));
    expect(response.headers.get("set-cookie")).toMatch(/castle_session=.*HttpOnly.*SameSite=lax/i);
    const hash = db.castleSession.create.mock.calls[0][0].data.tokenHash;
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(response.headers.get("set-cookie")).not.toContain(hash);
    expect(await response.json()).toMatchObject({ player: { completedLevel: 0, unlockedLevel: 1 } });
  });
  it("rejects malformed email and out-of-range levels", async () => {
    const db = database();
    expect((await login(request("player", { email: "invalid" }))).status).toBe(400);
    for (const level of [0, 11, 1.5]) expect((await progress(request("progress", { action: "complete", level, visitId }))).status).toBe(400);
    expect(db.$transaction).not.toHaveBeenCalled();
  });
  it("resumes through the session hash without exposing a player ID", async () => {
    const db = database();
    const response = await resume();
    expect(db.castleSession.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { tokenHash: tokenHash("opaque-token"), expiresAt: { gt: expect.any(Date) } } }));
    expect(await response.json()).toEqual({ player: { email: player.email, completedLevel: 0, currentLevel: 1, unlockedLevel: 1 } });
  });
  it("rejects progress without a session or matching browser visit", async () => {
    const db = database();
    state.cookies.delete("castle_session");
    expect((await progress(request("progress", { action: "start", level: 1, visitId }))).status).toBe(401);
    state.cookies.set("castle_session", "opaque-token");
    db.castleVisit.findFirst.mockResolvedValue(null);
    expect((await progress(request("progress", { action: "start", level: 1, visitId }))).status).toBe(409);
    expect(db.castlePlayer.updateMany).not.toHaveBeenCalled();
  });
  it("refuses locked levels for both starts and completion", async () => {
    const db = database();
    db.castlePlayer.updateMany.mockResolvedValue({ count: 0 });
    for (const action of ["start", "complete"]) expect((await progress(request("progress", { action, level: 5, visitId }))).status).toBe(409);
    expect(db.castlePlayer.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ completedLevel: { gte: 4 } }) }));
    expect(db.castleVisit.update).not.toHaveBeenCalled();
  });
  it("links a play visit to the player and advances completion conditionally", async () => {
    const db = database();
    const response = await progress(request("progress", { action: "complete", level: 1, visitId }));
    expect(response.status).toBe(200);
    expect(db.castlePlayer.updateMany).toHaveBeenLastCalledWith({ where: { id: player.id, completedLevel: 0 }, data: { completedLevel: 1, currentLevel: 2 } });
    expect(db.castleVisit.update).toHaveBeenCalledWith({ where: { id: visitId }, data: { playerId: player.id, startedAt: expect.any(Date) } });
    expect(await response.json()).toMatchObject({ player: { completedLevel: 1, unlockedLevel: 2 } });
  });
  it("records repeat page views with the same anonymous browser ID", async () => {
    const db = database();
    await visit(request("visit", {})); await visit(request("visit", {}));
    expect(db.castleVisit.create).toHaveBeenCalledTimes(2);
    expect(db.castleVisit.create).toHaveBeenLastCalledWith({ data: { browserId } });
    expect(db.castleVisit.update).not.toHaveBeenCalled();
  });
  it("keeps email analytics behind the private secret", async () => {
    vi.stubEnv("ANALYTICS_SECRET", "private-castle-secret");
    expect((await stats(new Request("http://localhost/api/castle/stats"))).status).toBe(401);
  });
  it("reports separate page views, browsers, plays, and paginated player levels", async () => {
    vi.stubEnv("ANALYTICS_SECRET", "private-castle-secret");
    const findMany = vi.fn().mockResolvedValue([{ email: player.email, currentLevel: 3, completedLevel: 2 }]);
    state.db = {
      castleVisit: { count: vi.fn().mockResolvedValueOnce(12).mockResolvedValueOnce(5) },
      castlePlayer: { count: vi.fn().mockResolvedValue(3), findMany },
      $queryRaw: vi.fn().mockResolvedValue([{ count: BigInt(7) }]),
    };
    const response = await stats(new Request("http://localhost/api/castle/stats?page=2", { headers: { Authorization: "Bearer private-castle-secret" } }));
    expect(await response.json()).toMatchObject({ pageViews: 12, uniqueBrowsers: 7, playVisits: 5, registeredPlayers: 3, page: 2, playerProgress: [{ email: player.email, currentLevel: 3, completedLevel: 2 }] });
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ skip: 100, take: 100 }));
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
  it("allows retrying a saved completion without resetting progress", async () => {
    const db = database();
    db.castlePlayer.updateMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });
    db.castlePlayer.findUniqueOrThrow.mockResolvedValue({ ...player, completedLevel: 4, currentLevel: 5 });
    const response = await progress(request("progress", { action: "complete", level: 1, visitId }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ player: { completedLevel: 4, currentLevel: 5, unlockedLevel: 5 } });
    expect(db.castlePlayer.updateMany.mock.calls[0][0].where.OR).toContainEqual({ completedLevel: { gte: 1 } });
  });
});
