import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { usageCounters } from "@/lib/db/schema";
import { getEnv } from "@/lib/env";
import { dayBucket, decide, hashIp, hourBucket, type LimitDecision, type LimitKind } from "./limits";

const HOUR_MS = 3600_000;

async function readCount(key: string, windowStart: Date): Promise<number> {
  const [row] = await getDb()
    .select({ count: usageCounters.count })
    .from(usageCounters)
    .where(and(eq(usageCounters.key, key), eq(usageCounters.windowStart, windowStart)));
  return row?.count ?? 0;
}

async function increment(key: string, windowStart: Date): Promise<void> {
  await getDb()
    .insert(usageCounters)
    .values({ key, windowStart, count: 1 })
    .onConflictDoUpdate({
      target: [usageCounters.key, usageCounters.windowStart],
      set: { count: sql`${usageCounters.count} + 1` },
    });
}

/**
 * Checks the global daily budget and the per-IP rolling hour, and records
 * the operation when allowed. Counters are bumped before the paid work
 * starts and are never rolled back: an aborted search still costs money.
 */
export async function checkAndConsume(kind: LimitKind, ip: string, now: Date = new Date()): Promise<LimitDecision> {
  const env = getEnv();
  const config =
    kind === "search"
      ? { perHour: env.RATE_LIMIT_SEARCH_PER_HOUR, perDay: env.DAILY_SEARCH_BUDGET }
      : { perHour: env.RATE_LIMIT_RFQ_PER_HOUR, perDay: env.DAILY_RFQ_BUDGET };
  const globalKey = `global:${kind}`;
  const ipKey = `ip:${hashIp(ip, env.IP_HASH_SALT)}:${kind}`;
  const hour = hourBucket(now);
  const prevHour = new Date(hour.getTime() - HOUR_MS);
  const day = dayBucket(now);

  const [globalToday, ipCurrent, ipPrevious] = await Promise.all([
    readCount(globalKey, day),
    readCount(ipKey, hour),
    readCount(ipKey, prevHour),
  ]);
  const decision = decide({ globalToday, ipCurrent, ipPrevious }, config, now);
  if (decision.ok) await Promise.all([increment(globalKey, day), increment(ipKey, hour)]);
  return decision;
}
