import crypto from "node:crypto"
import type { FastifyReply, FastifyRequest } from "fastify"
import type { LogItem, StaffAccount } from "@scamgraph/domain"
import type { DbConnection } from "../db/connection.ts"

export const SESSION_COOKIE_NAME = "scamgraph_sid"
export const CSRF_HEADER_NAME = "x-csrf-token"

export interface AuthenticatedSession {
  idHash: string
  accountId: string
  csrfToken: string
  expiresAt: string
  actor: StaffAccount
}

export function hashSessionId(sessionId: string): string {
  return crypto.createHash("sha256").update(sessionId).digest("hex")
}

export function purgeExpiredSessions(db: DbConnection, nowIso: string): void {
  db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(nowIso)
}

export function createSession(
  db: DbConnection,
  accountId: string,
  now: Date,
  ttlHours: number,
  previousSessionId?: string,
): { sessionId: string; csrfToken: string; expiresAt: string } {
  const nowIso = now.toISOString()
  purgeExpiredSessions(db, nowIso)
  if (previousSessionId) {
    revokeSession(db, previousSessionId)
  }
  const sessionId = crypto.randomBytes(32).toString("hex")
  const idHash = hashSessionId(sessionId)
  const csrfToken = crypto.randomBytes(24).toString("hex")
  const expiresAt = new Date(now.getTime() + ttlHours * 3600_000).toISOString()

  db.prepare(
    `INSERT INTO sessions (id_hash, account_id, csrf_token, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(idHash, accountId, csrfToken, nowIso, expiresAt)

  return { sessionId, csrfToken, expiresAt }
}

export function revokeSession(db: DbConnection, sessionId: string): void {
  const idHash = hashSessionId(sessionId)
  db.prepare("DELETE FROM sessions WHERE id_hash = ?").run(idHash)
}

export function authenticateSession(
  db: DbConnection,
  sessionId: string | undefined,
  now: Date,
): AuthenticatedSession | null {
  if (!sessionId) return null
  const nowIso = now.toISOString()
  purgeExpiredSessions(db, nowIso)

  const idHash = hashSessionId(sessionId)
  const row = db
    .prepare(
      `SELECT s.id_hash, s.account_id, s.csrf_token, s.expires_at, a.active, a.data_json
       FROM sessions s
       JOIN accounts a ON a.id = s.account_id
       WHERE s.id_hash = ? AND s.expires_at > ?`,
    )
    .get(idHash, nowIso) as
    | {
        id_hash: string
        account_id: string
        csrf_token: string
        expires_at: string
        active: number
        data_json: string
      }
    | undefined

  if (!row || row.active !== 1) return null
  const actor = JSON.parse(row.data_json) as StaffAccount
  if (!actor.active) return null

  return {
    idHash: row.id_hash,
    accountId: row.account_id,
    csrfToken: row.csrf_token,
    expiresAt: row.expires_at,
    actor,
  }
}

export function appendAuthLog(
  db: DbConnection,
  entry: Omit<LogItem, "time">,
  now: Date,
): void {
  const log: LogItem = {
    ...entry,
    time: now.toISOString(),
  }
  db.prepare(
    `INSERT INTO logs (unit_id, category, time, user_id, role, action, target, result, data_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    log.unitId || null,
    log.category || "Quản trị",
    log.time,
    log.user,
    log.role,
    log.action,
    log.target,
    log.result,
    JSON.stringify(log),
  )
}

export function checkOriginAndJson(
  request: FastifyRequest,
  allowedOrigins: string[],
): string | null {
  const originHeader = request.headers.origin
  const refererHeader = request.headers.referer
  if (originHeader) {
    if (!allowedOrigins.includes(originHeader)) {
      return "Origin không được phép."
    }
  } else if (refererHeader) {
    try {
      const refOrigin = new URL(refererHeader).origin
      if (!allowedOrigins.includes(refOrigin)) {
        return "Referer không được phép."
      }
    } catch {
      return "Referer không hợp lệ."
    }
  }

  const contentType = String(request.headers["content-type"] || "")
  if (!contentType.toLowerCase().includes("application/json")) {
    return "Yêu cầu Content-Type: application/json."
  }
  return null
}

export function verifyCsrfToken(
  request: FastifyRequest,
  session: AuthenticatedSession,
): boolean {
  const raw = request.headers[CSRF_HEADER_NAME]
  const token = Array.isArray(raw) ? raw[0] : raw
  if (!token || token.length !== session.csrfToken.length) return false
  return crypto.timingSafeEqual(
    Buffer.from(token, "utf8"),
    Buffer.from(session.csrfToken, "utf8"),
  )
}

export function setSessionCookie(
  reply: FastifyReply,
  sessionId: string,
  expiresAt: string,
  cookieSecure: boolean,
): void {
  reply.setCookie(SESSION_COOKIE_NAME, sessionId, {
    httpOnly: true,
    sameSite: "lax",
    secure: cookieSecure,
    path: "/",
    expires: new Date(expiresAt),
  })
}

export function clearSessionCookie(
  reply: FastifyReply,
  cookieSecure: boolean,
): void {
  reply.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: "lax",
    secure: cookieSecure,
    path: "/",
  })
}
