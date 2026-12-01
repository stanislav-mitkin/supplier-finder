import "server-only";
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { requireEnv } from "@/lib/env";
import * as schema from "./schema";

let db: ReturnType<typeof createDb> | undefined;

function createDb() {
  // HTTP driver: stateless, no connection pool to manage in serverless functions.
  return drizzle({ client: neon(requireEnv("DATABASE_URL")), schema });
}

export function getDb() {
  db ??= createDb();
  return db;
}
