import cookie from "@fastify/cookie"
import cors from "@fastify/cors"
import rateLimit from "@fastify/rate-limit"
import Fastify, { type FastifyInstance } from "fastify"
import type { AppConfig } from "./config.ts"
import type { DbConnection } from "./db/connection.ts"
import { registerAuthRoutes } from "./routes/auth.ts"
import { registerReadRoutes } from "./routes/read.ts"
import { registerWriteRoutes } from "./routes/write.ts"

export interface BuildAppOptions {
  db: DbConnection
  config: AppConfig
  clock?: () => Date
  logger?: boolean | { stream?: NodeJS.WritableStream; level?: string }
}

export async function buildApp(
  options: BuildAppOptions,
): Promise<FastifyInstance> {
  const { db, config, clock = () => new Date(), logger = false } = options

  const app = Fastify({
    logger: logger
      ? {
          ...(typeof logger === "object" ? logger : {}),
          redact: {
            paths: [
              "req.headers.cookie",
              "req.headers.authorization",
              "req.body.password",
              "req.body.account",
              "req.body.phone",
              "req.body.senderName",
              "req.body.senderContact",
            ],
            censor: "[REDACTED]",
          },
          serializers: {
            req(request) {
              return {
                method: request.method,
                url: request.url.split("?")[0],
              }
            },
          },
        }
      : false,
  })

  await app.register(cookie)
  await app.register(cors, {
    origin: (origin, cb) => {
      if (!origin) return cb(null, false)
      if (config.allowedOrigins.includes(origin)) return cb(null, true)
      return cb(null, false)
    },
    credentials: true,
    methods: ["GET", "POST", "OPTIONS"],
    allowedHeaders: ["Content-Type", "X-CSRF-Token"],
  })
  await app.register(rateLimit, {
    global: true,
    max: 120,
    timeWindow: "1 minute",
  })

  app.addHook("onSend", async (request, reply, payload) => {
    reply.header("X-Content-Type-Options", "nosniff")
    reply.header("X-Frame-Options", "DENY")
    reply.header("Referrer-Policy", "no-referrer")
    if (request.url.startsWith("/api/")) {
      reply.header("Cache-Control", "no-store")
    }
    return payload
  })

  app.setErrorHandler((error, _request, reply) => {
    if (reply.sent) return
    const status =
      typeof (error as { statusCode?: unknown }).statusCode === "number"
        ? (error as { statusCode: number }).statusCode
        : 500
    if (status === 429) {
      return reply
        .code(429)
        .send({ error: "Quá nhiều yêu cầu, vui lòng thử lại sau." })
    }
    if (status >= 400 && status < 500) {
      return reply.code(status).send({ error: "Yêu cầu không hợp lệ." })
    }
    return reply.code(500).send({ error: "Đã xảy ra lỗi hệ thống." })
  })

  registerAuthRoutes(app, { db, config, clock })
  registerReadRoutes(app, { db, config, clock })
  registerWriteRoutes(app, { db, config, clock })

  return app
}
