import assert from "node:assert/strict"
import { Writable } from "node:stream"
import test from "node:test"
import {
  UNIT,
  deriveClusters,
  getAlerts,
  migrateReport,
  reportTemplates,
} from "@scamgraph/domain"
import { buildApp } from "../src/app.ts"
import { loadConfig } from "../src/config.ts"
import { openDatabase } from "../src/db/connection.ts"
import { applySchema } from "../src/db/schema.ts"
import { seedDatabase } from "../src/db/seed.ts"
import { hashSessionId } from "../src/services/auth.ts"
import { MASK_PLACEHOLDER } from "../src/services/masking.ts"
import { verifyPassword } from "../src/services/password.ts"

const FIXED_NOW = new Date("2026-12-10T03:00:00.000Z")
const TEST_ORIGIN = "http://localhost:8443"

function makeTestConfig(overrides: Partial<ReturnType<typeof loadConfig>> = {}) {
  return {
    ...loadConfig({
      NODE_ENV: "test",
      PORT: "3001",
      HOST: "127.0.0.1",
      DATABASE_PATH: ":memory:",
      SESSION_SECRET: "test-session-secret-at-least-32-chars",
      SESSION_TTL_HOURS: "8",
      COOKIE_SECURE: "false",
      ALLOWED_ORIGINS: TEST_ORIGIN,
      DEMO_SEED_NOW: FIXED_NOW.toISOString(),
      DEMO_DEFAULT_PASSWORD: "scamgraph-demo-only",
    }),
    ...overrides,
  }
}

async function setupFixture(
  configOverrides: Partial<ReturnType<typeof loadConfig>> = {},
) {
  let currentNow = new Date(FIXED_NOW.getTime())
  const logChunks: string[] = []
  const logStream = new Writable({
    write(chunk, _enc, cb) {
      logChunks.push(chunk.toString("utf8"))
      cb()
    },
  })

  const config = makeTestConfig(configOverrides)
  const db = openDatabase(":memory:")
  applySchema(db)
  await seedDatabase(db, {
    now: FIXED_NOW,
    defaultPassword: config.demoDefaultPassword,
    nodeEnv: "test",
  })

  const app = await buildApp({
    db,
    config,
    clock: () => currentNow,
    logger: { stream: logStream, level: "info" },
  })

  const loginAs = async (
    accountId: string,
    password = config.demoDefaultPassword,
    extraHeaders: Record<string, string> = {},
  ) => {
    const res = await app.inject({
      method: "POST",
      url: "/api/v1/auth/login",
      headers: {
        origin: TEST_ORIGIN,
        "content-type": "application/json",
        ...extraHeaders,
      },
      payload: JSON.stringify({ accountId, password }),
    })
    const setCookie = res.headers["set-cookie"]
    const cookieStr = Array.isArray(setCookie) ? setCookie[0] : setCookie
    const sidMatch = cookieStr?.match(/scamgraph_sid=([^;]+)/)
    const body = res.json()
    return {
      res,
      body,
      cookie: sidMatch ? `scamgraph_sid=${sidMatch[1]}` : "",
      sid: sidMatch?.[1] || "",
      csrfToken: (body?.csrfToken as string) || "",
      rawSetCookie: cookieStr || "",
    }
  }

  return {
    db,
    app,
    config,
    logChunks,
    setNow: (next: Date) => {
      currentNow = next
    },
    loginAs,
    cleanup: async () => {
      await app.close()
      db.close()
    },
  }
}

test("schema, busy_timeout, numeric/version columns, and production seed guard", async () => {
  const ctx = await setupFixture()
  try {
    const tables = (
      ctx.db
        .prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
        .all() as { name: string }[]
    ).map((r) => r.name)

    for (const expected of [
      "accounts",
      "case_reports",
      "cases",
      "clusters",
      "logs",
      "reports",
      "sessions",
      "versions",
    ]) {
      assert(tables.includes(expected), `Missing table ${expected}`)
    }
    assert(!tables.includes("attachments"), "attachments table must not exist")

    const timeoutRow = ctx.db.pragma("busy_timeout") as { timeout?: number }
    assert.equal(timeoutRow.timeout, 5000)

    const reportRow = ctx.db
      .prepare("SELECT amount, version FROM reports WHERE id = 'PA-001'")
      .get() as { amount: number; version: number }
    assert.equal(typeof reportRow.amount, "number")
    assert.equal(typeof reportRow.version, "number")
    assert.equal(reportRow.version, 1)

    await assert.rejects(
      () =>
        seedDatabase(ctx.db, {
          now: FIXED_NOW,
          defaultPassword: "scamgraph-demo-only",
          nodeEnv: "production",
        }),
      /production/i,
    )
  } finally {
    await ctx.cleanup()
  }
})

