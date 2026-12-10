import assert from "node:assert/strict"
import test from "node:test"
import { duplicateConsentKey, requestKey } from "@scamgraph/domain"
import { buildApp } from "../src/app.ts"
import { loadConfig } from "../src/config.ts"
import { openDatabase } from "../src/db/connection.ts"
import { applySchema } from "../src/db/schema.ts"
import { seedDatabase } from "../src/db/seed.ts"

const FIXED_NOW = new Date("2026-12-10T03:00:00.000Z")
const TEST_ORIGIN = "http://localhost:8443"

async function createStage2Context() {
  let currentNow = new Date(FIXED_NOW.getTime())
  const config = loadConfig({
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
  })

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
  })

  const login = async (accountId: string) => {
    const res = await app.inject({
      method: "POST",
      url: "/api/v1/auth/login",
      headers: {
        origin: TEST_ORIGIN,
        "content-type": "application/json",
      },
      payload: JSON.stringify({
        accountId,
        password: config.demoDefaultPassword,
      }),
    })
    assert.equal(res.statusCode, 200)
    const setCookie = res.headers["set-cookie"]
    const raw = Array.isArray(setCookie) ? setCookie[0] : setCookie
    const sid = raw?.match(/scamgraph_sid=([^;]+)/)?.[1] || ""
    const body = res.json()
    return {
      cookie: `scamgraph_sid=${sid}`,
      csrfToken: body.csrfToken as string,
    }
  }

  const postOp = async (
    auth: { cookie: string; csrfToken: string },
    op: Record<string, unknown>,
    expectedVersions?: Record<string, unknown>,
  ) => {
    const res = await app.inject({
      method: "POST",
      url: "/api/v1/operations",
      headers: {
        origin: TEST_ORIGIN,
        "content-type": "application/json",
        cookie: auth.cookie,
        "x-csrf-token": auth.csrfToken,
      },
      payload: JSON.stringify({ op, expectedVersions }),
    })
    return { status: res.statusCode, body: res.json() }
  }

  const postJson = async (
    auth: { cookie: string; csrfToken: string },
    url: string,
    payload: unknown,
  ) => {
    const res = await app.inject({
      method: "POST",
      url,
      headers: {
        origin: TEST_ORIGIN,
        "content-type": "application/json",
        cookie: auth.cookie,
        "x-csrf-token": auth.csrfToken,
      },
      payload: JSON.stringify(payload),
    })
    return { status: res.statusCode, body: res.json() }
  }

  return {
    db,
    app,
    setNow: (d: Date) => {
      currentNow = d
    },
    login,
    postOp,
    postJson,
    cleanup: async () => {
      await app.close()
      db.close()
    },
  }
}

