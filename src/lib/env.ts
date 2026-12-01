import "server-only";
import { z } from "zod";

// Server-side configuration. Never import this module from client components:
// it reads API keys that must not reach the browser.
const envSchema = z.object({
  LLM_PROVIDER: z.enum(["openai", "anthropic"]).default("openai"),
  LLM_MODEL_FAST: z.string().min(1).default("gpt-5.4-mini"),
  LLM_MODEL_EXTRACT: z.string().min(1).default("gpt-5.5"),
  OPENAI_API_KEY: z.string().optional(),
  ANTHROPIC_API_KEY: z.string().optional(),

  SEARCH_PROVIDER: z.enum(["tavily", "serper", "yandex"]).default("tavily"),
  TAVILY_API_KEY: z.string().optional(),
  SERPER_API_KEY: z.string().optional(),
  YANDEX_SEARCH_API_KEY: z.string().optional(),
  YANDEX_FOLDER_ID: z.string().optional(),

  DATABASE_URL: z.string().optional(),

  // Completed results are replayed for this long before a new search runs.
  SNAPSHOT_TTL_HOURS: z.coerce.number().positive().default(24),

  // Public demo protection.
  RATE_LIMIT_SEARCH_PER_HOUR: z.coerce.number().int().positive().default(5),
  RATE_LIMIT_RFQ_PER_HOUR: z.coerce.number().int().positive().default(10),
  DAILY_SEARCH_BUDGET: z.coerce.number().int().positive().default(100),
  DAILY_RFQ_BUDGET: z.coerce.number().int().positive().default(200),
  IP_HASH_SALT: z.string().default("supplier-finder"),

  // Optional prices for the per-search cost estimate (USD).
  LLM_PRICE_FAST_IN_PER_1M_USD: z.coerce.number().nonnegative().optional(),
  LLM_PRICE_FAST_OUT_PER_1M_USD: z.coerce.number().nonnegative().optional(),
  LLM_PRICE_EXTRACT_IN_PER_1M_USD: z.coerce.number().nonnegative().optional(),
  LLM_PRICE_EXTRACT_OUT_PER_1M_USD: z.coerce.number().nonnegative().optional(),
  SEARCH_PRICE_PER_CALL_USD: z.coerce.number().nonnegative().optional(),
  EXTRACT_PRICE_PER_CALL_USD: z.coerce.number().nonnegative().optional(),
  USD_RUB_RATE: z.coerce.number().positive().optional(),
});

export type Env = z.infer<typeof envSchema>;

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

let cached: Env | undefined;

export function getEnv(): Env {
  if (!cached) {
    // Empty strings from .env files are treated as "not set".
    const raw = Object.fromEntries(
      Object.entries(process.env).filter(([, v]) => v !== undefined && v !== ""),
    );
    cached = envSchema.parse(raw);
  }
  return cached;
}

/** Returns a required secret or throws a ConfigError with an explicit name. */
export function requireEnv<K extends keyof Env>(key: K): NonNullable<Env[K]> {
  const value = getEnv()[key];
  if (value === undefined || value === null || value === "") {
    throw new ConfigError(`Missing required environment variable: ${String(key)}`);
  }
  return value as NonNullable<Env[K]>;
}