test("scrypt password storage, generic login errors, locked account rule, session lifecycle & CSRF", async () => {
  const ctx = await setupFixture({ cookieSecure: true })
  try {
    const accRow = ctx.db
      .prepare("SELECT password_hash FROM accounts WHERE id = 'phan.tich.demo'")
      .get() as { password_hash: string }
    assert(accRow.password_hash.startsWith("scrypt$N=16384,r=8,p=1,maxmem=33554432$"))
    assert.equal(await verifyPassword("scamgraph-demo-only", accRow.password_hash), true)

    // Unknown account vs wrong password -> identical generic 401
    const unknown = await ctx.loginAs("khong.ton.tai", "wrong-pass")
    const wrongPw = await ctx.loginAs("phan.tich.demo", "wrong-pass")
    assert.equal(unknown.res.statusCode, 401)
    assert.equal(wrongPw.res.statusCode, 401)
    assert.equal(unknown.body.error, wrongPw.body.error)

    // Locked account: wrong password -> 401 generic; right password -> 403 locked
    ctx.db.prepare("UPDATE accounts SET active = 0 WHERE id = 'xu.ly.huy'").run()
    const lockedWrongPw = await ctx.loginAs("xu.ly.huy", "wrong-pass")
    assert.equal(lockedWrongPw.res.statusCode, 401)
    assert.equal(lockedWrongPw.body.error, wrongPw.body.error)

    const lockedRightPw = await ctx.loginAs("xu.ly.huy", "scamgraph-demo-only")
    assert.equal(lockedRightPw.res.statusCode, 403)
    assert.match(lockedRightPw.body.error, /bị khóa/)

    // Valid login sets HttpOnly, SameSite=Lax, Secure (from env), stores hashed sid
    const first = await ctx.loginAs("phan.tich.demo")
    assert.equal(first.res.statusCode, 200)
    assert.match(first.rawSetCookie, /HttpOnly/i)
    assert.match(first.rawSetCookie, /SameSite=Lax/i)
    assert.match(first.rawSetCookie, /Secure/i)

    const sessionInDb = ctx.db
      .prepare("SELECT id_hash FROM sessions WHERE account_id = 'phan.tich.demo'")
      .get() as { id_hash: string }
    assert.notEqual(sessionInDb.id_hash, first.sid)
    assert.equal(sessionInDb.id_hash, hashSessionId(first.sid))

    // Security headers present
    assert.equal(first.res.headers["x-content-type-options"], "nosniff")
    assert.equal(first.res.headers["x-frame-options"], "DENY")
    assert.equal(first.res.headers["referrer-policy"], "no-referrer")
    assert.equal(first.res.headers["cache-control"], "no-store")

    // Re-login issues new session and revokes previous one
    const second = await ctx.loginAs("phan.tich.demo", "scamgraph-demo-only", {
      cookie: first.cookie,
    })
    assert.equal(second.res.statusCode, 200)
    assert.notEqual(second.sid, first.sid)
    const oldMe = await ctx.app.inject({
      method: "GET",
      url: "/api/v1/auth/me",
      headers: { cookie: first.cookie },
    })
    assert.equal(oldMe.statusCode, 401)

    // CSRF checks on logout
    const badOriginLogout = await ctx.app.inject({
      method: "POST",
      url: "/api/v1/auth/logout",
      headers: {
        origin: "https://evil.example",
        "content-type": "application/json",
        cookie: second.cookie,
        "x-csrf-token": second.csrfToken,
      },
      payload: "{}",
    })
    assert.equal(badOriginLogout.statusCode, 403)

    const missingCsrfLogout = await ctx.app.inject({
      method: "POST",
      url: "/api/v1/auth/logout",
      headers: {
        origin: TEST_ORIGIN,
        "content-type": "application/json",
        cookie: second.cookie,
      },
      payload: "{}",
    })
    assert.equal(missingCsrfLogout.statusCode, 403)

    // Expired session rejected and purged
    ctx.setNow(new Date(FIXED_NOW.getTime() + 9 * 3600_000))
    const expiredMe = await ctx.app.inject({
      method: "GET",
      url: "/api/v1/auth/me",
      headers: { cookie: second.cookie },
    })
    assert.equal(expiredMe.statusCode, 401)
    const remainingSessions = ctx.db
      .prepare("SELECT COUNT(*) AS cnt FROM sessions")
      .get() as { cnt: number }
    assert.equal(remainingSessions.cnt, 0)
  } finally {
    await ctx.cleanup()
  }
})

