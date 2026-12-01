import { describe, expect, it } from "vitest";
import { clientIp, decide, hashIp, ipRetryAfterSec, limitMessage, secondsToUtcMidnight, slidingCount } from "./limits";

const config = { perHour: 5, perDay: 100 };
const at = (iso: string) => new Date(iso);

describe("limits", () => {
  it("weights the previous hour by the remaining part of the window", () => {
    expect(slidingCount(2, 4, at("2026-12-01T10:15:00Z"))).toBe(5);
    expect(slidingCount(2, 4, at("2026-12-01T10:45:00Z"))).toBe(3);
  });

  it("allows within limits and rejects the sixth search in a rolling hour", () => {
    const now = at("2026-12-01T10:30:00Z");
    expect(decide({ globalToday: 10, ipCurrent: 4, ipPrevious: 0 }, config, now)).toEqual({ ok: true });
    expect(decide({ globalToday: 10, ipCurrent: 5, ipPrevious: 0 }, config, now)).toMatchObject({ ok: false, scope: "ip" });
    expect(decide({ globalToday: 10, ipCurrent: 3, ipPrevious: 4 }, config, now)).toMatchObject({ ok: false, scope: "ip" });
  });

  it("checks the global budget before the per-IP limit", () => {
    const d = decide({ globalToday: 100, ipCurrent: 0, ipPrevious: 0 }, config, at("2026-12-01T22:00:00Z"));
    expect(d).toEqual({ ok: false, scope: "global", retryAfterSec: 7200 });
    expect(secondsToUtcMidnight(at("2026-12-01T23:59:00Z"))).toBe(60);
  });

  it("computes when the IP window frees up", () => {
    const now = at("2026-12-01T10:20:00Z");
    expect(ipRetryAfterSec(5, 0, 5, now)).toBe(40 * 60);
    // 3 now + 4 previous: need 4*(1-f) < 2 -> f > 0.5 -> 10 minutes from 10:20.
    expect(ipRetryAfterSec(3, 4, 5, now)).toBe(10 * 60);
  });

  it("hashes IPs with a salt and never returns the raw address", () => {
    const h = hashIp("203.0.113.7", "salt");
    expect(h).not.toContain("203.0.113.7");
    expect(h).toHaveLength(32);
    expect(hashIp("203.0.113.7", "other")).not.toBe(h);
  });

  it("takes the first forwarded address", () => {
    expect(clientIp(new Headers({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" }))).toBe("203.0.113.7");
    expect(clientIp(new Headers())).toBe("unknown");
  });

  it("formats user messages", () => {
    expect(limitMessage({ ok: false, scope: "ip", retryAfterSec: 600 }, "search")).toBe("Лимит новых поисков с вашего адреса исчерпан. Попробуйте через 10 мин.");
    expect(limitMessage({ ok: false, scope: "global", retryAfterSec: 7200 }, "rfq")).toContain("через 2 ч");
  });
});
