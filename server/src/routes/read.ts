import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify"
import { permit } from "@scamgraph/domain"
import { z } from "zod"
import type { AppConfig } from "../config.ts"
import type { DbConnection } from "../db/connection.ts"
import {
  SESSION_COOKIE_NAME,
  authenticateSession,
  checkOriginAndJson,
  verifyCsrfToken,
  type AuthenticatedSession,
} from "../services/auth.ts"
import {
  filterReports,
  getPermittedReadState,
  searchReportsWithExactEntity,
} from "../services/readModel.ts"

const listReportsQuerySchema = z.object({
  q: z.string().max(120).optional(),
  status: z.string().max(60).optional(),
  clusterId: z.string().max(40).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
})

const searchReportsBodySchema = z.object({
  q: z.string().max(120).optional(),
  status: z.string().max(60).optional(),
  clusterId: z.string().max(40).optional(),
  account: z.string().max(80).optional(),
  phone: z.string().max(40).optional(),
  limit: z.number().int().min(1).max(200).default(50),
})

export function registerReadRoutes(
  app: FastifyInstance,
  deps: { db: DbConnection; config: AppConfig; clock: () => Date },
): void {
  const { db, config, clock } = deps

  const requireAuth = (
    request: FastifyRequest,
    reply: FastifyReply,
  ): AuthenticatedSession | null => {
    const sid = request.cookies?.[SESSION_COOKIE_NAME]
    const session = authenticateSession(db, sid, clock())
    if (!session) {
      reply.code(401).send({ error: "Chưa đăng nhập hoặc phiên hết hạn." })
      return null
    }
    return session
  }

  app.get("/api/v1/health", async () => ({
    ok: true,
    time: clock().toISOString(),
  }))

  app.get("/api/v1/bootstrap", async (request, reply) => {
    const session = requireAuth(request, reply)
    if (!session) return
    const accRow = db
      .prepare("SELECT version FROM accounts WHERE id = ?")
      .get(session.accountId) as { version: number } | undefined
    const state = getPermittedReadState(db, session.actor, clock())
    return reply.send({
      actor: { ...session.actor, version: accRow?.version ?? 1 },
      csrfToken: session.csrfToken,
      ...state,
    })
  })

  app.get("/api/v1/reports", async (request, reply) => {
    const session = requireAuth(request, reply)
    if (!session) return
    const parsed = listReportsQuerySchema.safeParse(request.query)
    if (!parsed.success) {
      return reply.code(400).send({ error: "Tham số truy vấn không hợp lệ." })
    }
    const state = getPermittedReadState(db, session.actor, clock())
    return reply.send(filterReports(state.reports, parsed.data))
  })

  app.post("/api/v1/reports/search", async (request, reply) => {
    const originErr = checkOriginAndJson(request, config.allowedOrigins)
    if (originErr) {
      return reply.code(403).send({ error: originErr })
    }
    const session = requireAuth(request, reply)
    if (!session) return
    if (!verifyCsrfToken(request, session)) {
      return reply.code(403).send({ error: "Mã CSRF không hợp lệ." })
    }
    const parsed = searchReportsBodySchema.safeParse(request.body)
    if (!parsed.success) {
      return reply.code(400).send({ error: "Nội dung tìm kiếm không hợp lệ." })
    }
    return reply.send(
      searchReportsWithExactEntity(db, session.actor, parsed.data),
    )
  })

  app.get("/api/v1/reports/:id", async (request, reply) => {
    const session = requireAuth(request, reply)
    if (!session) return
    const { id } = request.params as { id: string }
    const state = getPermittedReadState(db, session.actor, clock())
    const found = state.reports.find((r) => r.id === id)
    if (!found) {
      return reply.code(404).send({ error: "Không tìm thấy phản ánh." })
    }
    return reply.send({ item: found })
  })

  app.get("/api/v1/cases", async (request, reply) => {
    const session = requireAuth(request, reply)
    if (!session) return
    const state = getPermittedReadState(db, session.actor, clock())
    return reply.send({ items: state.cases })
  })

  app.get("/api/v1/cases/:id", async (request, reply) => {
    const session = requireAuth(request, reply)
    if (!session) return
    const { id } = request.params as { id: string }
    const state = getPermittedReadState(db, session.actor, clock())
    const found = state.cases.find((c) => c.id === id)
    if (!found) {
      return reply.code(404).send({ error: "Không tìm thấy hồ sơ." })
    }
    return reply.send({ item: found })
  })

  app.get("/api/v1/clusters", async (request, reply) => {
    const session = requireAuth(request, reply)
    if (!session) return
    const state = getPermittedReadState(db, session.actor, clock())
    return reply.send({ items: state.clusters })
  })

  app.get("/api/v1/alerts", async (request, reply) => {
    const session = requireAuth(request, reply)
    if (!session) return
    const state = getPermittedReadState(db, session.actor, clock())
    return reply.send({ items: state.alerts })
  })

  app.get("/api/v1/logs", async (request, reply) => {
    const session = requireAuth(request, reply)
    if (!session) return
    if (!permit(session.actor, "logs.read")) {
      return reply
        .code(403)
        .send({ error: "Bạn không có quyền xem nhật ký hệ thống." })
    }
    const state = getPermittedReadState(db, session.actor, clock())
    return reply.send({ items: state.logs })
  })
}