test("login rate-limit enforces strict limit per IP", async () => {
  const ctx = await setupFixture()
  try {
    for (let i = 0; i < 10; i++) {
      const attempt = await ctx.loginAs("phan.tich.demo", "wrong-pass")
      assert.equal(attempt.res.statusCode, 401)
    }
    const blocked = await ctx.loginAs("phan.tich.demo", "wrong-pass")
    assert.equal(blocked.res.statusCode, 429)
  } finally {
    await ctx.cleanup()
  }
})

test("masking removes sensitive values, exact entity search works, and logs never leak secrets", async () => {
  const ctx = await setupFixture()
  try {
    const auth = await ctx.loginAs("phan.tich.demo")
    assert.equal(auth.res.statusCode, 200)

    const sensitiveSamples = [
      "0912 367 281",
      "mai.tran@example.com",
      "DEMO-TK-001",
      "DEMO-SDT-001",
      "Hỗ trợ hồ sơ Hoàng Anh (Zalo)",
    ]

    for (const url of [
      "/api/v1/bootstrap",
      "/api/v1/reports",
      "/api/v1/reports/PA-001",
    ]) {
      const res = await ctx.app.inject({
        method: "GET",
        url,
        headers: { cookie: auth.cookie },
      })
      assert.equal(res.statusCode, 200)
      for (const secret of sensitiveSamples) {
        assert.equal(
          res.body.includes(secret),
          false,
          `Sensitive string "${secret}" leaked in ${url}`,
        )
      }
    }

    const detail = (
      await ctx.app.inject({
        method: "GET",
        url: "/api/v1/reports/PA-001",
        headers: { cookie: auth.cookie },
      })
    ).json().item
    assert.equal(detail.account, MASK_PLACEHOLDER)
    assert.equal(detail.phone, MASK_PLACEHOLDER)
    assert.equal(detail.senderContact, MASK_PLACEHOLDER)
    assert.equal(detail.people.email, MASK_PLACEHOLDER)
    assert.equal(detail.people.subjectSocial, MASK_PLACEHOLDER)
    assert.equal(typeof detail.version, "number")

    // Exact normalized search via POST body
    const exactMatch = await ctx.app.inject({
      method: "POST",
      url: "/api/v1/reports/search",
      headers: {
        origin: TEST_ORIGIN,
        "content-type": "application/json",
        cookie: auth.cookie,
        "x-csrf-token": auth.csrfToken,
      },
      payload: JSON.stringify({ account: "demo tk 001" }),
    })
    assert.equal(exactMatch.statusCode, 200)
    const exactBody = exactMatch.json()
    assert.equal(exactBody.total, 3)
    for (const secret of sensitiveSamples) {
      assert.equal(exactMatch.body.includes(secret), false)
    }

    const partialNoMatch = await ctx.app.inject({
      method: "POST",
      url: "/api/v1/reports/search",
      headers: {
        origin: TEST_ORIGIN,
        "content-type": "application/json",
        cookie: auth.cookie,
        "x-csrf-token": auth.csrfToken,
      },
      payload: JSON.stringify({ account: "TK-001" }),
    })
    assert.equal(partialNoMatch.statusCode, 200)
    assert.equal(partialNoMatch.json().total, 0)

    // Verify Fastify log output contains no sensitive strings or passwords
    const combinedLogs = ctx.logChunks.join("\n")
    assert.equal(combinedLogs.includes("scamgraph-demo-only"), false)
    assert.equal(combinedLogs.includes("demo tk 001"), false)
    assert.equal(combinedLogs.includes("DEMO-TK-001"), false)
    assert.equal(combinedLogs.includes("0912 367 281"), false)

    // Default limit & custom limit on /reports
    const limited = (
      await ctx.app.inject({
        method: "GET",
        url: "/api/v1/reports?limit=2",
        headers: { cookie: auth.cookie },
      })
    ).json()
    assert.equal(limited.items.length, 2)
    assert.equal(limited.total, 12)
  } finally {
    await ctx.cleanup()
  }
})

