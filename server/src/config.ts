import { z } from "zod"

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  HOST: z.string().trim().min(1).default("127.0.0.1"),
  DATABASE_PATH: z.string().trim().min(1).default("./data/scamgraph.sqlite"),
  SESSION_SECRET: z
    .string()
    .min(16)
    .default("dev-only-session-secret-change-me"),
  SESSION_TTL_HOURS: z.coerce.number().positive().max(168).default(8),
  COOKIE_SECURE: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  ALLOWED_ORIGINS: z
    .string()
    .default("http://localhost:8443,http://127.0.0.1:8443"),
  DEMO_SEED_NOW: z.string().default("2026-12-10T03:00:00.000Z"),
  DEMO_DEFAULT_PASSWORD: z.string().min(6).default("scamgraph-demo-only"),
})

export type AppConfig = {
  nodeEnv: "development" | "test" | "production"
  port: number
  host: string
  databasePath: string
  sessionSecret: string
  sessionTtlHours: number
  cookieSecure: boolean
  allowedOrigins: string[]
  demoSeedNow: string
  demoDefaultPassword: string
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.parse(env)
  const allowedOrigins = parsed.ALLOWED_ORIGINS.split(",")
    .map((s) => s.trim())
    .filter(Boolean)
  if (!allowedOrigins.length || allowedOrigins.includes("*")) {
    throw Error("ALLOWED_ORIGINS không hợp lệ và không được dùng '*'.")
  }
  return {
    nodeEnv: parsed.NODE_ENV,
    port: parsed.PORT,
    host: parsed.HOST,
    databasePath: parsed.DATABASE_PATH,
    sessionSecret: parsed.SESSION_SECRET,
    sessionTtlHours: parsed.SESSION_TTL_HOURS,
    cookieSecure: parsed.COOKIE_SECURE,
    allowedOrigins,
    demoSeedNow: parsed.DEMO_SEED_NOW,
    demoDefaultPassword: parsed.DEMO_DEFAULT_PASSWORD,
  }
}