test("all 25 operation types: allowed, forbidden (403), invalid state (400/409), and audit logs", async () => {
  const ctx = await createStage2Context()
  try {
    const citizen = await ctx.login("cong.dan.demo")
    const reception = await ctx.login("tiep.nhan.demo")
    const analyst = await ctx.login("phan.tich.demo")
    const worker = await ctx.login("xu.ly.demo")
    const leader = await ctx.login("lanh.dao.demo")
    const admin = await ctx.login("quan.tri.demo")

    // Citizen creates PA-014 via POST /api/v1/reports (Analyst denied 403)
    const deniedCreate = await ctx.postJson(analyst, "/api/v1/reports", {
      sample: false,
      report: {
        title: "Phản ánh test",
        source: "Cổng trực tuyến",
        area: "Hà Nội",
        amount: 12,
        behavior: "Giả danh ngân hàng",
        content: "Nội dung test",
      },
    })
    assert.equal(deniedCreate.status, 403)

    const createdRes = await ctx.postJson(citizen, "/api/v1/reports", {
      sample: false,
      report: {
        title: "Phản ánh mới kiểm thử",
        source: "Cổng trực tuyến",
        area: "Hà Nội",
        amount: 15,
        behavior: "Giả danh ngân hàng",
        content: "Yêu cầu chuyển khoản tới tài khoản mẫu",
        account: "DEMO-TK-001",
        phone: "DEMO-SDT-001",
      },
    })
    assert.equal(createdRes.status, 201)
    const paId = createdRes.body.report.id as string
    assert.equal(paId, "PA-014")
    assert.equal(createdRes.body.report.version, 1)

    // 1. report-accept (citizen denied 403; reception allowed; double accept 403)
    assert.equal(
      (await ctx.postOp(citizen, { type: "report-accept", id: paId })).status,
      403,
    )
    const accepted = await ctx.postOp(
      reception,
      { type: "report-accept", id: paId },
      { reportVersion: 1 },
    )
    assert.equal(accepted.status, 200)
    assert.equal(accepted.body.reports.find((r: { id: string }) => r.id === paId).version, 2)
    assert.equal(
      (await ctx.postOp(reception, { type: "report-accept", id: paId })).status,
      403,
    )

    // 2. receive (note, request, reject invalid empty note -> 400, transfer)
    assert.equal(
      (
        await ctx.postOp(analyst, {
          type: "receive",
          id: paId,
          step: "note",
          note: "Sai vai trò",
        })
      ).status,
      403,
    )
    assert.equal(
      (
        await ctx.postOp(reception, {
          type: "receive",
          id: paId,
          step: "request",
          note: "   ",
        })
      ).status,
      400,
    )
    assert.equal(
      (
        await ctx.postOp(reception, {
          type: "receive",
          id: paId,
          step: "request",
          note: "Cần bổ sung ảnh chuyển khoản",
        })
      ).status,
      200,
    )

    // 3. supplement (reception denied 403; empty content 400; citizen allowed)
    assert.equal(
      (
        await ctx.postOp(reception, {
          type: "supplement",
          id: paId,
          content: "Không phải người dân",
          attachment: false,
        })
      ).status,
      403,
    )
    assert.equal(
      (
        await ctx.postOp(citizen, {
          type: "supplement",
          id: paId,
          content: "   ",
          attachment: false,
        })
      ).status,
      400,
    )
    assert.equal(
      (
        await ctx.postOp(citizen, {
          type: "supplement",
          id: paId,
          content: "Đã gửi bổ sung chứng từ",
          attachment: true,
        })
      ).status,
      200,
    )

    // Transfer to analyst
    assert.equal(
      (
        await ctx.postOp(reception, {
          type: "receive",
          id: paId,
          step: "transfer",
          note: "Đủ thông tin",
          assignee: "phan.tich.demo",
        })
      ).status,
      200,
    )

    // 4. extract-start & 5. extract-save
    assert.equal(
      (await ctx.postOp(worker, { type: "extract-start", id: paId })).status,
      403,
    )
    assert.equal(
      (await ctx.postOp(analyst, { type: "extract-start", id: paId })).status,
      200,
    )
    assert.equal(
      (
        await ctx.postOp(analyst, {
          type: "extract-save",
          id: paId,
          patch: { amount: -1, behavior: "Giả danh ngân hàng" },
        })
      ).status,
      400,
    )
    assert.equal(
      (
        await ctx.postOp(analyst, {
          type: "extract-save",
          id: paId,
          patch: {
            amount: 15,
            behavior: "Giả danh ngân hàng",
            account: "DEMO-TK-001",
            phone: "DEMO-SDT-001",
            reviewed: true,
          },
        })
      ).status,
      200,
    )

    // 6. link, 7. unlink, 8. proposal
    assert.equal(
      (
        await ctx.postOp(worker, {
          type: "link",
          id: paId,
          clusterId: "CUM-001",
        })
      ).status,
      403,
    )
    assert.equal(
      (
        await ctx.postOp(analyst, {
          type: "link",
          id: paId,
          clusterId: "CUM-999",
        })
      ).status,
      400,
    )
    assert.equal(
      (
        await ctx.postOp(analyst, {
          type: "link",
          id: paId,
          clusterId: "CUM-001",
        })
      ).status,
      200,
    )
    assert.equal(
      (
        await ctx.postOp(analyst, {
          type: "unlink",
          id: paId,
          clusterId: "CUM-001",
        })
      ).status,
      200,
    )
    assert.equal(
      (
        await ctx.postOp(analyst, {
          type: "proposal",
          id: paId,
          clusterId: "CUM-001",
          restore: false,
        })
      ).status,
      200,
    )
    assert.equal(
      (
        await ctx.postOp(analyst, {
          type: "proposal",
          id: paId,
          clusterId: "CUM-001",
          restore: true,
        })
      ).status,
      200,
    )

    // 9. create-case (worker denied 403; empty name 400; analyst allowed -> HS-003)
    assert.equal(
      (
        await ctx.postOp(worker, {
          type: "create-case",
          name: "Sai quyền",
          clusterId: "CUM-001",
        })
      ).status,
      403,
    )
    assert.equal(
      (
        await ctx.postOp(analyst, {
          type: "create-case",
          name: "   ",
          clusterId: "CUM-001",
        })
      ).status,
      400,
    )
    const createdCase = await ctx.postOp(analyst, {
      type: "create-case",
      name: "Hồ sơ kiểm thử giai đoạn 2",
      clusterId: "CUM-001",
      note: "Ghi chú kế thừa",
    })
    assert.equal(createdCase.status, 200)
    const hsId = createdCase.body.log.target as string
    assert.equal(hsId, "HS-003")

    // Duplicate create-case without duplicateConsent -> 409
    assert.equal(
      (
        await ctx.postOp(analyst, {
          type: "create-case",
          name: "Trùng nguồn",
          clusterId: "CUM-001",
        })
      ).status,
      409,
    )
    const cum1Ids = ["PA-001", "PA-002", "PA-003"]
    const consent = duplicateConsentKey(
      "CUM-001",
      cum1Ids,
      createdCase.body.cases.filter((c: { clusterId?: string }) => c.clusterId === "CUM-001"),
    )
    assert.equal(
      (
        await ctx.postOp(analyst, {
          type: "create-case",
          name: "Hồ sơ có xác nhận trùng",
          clusterId: "CUM-001",
          duplicateConsent: consent,
        })
      ).status,
      200,
    )

    // 10. assign & 11. case-accept
    assert.equal(
      (
        await ctx.postOp(analyst, {
          type: "assign",
          id: hsId,
          assignedTo: "xu.ly.demo",
          priority: "Cao",
          directive: "Xác minh",
        })
      ).status,
      403,
    )
    assert.equal(
      (
        await ctx.postOp(leader, {
          type: "assign",
          id: hsId,
          assignedTo: "phan.tich.demo",
          priority: "Cao",
          directive: "Sai vai trò nhận",
        })
      ).status,
      400,
    )
    assert.equal(
      (
        await ctx.postOp(leader, {
          type: "assign",
          id: hsId,
          assignedTo: "xu.ly.demo",
          priority: "Cao",
          directive: "Xác minh nhanh",
        })
      ).status,
      200,
    )
    // Worker cannot work before case-accept (403)
    assert.equal(
      (
        await ctx.postOp(worker, {
          type: "work",
          id: hsId,
          note: "Chưa nhận việc",
          status: "Đang xác minh",
          content: "Test",
          attachment: false,
        })
      ).status,
      403,
    )
    assert.equal(
      (await ctx.postOp(worker, { type: "case-accept", id: hsId })).status,
      200,
    )

    // 12. work, 13. source-request, 14. source-receive, 15. source-complete
    assert.equal(
      (
        await ctx.postOp(worker, {
          type: "work",
          id: hsId,
          note: "Nhận định mới",
          status: "Trạng thái sai",
          content: "Test",
          attachment: false,
        })
      ).status,
      400,
    )
    assert.equal(
      (
        await ctx.postOp(worker, {
          type: "work",
          id: hsId,
          note: "Nhận định mới",
          status: "Đang xác minh",
          content: "Đã kiểm tra sao kê",
          attachment: true,
        })
      ).status,
      200,
    )
    const srcReq = await ctx.postOp(worker, {
      type: "source-request",
      id: hsId,
      content: "Đề nghị kiểm tra thêm",
    })
    assert.equal(srcReq.status, 200)
    const hsObj = srcReq.body.cases.find((c: { id: string }) => c.id === hsId)
    const rKey = requestKey(hsObj, hsObj.workItems.length - 1)
    assert.equal(
      (
        await ctx.postOp(worker, {
          type: "source-receive",
          id: hsId,
          requestKey: rKey,
        })
      ).status,
      403,
    )
    assert.equal(
      (
        await ctx.postOp(analyst, {
          type: "source-receive",
          id: hsId,
          requestKey: rKey,
        })
      ).status,
      200,
    )
    assert.equal(
      (
        await ctx.postOp(analyst, {
          type: "source-complete",
          id: hsId,
          requestKey: rKey,
          response: "Đã kiểm tra bổ sung",
        })
      ).status,
      200,
    )

    // 16. message-save, 17. message-submit, 18. message-receive, 19. message-review
    const msgSaved = await ctx.postOp(worker, {
      type: "message-save",
      id: hsId,
      kind: "Kiến nghị",
      recipientId: "lanh.dao.demo",
      requiresReceipt: true,
      content: "Kiến nghị phối hợp ngân hàng",
    })
    assert.equal(msgSaved.status, 200)
    const msgId = msgSaved.body.cases.find((c: { id: string }) => c.id === hsId)
      .messages[0].id as string
    assert.equal(
      (
        await ctx.postOp(worker, {
          type: "message-submit",
          id: hsId,
          messageId: msgId,
        })
      ).status,
      200,
    )
    assert.equal(
      (
        await ctx.postOp(analyst, {
          type: "message-receive",
          id: hsId,
          messageId: msgId,
        })
      ).status,
      403,
    )
    assert.equal(
      (
        await ctx.postOp(leader, {
          type: "message-receive",
          id: hsId,
          messageId: msgId,
        })
      ).status,
      200,
    )
    assert.equal(
      (
        await ctx.postOp(leader, {
          type: "message-review",
          id: hsId,
          messageId: msgId,
          decision: "Đã duyệt",
          reason: "Đồng ý",
        })
      ).status,
      200,
    )

    // 20. report-draft, 21. report-submit, 22. report-review
    assert.equal(
      (
        await ctx.postOp(worker, {
          type: "report-draft",
          id: hsId,
          content: "Dự thảo báo cáo",
          newVersion: false,
        })
      ).status,
      200,
    )
    assert.equal(
      (await ctx.postOp(worker, { type: "report-submit", id: hsId })).status,
      200,
    )
    assert.equal(
      (
        await ctx.postOp(worker, {
          type: "report-review",
          id: hsId,
          approve: true,
          note: "Sai quyền duyệt",
        })
      ).status,
      403,
    )
    assert.equal(
      (
        await ctx.postOp(leader, {
          type: "report-review",
          id: hsId,
          approve: true,
          note: "Phê duyệt",
        })
      ).status,
      200,
    )

    // 23. account-update (analyst denied 403; admin allowed)
    assert.equal(
      (
        await ctx.postOp(analyst, {
          type: "account-update",
          id: "xu.ly.huy",
          role: "Cán bộ xử lý hồ sơ",
          unitId: "Đơn vị nghiệp vụ A",
          active: false,
        })
      ).status,
      403,
    )
    assert.equal(
      (
        await ctx.postOp(admin, {
          type: "account-update",
          id: "xu.ly.huy",
          role: "Cán bộ xử lý hồ sơ",
          unitId: "Đơn vị nghiệp vụ A",
          active: false,
        })
      ).status,
      200,
    )

    // 24. cluster-create, 25. cluster-merge, 26. cluster-split
    const clCreated = await ctx.postOp(analyst, {
      type: "cluster-create",
      name: "Cụm mới giai đoạn 2",
      reportIds: [paId],
    })
    assert.equal(clCreated.status, 200)
    const newClId = clCreated.body.log.target as string
    assert.equal(
      (
        await ctx.postOp(analyst, {
          type: "cluster-merge",
          sourceId: newClId,
          targetId: "CUM-001",
        })
      ).status,
      200,
    )
    assert.equal(
      (
        await ctx.postOp(analyst, {
          type: "cluster-split",
          clusterId: "CUM-001",
          reportIds: ["PA-001"],
          newName: "Cụm tách",
        })
      ).status,
      200,
    )

    // Verify rejected operations were recorded in logs
    const rejectedCount = (
      ctx.db
        .prepare("SELECT COUNT(*) AS cnt FROM logs WHERE result = 'Bị từ chối'")
        .get() as { cnt: number }
    ).cnt
    assert(rejectedCount > 0, "Expected rejected operation logs to be recorded")
  } finally {
    await ctx.cleanup()
  }
})

