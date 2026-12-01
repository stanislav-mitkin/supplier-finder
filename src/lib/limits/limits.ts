import { createHash } from "node:crypto";

export type LimitKind = "search" | "rfq";

export interface LimitConfig {
  perHour: number;
  perDay: number;
}

export type LimitDecision =
  | { ok: true }
  | { ok: false; scope: "ip" | "global"; retryAfterSec: number };

const HOUR_MS = 3600_000;
const DAY_MS = 24 * HOUR_MS;

export function hourBucket(now: Date): Date {
  return new Date(Math.floor(now.getTime() / HOUR_MS) * HOUR_MS);
}

export function dayBucket(now: Date): Date {
  return new Date(Math.floor(now.getTime() / DAY_MS) * DAY_MS);
}

export function hashIp(ip: string, salt: string): string {
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex").slice(0, 32);
}

/** First address from proxy headers; "unknown" when absent. */
export function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || headers.get("x-real-ip")?.trim() || "unknown";
}

/**
 * Sliding-window estimate from two hourly buckets: the previous hour is
 * weighted by the part of it still inside the rolling window.
 */
export function slidingCount(current: number, previous: number, now: Date): number {
  const elapsed = (now.getTime() - hourBucket(now).getTime()) / HOUR_MS;
  return current + previous * (1 - elapsed);
}

/** Seconds until the sliding estimate drops below the limit. */
export function ipRetryAfterSec(current: number, previous: number, limit: number, now: Date): number {
  const toHourEnd = (hourBucket(now).getTime() + HOUR_MS - now.getTime()) / 1000;
  if (current >= limit) return Math.ceil(toHourEnd);
  // Need previous * (1 - f) < limit - current, i.e. f > 1 - (limit - current) / previous.
  const targetFraction = 1 - (limit - current) / previous;
  const elapsed = (now.getTime() - hourBucket(now).getTime()) / HOUR_MS;
  // Round to milliseconds first so float noise does not add a second.
  return Math.max(1, Math.ceil(Math.round((targetFraction - elapsed) * 3600_000) / 1000));
}

export function secondsToUtcMidnight(now: Date): number {
  return Math.ceil((dayBucket(now).getTime() + DAY_MS - now.getTime()) / 1000);
}

/** Global daily budget first, then the per-IP rolling hour. */
export function decide(
  counts: { globalToday: number; ipCurrent: number; ipPrevious: number },
  config: LimitConfig,
  now: Date,
): LimitDecision {
  if (counts.globalToday >= config.perDay) {
    return { ok: false, scope: "global", retryAfterSec: secondsToUtcMidnight(now) };
  }
  if (slidingCount(counts.ipCurrent, counts.ipPrevious, now) >= config.perHour) {
    return { ok: false, scope: "ip", retryAfterSec: ipRetryAfterSec(counts.ipCurrent, counts.ipPrevious, config.perHour, now) };
  }
  return { ok: true };
}

export function limitMessage(decision: Extract<LimitDecision, { ok: false }>, kind: LimitKind): string {
  const what = kind === "search" ? "новых поисков" : "черновиков КП";
  const minutes = Math.max(1, Math.round(decision.retryAfterSec / 60));
  const when = minutes >= 60 ? `через ${Math.round(minutes / 60)} ч` : `через ${minutes} мин`;
  return decision.scope === "global"
    ? `Дневной лимит ${what} демо-версии исчерпан. Новые запросы будут доступны ${when} (в полночь UTC).`
    : `Лимит ${what} с вашего адреса исчерпан. Попробуйте ${when}.`;
}