test("role-based read permissions, /alerts parity with domain, and unit isolation", async () => {
  const ctx = await setupFixture()
  try {
    // Prepare citizen-owned report and foreign-unit report/case
    ctx.db
      .prepare("UPDATE reports SET submitted_by = 'cong.dan.demo' WHERE id = 'PA-012'")
      .run()
    ctx.db
      .prepare(
        "UPDATE reports SET data_json = json_set(data_json, '$.submittedBy', 'cong.dan.demo') WHERE id = 'PA-012'",
      )
      .run()

    const foreignReport = migrateReport({
      ...reportTemplates[0]!,
      id: "PA-901",
      unitId: "Đơn vị nghiệp vụ B",
      cluster: undefined,
      amount: 50,
      receivedAt: FIXED_NOW.toISOString(),
    })
    ctx.db
      .prepare(
        `INSERT INTO reports (id, unit_id, submitted_by, cluster_id, account_norm, phone_norm, website_norm, amount, received_at, updated_at, data_json, version)
         VALUES (?, ?, NULL, NULL, '', '', '', ?, ?, ?, ?, 1)`,
      )
      .run(
        foreignReport.id,
        foreignReport.unitId!,
        foreignReport.amount,
        foreignReport.receivedAt!,
        foreignReport.receivedAt!,
        JSON.stringify(foreignReport),
      )

    // 1. Citizen: only sees PA-012, no cases/clusters/alerts, 403 on logs
    const citizen = await ctx.loginAs("cong.dan.demo")
    const citizenBoot = (
      await ctx.app.inject({
        method: "GET",
        url: "/api/v1/bootstrap",
        headers: { cookie: citizen.cookie },
      })
    ).json()
    assert.deepEqual(
      citizenBoot.reports.map((r: { id: string }) => r.id),
      ["PA-012"],
    )
    assert.equal(citizenBoot.cases.length, 0)
    assert.equal(citizenBoot.clusters.length, 0)
    assert.equal(citizenBoot.alerts.length, 0)
    const citizenLogs = await ctx.app.inject({
      method: "GET",
      url: "/api/v1/logs",
      headers: { cookie: citizen.cookie },
    })
    assert.equal(citizenLogs.statusCode, 403)

    // 2. Worker (xu.ly.demo): only sees assigned HS-001 and its reports PA-004, PA-005, PA-006
    const worker = await ctx.loginAs("xu.ly.demo")
    const workerBoot = (
      await ctx.app.inject({
        method: "GET",
        url: "/api/v1/bootstrap",
        headers: { cookie: worker.cookie },
      })
    ).json()
    assert.deepEqual(
      workerBoot.cases.map((c: { id: string }) => c.id),
      ["HS-001"],
    )
    assert.deepEqual(
      workerBoot.reports.map((r: { id: string }) => r.id).sort(),
      ["PA-004", "PA-005", "PA-006"],
    )

    // 3. Admin: cannot read reports, cases, clusters, alerts; can read admin logs (including login LogItem)
    const admin = await ctx.loginAs("quan.tri.demo")
    const adminBoot = (
      await ctx.app.inject({
        method: "GET",
        url: "/api/v1/bootstrap",
        headers: { cookie: admin.cookie },
      })
    ).json()
    assert.equal(adminBoot.reports.length, 0)
    assert.equal(adminBoot.cases.length, 0)
    assert.equal(adminBoot.clusters.length, 0)
    assert.equal(adminBoot.alerts.length, 0)
    assert(adminBoot.accounts.length >= 8)
    assert(
      adminBoot.logs.some(
        (l: { action: string; target: string }) =>
          l.action === "Đăng nhập" && l.target === "quan.tri.demo",
      ),
    )

    // 4. Analyst: /alerts matches domain getAlerts on unit reports + unit isolation blocks PA-901
    const analyst = await ctx.loginAs("phan.tich.demo")
    const analystAlerts = (
      await ctx.app.inject({
        method: "GET",
        url: "/api/v1/alerts",
        headers: { cookie: analyst.cookie },
      })
    ).json().items

    const unitReports = (
      ctx.db
        .prepare("SELECT data_json FROM reports WHERE unit_id = ?")
        .all(UNIT) as { data_json: string }[]
    ).map((r) => JSON.parse(r.data_json))
    const unitClustersRows = (
      ctx.db.prepare("SELECT data_json FROM clusters").all() as {
        data_json: string
      }[]
    ).map((c) => JSON.parse(c.data_json))
    const expectedAlerts = getAlerts(
      unitReports,
      deriveClusters(unitReports, unitClustersRows, FIXED_NOW),
      FIXED_NOW,
    )
    assert.deepEqual(analystAlerts, expectedAlerts)

    const foreignRes = await ctx.app.inject({
      method: "GET",
      url: "/api/v1/reports/PA-901",
      headers: { cookie: analyst.cookie },
    })
    assert.equal(foreignRes.statusCode, 404)

    // 5. CORS rejects untrusted origin and never returns '*'
    const badCors = await ctx.app.inject({
      method: "GET",
      url: "/api/v1/health",
      headers: { origin: "https://untrusted.example" },
    })
    assert.equal(badCors.headers["access-control-allow-origin"], undefined)
  } finally {
    await ctx.cleanup()
  }
})
