import type { FastifyInstance } from "fastify"
import type { StaffAccount } from "@scamgraph/domain"
import { z } from "zod"
import type { AppConfig } from "../config.ts"
import type { DbConnection } from "../db/connection.ts"
import {
  SESSION_COOKIE_NAME,
  appendAuthLog,
  authenticateSession,
  checkOriginAndJson,
  clearSessionCookie,
  createSession,
  revokeSession,
  setSessionCookie,
  verifyCsrfToken,
} from "../services/auth.ts"
import { verifyPassword } from "../services/password.ts"

const loginSchema = z.object({
  accountId: z.string().trim().min(1).max(80),
  password: z.string().min(1).max(200),
})

// Constant-time fallback hash used when accountId does not exist.
const DUMMY_HASH =
  "scrypt$N=16384,r=8,p=1,maxmem=33554432$00000000000000000000000000000000$00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000"

export function registerAuthRoutes(
  app: FastifyInstance,
  deps: { db: DbConnection; config: AppConfig; clock: () => Date },
): void {
  const { db, config, clock } = deps

  app.post(
    "/api/v1/auth/login",
    {
      config: {
        rateLimit: {
          max: 10,
          timeWindow: "1 minute",
        },
      },
    },
    async (request, reply) => {
      const originErr = checkOriginAndJson(request, config.allowedOrigins)
      if (originErr) {
        return reply.code(403).send({ error: originErr })
      }

      const parsed = loginSchema.safeParse(request.body)
      if (!parsed.success) {
        return reply
          .code(400)
          .send({ error: "Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu." })
      }

      const now = clock()
      const row = db
        .prepare(
          "SELECT id, active, password_hash, data_json, version FROM accounts WHERE id = ?",
        )
        .get(parsed.data.accountId) as
        | {
            id: string
            active: number
            password_hash: string
            data_json: string
            version: number
          }
        | undefined

      if (!row) {
        await verifyPassword(parsed.data.password, DUMMY_HASH)
        appendAuthLog(
          db,
          {
            category: "Quản trị",
            user: "anonymous",
            role: "",
            action: "Đăng nhập thất bại",
            target: "unknown",
            result: "Bị từ chối",
          },
          now,
        )
        return reply
          .code(401)
          .send({ error: "Tên đăng nhập hoặc mật khẩu không đúng." })
      }

      const passwordValid = await verifyPassword(
        parsed.data.password,
        row.password_hash,
      )
      const actor = JSON.parse(row.data_json) as StaffAccount

      if (!passwordValid) {
        appendAuthLog(
          db,
          {
            unitId: actor.unitId,
            category: "Quản trị",
            user: actor.id,
            role: actor.role,
            action: "Đăng nhập thất bại",
            target: actor.id,
            result: "Bị từ chối",
          },
          now,
        )
        return reply
          .code(401)
          .send({ error: "Tên đăng nhập hoặc mật khẩu không đúng." })
      }

      if (row.active !== 1 || !actor.active) {
        appendAuthLog(
          db,
          {
            unitId: actor.unitId,
            category: "Quản trị",
            user: actor.id,
            role: actor.role,
            action: "Đăng nhập thất bại",
            target: actor.id,
            result: "Bị từ chối",
            detail: "Tài khoản đã bị khóa.",
          },
          now,
        )
        return reply.code(403).send({ error: "Tài khoản đã bị khóa." })
      }

      const oldSid = request.cookies?.[SESSION_COOKIE_NAME]
      const session = createSession(
        db,
        actor.id,
        now,
        config.sessionTtlHours,
        oldSid,
      )
      setSessionCookie(
        reply,
        session.sessionId,
        session.expiresAt,
        config.cookieSecure,
      )

      appendAuthLog(
        db,
        {
          unitId: actor.unitId,
          category: "Quản trị",
          user: actor.id,
          role: actor.role,
          action: "Đăng nhập",
          target: actor.id,
          result: "Thành công",
        },
        now,
      )

      return reply.send({
        actor: { ...actor, version: row.version },
        csrfToken: session.csrfToken,
        expiresAt: session.expiresAt,
      })
    },
  )

  app.post("/api/v1/auth/logout", async (request, reply) => {
    const originErr = checkOriginAndJson(request, config.allowedOrigins)
    if (originErr) {
      return reply.code(403).send({ error: originErr })
    }

    const now = clock()
    const sid = request.cookies?.[SESSION_COOKIE_NAME]
    const session = authenticateSession(db, sid, now)
    if (!session) {
      clearSessionCookie(reply, config.cookieSecure)
      return reply.code(401).send({ error: "Chưa đăng nhập hoặc phiên hết hạn." })
    }
    if (!verifyCsrfToken(request, session)) {
      return reply.code(403).send({ error: "Mã CSRF không hợp lệ." })
    }

    if (sid) revokeSession(db, sid)
    clearSessionCookie(reply, config.cookieSecure)
    appendAuthLog(
      db,
      {
        unitId: session.actor.unitId,
        category: "Quản trị",
        user: session.actor.id,
        role: session.actor.role,
        action: "Đăng xuất",
        target: session.actor.id,
        result: "Thành công",
      },
      now,
    )
    return reply.send({ ok: true })
  })

  app.get("/api/v1/auth/me", async (request, reply) => {
    const sid = request.cookies?.[SESSION_COOKIE_NAME]
    const session = authenticateSession(db, sid, clock())
    if (!session) {
      return reply.code(401).send({ error: "Chưa đăng nhập hoặc phiên hết hạn." })
    }
    const accRow = db
      .prepare("SELECT version FROM accounts WHERE id = ?")
      .get(session.accountId) as { version: number } | undefined
    return reply.send({
      actor: { ...session.actor, version: accRow?.version ?? 1 },
      csrfToken: session.csrfToken,
      expiresAt: session.expiresAt,
    })
  })
}
