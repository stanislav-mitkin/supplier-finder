import { integer, jsonb, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const searchRunStatus = ["running", "completed", "partial", "failed"] as const;
export type SearchRunStatus = (typeof searchRunStatus)[number];

export const searchRuns = pgTable("search_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  queryCategory: text("query_category").notNull(),
  queryRegion: text("query_region").notNull(),
  normalizedKey: text("normalized_key").notNull(),
  status: text("status", { enum: searchRunStatus }).notNull().default("running"),
  phrasings: jsonb("phrasings").$type<string[]>().notNull().default([]),
  // Processed candidates and per-stage trace (errors, skipped items, rejected fields).
  candidates: jsonb("candidates").$type<unknown[]>().notNull().default([]),
  trace: jsonb("trace").$type<unknown[]>().notNull().default([]),
  error: text("error"),
  // Snapshot of a completed run for instant replay (see lib/snapshots).
  result: jsonb("result"),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
});

export const supplierCache = pgTable("supplier_cache", {
  domain: text("domain").primaryKey(),
  profile: jsonb("profile").notNull(),
  sourceUrls: jsonb("source_urls").$type<string[]>().notNull().default([]),
  extractedAt: timestamp("extracted_at", { withTimezone: true }).notNull().defaultNow(),
});

// Rate-limit and budget counters: one row per key and time bucket.
// Keys: "global:<kind>" (daily buckets) and "ip:<salted hash>:<kind>" (hourly).
export const usageCounters = pgTable(
  "usage_counters",
  {
    key: text("key").notNull(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.key, t.windowStart] })],
);
