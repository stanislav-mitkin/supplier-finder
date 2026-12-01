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
