import { describe, expect, it, vi } from "vitest";
import type { SearchEvent } from "@/lib/pipeline/events";
import type { SupplierProfile } from "@/lib/profile/types";
import { serveSearch, type ServeDeps } from "./serve";
import { isFresh, replaySnapshot, SnapshotRecorder, type Snapshot } from "./snapshot";

const query = { category: "моцарелла", region: "Казань" };
const profile = { domain: "a.ru", name: "A" } as SupplierProfile;

/** Events of a live run that ends with the given status. */
function liveRun(status: "completed" | "partial" | "failed"): SearchEvent[] {
  return [
    { type: "run", runId: "run-1" },
    { type: "stage", stage: "expanding" },
    { type: "phrasings", phrasings: ["моцарелла оптом Казань"], usedFallback: false },
    { type: "supplier", profile, cached: false },
    { type: "unavailable", domain: "b.ru", url: "https://b.ru/", reason: "no_data" },
    { type: "assessment", assessments: { "a.ru": { relevance: "high", reasons: [], risks: [] } } },
    { type: "stage", stage: "done" },
    { type: "done", status, suppliers: 1, durationMs: 30_000 },
  ];
}

const snapshot: Snapshot = {
  version: 1,
  query,
  normalizedKey: "моцарелла|казань",
  completedAt: "2026-12-01T10:00:00.000Z",
  events: liveRun("completed").filter((e) => ["phrasings", "supplier", "unavailable", "assessment"].includes(e.type)),
};

function deps(overrides: Partial<ServeDeps> = {}): ServeDeps {
  return {
    snapshotTtlMs: 24 * 3600_000,
    findSnapshot: vi.fn(async () => null),
    run: vi.fn(async (emit) => liveRun("completed").forEach(emit)),
    saveSnapshot: vi.fn(async () => {}),
    ...overrides,
  };
}

async function serve(d: ServeDeps, fresh = false) {
  const events: SearchEvent[] = [];
  await serveSearch(query, { fresh }, d, (e) => events.push(e));
  return events;
}

describe("SnapshotRecorder", () => {
  it("builds a snapshot only for completed runs and keeps result events", () => {
    const ok = new SnapshotRecorder();
    liveRun("completed").forEach((e) => ok.capture(e));
    const built = ok.build(query, "k", new Date("2026-12-01T10:00:00Z"))!;
    expect(built.events.map((e) => e.type)).toEqual(["phrasings", "supplier", "unavailable", "assessment"]);
    expect(ok.runId).toBe("run-1");

    const partial = new SnapshotRecorder();
    liveRun("partial").forEach((e) => partial.capture(e));
    expect(partial.build(query, "k")).toBeNull();
  });

  it("checks freshness against the TTL", () => {
    expect(isFresh(snapshot, 3600_000, new Date("2026-12-01T10:30:00Z"))).toBe(true);
    expect(isFresh(snapshot, 3600_000, new Date("2026-12-01T12:00:00Z"))).toBe(false);
  });

  it("replays stored events with a marker and a completed done", () => {
    const events: SearchEvent[] = [];
    replaySnapshot(snapshot, "cache", "recent", (e) => events.push(e));
    expect(events[0]).toEqual({ type: "snapshot", source: "cache", reason: "recent", completedAt: snapshot.completedAt });
    expect(events.slice(1, -2)).toEqual(snapshot.events);
    expect(events.at(-1)).toEqual({ type: "done", status: "completed", suppliers: 1, durationMs: 0 });
  });
});

