import { SEED } from "../../../data/seed";
import type { Snapshot } from "./snapshot";

/** Seed snapshot shipped in the repository for a normalized query key. */
export function findSeedSnapshot(normalizedKey: string): Snapshot | null {
  return SEED[normalizedKey] ?? null;
}

/** Newer of two snapshots (either may be missing). */
export function newest(a: Snapshot | null, b: Snapshot | null): Snapshot | null {
  if (!a) return b;
  if (!b) return a;
  return a.completedAt >= b.completedAt ? a : b;
}
