import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify"
import type { IntakePayload, Operation } from "@scamgraph/domain"
import type { AppConfig } from "../config.ts"
import type { DbConnection } from "../db/connection.ts"
import {
  intakeReportRequestSchema,
  operationRequestSchema,
  resetRequestSchema,
  revealRequestSchema,
} from "../schemas/operations.ts"
import {
  SESSION_COOKIE_NAME,
  authenticateSession,
  checkOriginAndJson,
  verifyCsrfToken,
  type AuthenticatedSession,
} from "../services/auth.ts"
import {
  HttpOperationError,
  createIntakeReport,
  executeOperation,
  resetDemoData,
  revealReportField,
} from "../services/writeModel.ts"

export function registerWriteRoutes(
  app: FastifyInstance,
  deps: { db: DbConnection; config: AppConfig; clock: () => Date },
): void {
  const { db, config, clock } = deps

  const requireVerifiedWriteSession = (
    request: FastifyRequest,
    reply: FastifyReply,
  ): AuthenticatedSession | null => {
    const originErr = checkOriginAndJson(request, config.allowedOrigins)
    if (originErr) {
      reply.code(403).send({ error: originErr })
      return null
    }
    const sid = request.cookies?.[SESSION_COOKIE_NAME]
    const session = authenticateSession(db, sid, clock())
    if (!session) {
      reply.code(401).send({ error: "Chưa đăng nhập hoặc phiên hết hạn." })
      return null
    }
    if (!verifyCsrfToken(request, session)) {
      reply.code(403).send({ error: "Mã CSRF không hợp lệ." })
      return null
    }
    return session
  }

  const handleWriteError = (err: unknown, reply: FastifyReply) => {
    if (err instanceof HttpOperationError) {
      return reply.code(err.statusCode).send({ error: err.message })
    }
    throw err
  }

  app.post("/api/v1/operations", async (request, reply) => {
    const session = requireVerifiedWriteSession(request, reply)
    if (!session) return

    const parsed = operationRequestSchema.safeParse(request.body)
    if (!parsed.success) {
      return reply.code(400).send({ error: "Dữ liệu lệnh thao tác không hợp lệ." })
    }

    try {
      const result = executeOperation(
        db,
        session.actor,
        parsed.data.op as Operation,
        parsed.data.expectedVersions,
        clock(),
      )
      return reply.send(result)
    } catch (err) {
      return handleWriteError(err, reply)
    }
  })

  app.post("/api/v1/reports", async (request, reply) => {
    const session = requireVerifiedWriteSession(request, reply)
    if (!session) return

    const parsed = intakeReportRequestSchema.safeParse(request.body)
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ error: "Dữ liệu phản ánh tiếp nhận không hợp lệ." })
    }

    try {
      const result = createIntakeReport(
        db,
        session.actor,
        parsed.data as IntakePayload,
        clock(),
      )
      return reply.code(201).send(result)
    } catch (err) {
      return handleWriteError(err, reply)
    }
  })

  app.post(
    "/api/v1/reports/:id/reveal",
    {
      config: {
        rateLimit: {
          max: 30,
          timeWindow: "1 minute",
        },
      },
    },
    async (request, reply) => {
      const session = requireVerifiedWriteSession(request, reply)
      if (!session) return

      const parsed = revealRequestSchema.safeParse(request.body)
      if (!parsed.success) {
        return reply
          .code(400)
          .send({ error: "Yêu cầu mở khóa thông tin không hợp lệ." })
      }

      const { id } = request.params as { id: string }
      try {
        const result = revealReportField(
          db,
          session.actor,
          id,
          parsed.data.field,
          parsed.data.label,
          clock(),
        )
        return reply.send(result)
      } catch (err) {
        return handleWriteError(err, reply)
      }
    },
  )

  app.post("/api/v1/admin/reset", async (request, reply) => {
    const session = requireVerifiedWriteSession(request, reply)
    if (!session) return

    const parsed = resetRequestSchema.safeParse(request.body)
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ error: "Cần xác nhận đặt lại dữ liệu thử nghiệm." })
    }

    try {
      const result = resetDemoData(db, session.actor, clock(), config)
      return reply.send(result)
    } catch (err) {
      return handleWriteError(err, reply)
    }
  })

  app.get("/api/v1/events/sync", async (request, reply) => {
    const sid = request.cookies?.[SESSION_COOKIE_NAME]
    const session = authenticateSession(db, sid, clock())
    if (!session) {
      return reply.code(401).send({ error: "Chưa đăng nhập hoặc phiên hết hạn." })
    }
    const { since } = request.query as { since?: string }
    const row = db
      .prepare(
        "SELECT COALESCE(MAX(seq), 0) AS latestSeq, COALESCE(MAX(time), '') AS latestTime FROM logs WHERE unit_id = ? OR unit_id IS NULL",
      )
      .get(session.actor.unitId) as { latestSeq: number; latestTime: string }
    const hasChanges = Boolean(
      since && row.latestTime && row.latestTime > since,
    )
    return reply.send({
      latestSeq: row.latestSeq,
      latestTime: row.latestTime,
      hasChanges,
    })
  })
}