describe("serveSearch", () => {
  it("replays a recent snapshot without running the pipeline", async () => {
    const d = deps({ findSnapshot: vi.fn(async () => ({ snapshot, source: "cache" as const })) });
    const events = await serve(d);
    expect(d.run).not.toHaveBeenCalled();
    expect(d.findSnapshot).toHaveBeenCalledWith("моцарелла|казань", 24 * 3600_000);
    expect(events[0]).toMatchObject({ type: "snapshot", reason: "recent" });
  });

  it("runs the pipeline with fresh=true and saves the new snapshot", async () => {
    const d = deps({ findSnapshot: vi.fn(async () => ({ snapshot, source: "cache" as const })) });
    const events = await serve(d, true);
    expect(d.findSnapshot).not.toHaveBeenCalled();
    expect(d.run).toHaveBeenCalledOnce();
    expect(d.saveSnapshot).toHaveBeenCalledWith("run-1", expect.objectContaining({ normalizedKey: "моцарелла|казань" }));
    expect(events.some((e) => e.type === "snapshot")).toBe(false);
  });

  it("does not save partial runs", async () => {
    const d = deps({ run: vi.fn(async (emit) => liveRun("partial").forEach(emit)) });
    await serve(d);
    expect(d.saveSnapshot).not.toHaveBeenCalled();
  });

  it("runs the pipeline when the snapshot lookup fails", async () => {
    const d = deps({ findSnapshot: vi.fn(async () => { throw new Error("db down"); }) });
    const events = await serve(d);
    expect(d.run).toHaveBeenCalledOnce();
    expect(events.at(-1)).toMatchObject({ type: "done", status: "completed" });
  });

  it("does not consume limits when replaying", async () => {
    const consume = vi.fn(async () => ({ ok: true as const }));
    await serve(deps({ consume, findSnapshot: vi.fn(async () => ({ snapshot, source: "cache" as const })) }));
    expect(consume).not.toHaveBeenCalled();
  });

  it("serves an old snapshot when limited, otherwise a limited error", async () => {
    const consume = vi.fn(async () => ({ ok: false as const, scope: "ip" as const, retryAfterSec: 600 }));
    const findSnapshot = vi.fn(async (_k: string, maxAge: number | null) => (maxAge === null ? { snapshot, source: "seed" as const } : null));
    const d = deps({ consume, findSnapshot });
    const events = await serve(d);
    expect(d.run).not.toHaveBeenCalled();
    expect(events[0]).toMatchObject({ type: "snapshot", reason: "limited", source: "seed" });

    const none = await serve(deps({ consume }));
    expect(none[0]).toMatchObject({ type: "error", code: "limited", retryAfterSec: 600 });
    expect(none.at(-1)).toMatchObject({ type: "done", status: "failed" });
  });

  it("allows the search when the limit check itself fails", async () => {
    const d = deps({ consume: vi.fn(async () => { throw new Error("db down"); }) });
    await serve(d);
    expect(d.run).toHaveBeenCalledOnce();
  });

  it("falls back to any saved result when providers fail with nothing shown", async () => {
    const failed: SearchEvent[] = [
      { type: "run", runId: "run-2" },
      { type: "error", code: "provider", message: "Поисковый провайдер недоступен" },
      { type: "done", status: "failed", suppliers: 0, durationMs: 1000 },
    ];
    const findSnapshot = vi.fn(async (_k: string, maxAge: number | null) => (maxAge === null ? { snapshot, source: "seed" as const } : null));
    const d = deps({ findSnapshot, run: vi.fn(async (emit) => failed.forEach(emit)) });
    const events = await serve(d);
    const marker = events.findIndex((e) => e.type === "snapshot");
    expect(marker).toBeGreaterThan(events.findIndex((e) => e.type === "error"));
    expect(events[marker]).toMatchObject({ reason: "fallback", source: "seed" });
    expect(d.saveSnapshot).not.toHaveBeenCalled();
  });

  it("keeps the original error when there is nothing to fall back to", async () => {
    const d = deps({
      run: vi.fn(async (emit) => {
        emit({ type: "error", code: "provider", message: "down" });
        emit({ type: "done", status: "failed", suppliers: 0, durationMs: 0 });
      }),
    });
    const events = await serve(d);
    expect(events.some((e) => e.type === "snapshot")).toBe(false);
    expect(events.at(-1)).toMatchObject({ type: "done", status: "failed" });
  });

  it("does not fall back for an honest empty result", async () => {
    const findSnapshot = vi.fn(async () => ({ snapshot, source: "seed" as const }));
    const d = deps({
      findSnapshot,
      run: vi.fn(async (emit) => {
        emit({ type: "error", code: "no_results", message: "ничего" });
        emit({ type: "done", status: "failed", suppliers: 0, durationMs: 0 });
      }),
    });
    const events = await serve(d, true);
    expect(events.some((e) => e.type === "snapshot")).toBe(false);
  });
});

describe("newest", () => {
  it("picks the more recent snapshot", async () => {
    const { newest } = await import("./seed");
    const older = { ...snapshot, completedAt: "2026-11-20T00:00:00.000Z" };
    expect(newest(older, snapshot)).toBe(snapshot);
    expect(newest(null, older)).toBe(older);
    expect(newest(null, null)).toBeNull();
  });
});