test("optimistic locking (409) on single and multi-record operations, deterministic scoring, reveal log, and reset", async () => {
  const ctx = await createStage2Context()
  try {
    const analyst = await ctx.login("phan.tich.demo")
    const admin = await ctx.login("quan.tri.demo")
    const citizen = await ctx.login("cong.dan.demo")

    // Single-record version conflict -> 409
    const conflictSingle = await ctx.postOp(
      analyst,
      { type: "extract-start", id: "PA-010" },
      { reportVersion: 99 },
    )
    assert.equal(conflictSingle.status, 409)

    // Multi-record version conflict on cluster-split -> 409
    const conflictMulti = await ctx.postOp(
      analyst,
      {
        type: "cluster-split",
        clusterId: "CUM-001",
        reportIds: ["PA-001"],
        newName: "Tách thất bại",
      },
      {
        clusterVersions: { "CUM-001": 1 },
        reportVersions: { "PA-001": 99 },
      },
    )
    assert.equal(conflictMulti.status, 409)

    // Deterministic scoring with injected clock on cluster-create
    await ctx.postOp(analyst, {
      type: "extract-save",
      id: "PA-010",
      patch: { amount: 7, behavior: "Việc làm trực tuyến", reviewed: true },
    })
    ctx.setNow(new Date(FIXED_NOW.getTime() + 15 * 86400_000))
    const analystDay15 = await ctx.login("phan.tich.demo")
    const adminDay15 = await ctx.login("quan.tri.demo")
    const citizenDay15 = await ctx.login("cong.dan.demo")
    const oldTimeCluster = await ctx.postOp(analystDay15, {
      type: "cluster-create",
      name: "Cụm trễ 15 ngày",
      reportIds: ["PA-010"],
    })
    assert.equal(oldTimeCluster.status, 200)
    const createdCluster = oldTimeCluster.body.clusters.find(
      (c: { name: string }) => c.name === "Cụm trễ 15 ngày",
    )
    // PA-010 receivedAt is 9 days before FIXED_NOW; +15 days = 24 days > 7 days -> recencyPts = 2
    assert.equal(createdCluster.score, 16) // 10 (1 report) + 0 (0 entities) + 4 (round(7/2)) + 2 (>7d) = 16

    // Reveal sensitive value + server-side audit log
    const revealed = await ctx.postJson(
      analystDay15,
      "/api/v1/reports/PA-001/reveal",
      { field: "account", label: "số tài khoản" },
    )
    assert.equal(revealed.status, 200)
    assert.equal(revealed.body.value, "DEMO-TK-001")
    assert.equal(revealed.body.log.action, "Xem thông tin đã che")
    assert.equal(revealed.body.log.target, "PA-001")

    const revealInDb = ctx.db
      .prepare(
        "SELECT data_json FROM logs WHERE action = 'Xem thông tin đã che' AND target = 'PA-001'",
      )
      .get() as { data_json: string } | undefined
    assert.equal(
      revealInDb ? (JSON.parse(revealInDb.data_json) as { detail?: string }).detail : undefined,
      "số tài khoản",
    )

    // Citizen cannot reveal PA-001 (404)
    const deniedReveal = await ctx.postJson(
      citizenDay15,
      "/api/v1/reports/PA-001/reveal",
      { field: "account", label: "số tài khoản" },
    )
    assert.equal(deniedReveal.status, 404)

    // Admin reset restores sample data while preserving logs & accounts
    const deniedReset = await ctx.postJson(analystDay15, "/api/v1/admin/reset", {
      confirm: true,
    })
    assert.equal(deniedReset.status, 403)

    const resetRes = await ctx.postJson(adminDay15, "/api/v1/admin/reset", {
      confirm: true,
    })
    assert.equal(resetRes.status, 200)
    const reportCount = (
      ctx.db.prepare("SELECT COUNT(*) AS cnt FROM reports").get() as { cnt: number }
    ).cnt
    assert.equal(reportCount, 12)
    assert(
      resetRes.body.logs.some(
        (l: { action: string }) => l.action === "Đặt lại dữ liệu thử nghiệm",
      ),
    )

    // Sync endpoint
    const syncRes = await ctx.app.inject({
      method: "GET",
      url: `/api/v1/events/sync?since=${encodeURIComponent(FIXED_NOW.toISOString())}`,
      headers: { cookie: analystDay15.cookie },
    })
    assert.equal(syncRes.statusCode, 200)
    assert.equal(syncRes.json().hasChanges, true)
  } finally {
    await ctx.cleanup()
  }
})
