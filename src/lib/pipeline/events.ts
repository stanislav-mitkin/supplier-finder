import type { SearchRunStatus } from "@/lib/db/schema";
import type { SupplierProfile } from "@/lib/profile/types";
import type { SourceType } from "./domains";
import type { UsageReport } from "./usage";
import type { Assessment } from "@/lib/ranking/assessment";

export type Stage = "expanding" | "searching" | "fetching" | "extracting" | "assessing" | "done";

export interface CandidateInfo {
  domain: string;
  url: string;
  sourceType: SourceType;
  cached: boolean;
}

/** NDJSON events streamed from POST /api/search to the browser. */
export type SearchEvent =
  | { type: "run"; runId: string | null }
  | {
      type: "snapshot";
      source: "cache" | "seed";
      reason: "recent" | "fallback" | "limited";
      completedAt: string;
    }
  | { type: "stage"; stage: Stage }
  | { type: "phrasings"; phrasings: string[]; usedFallback: boolean }
  | { type: "candidates"; candidates: CandidateInfo[] }
  | { type: "supplier"; profile: SupplierProfile; cached: boolean }
  | { type: "unavailable"; domain: string; url: string; reason: "no_data" | "empty" | "extraction_failed" }
  | { type: "warning"; message: string }
  | { type: "usage"; usage: UsageReport }
  | { type: "assessment"; assessments: Record<string, Assessment> }
  | { type: "done"; status: SearchRunStatus; suppliers: number; durationMs: number }
  | { type: "error"; code: "config" | "provider" | "no_results" | "internal" | "limited"; message: string; retryAfterSec?: number };

export interface TraceEntry {
  at: number;
  kind: "stage" | "warning" | "error" | "rejected" | "fetch_failure" | "usage";
  data: unknown;
}
