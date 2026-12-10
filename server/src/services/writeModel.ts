import {
  type CaseFile,
  type Cluster,
  type IntakePayload,
  type LogItem,
  type Operation,
  type Report,
  type StaffAccount,
  UNIT,
  applyOperation,
  buildSubmittedReport,
  makeSampleData,
  migrateCase,
  migrateReport,
  normalizeEntity,
  permit,
  reportPeople,
  samplePeople,
  clusters as clusterSeeds,
} from "@scamgraph/domain"
import type { AppConfig } from "../config.ts"
import type { DbConnection } from "../db/connection.ts"
import { appendAuthLog } from "./auth.ts"
import { maskReport } from "./masking.ts"
import { getPermittedReadState, loadUnitSnapshot } from "./readModel.ts"

export class HttpOperationError extends Error {
  statusCode: number
  constructor(statusCode: number, message: string) {
    super(message)
    this.statusCode = statusCode
  }
}

export type ExpectedVersions = {
  reportVersion?: number
  caseVersion?: number
  clusterVersion?: number
  accountVersion?: number
  reportVersions?: Record<string, number>
  clusterVersions?: Record<string, number>
}

function classifyOperationError(message: string): number {
  if (/quyền|Chỉ |Không được sửa|Tài khoản không hoạt động/i.test(message)) {
    return 403
  }
  if (
    message.includes("Đã có hồ sơ cùng cụm") ||
    message.includes("Nguồn hoặc hồ sơ liên quan đã thay đổi")
  ) {
    return 409
  }
  return 400
}

function insertLog(db: DbConnection, log: LogItem): void {
  db.prepare(
    `INSERT INTO logs (unit_id, category, time, user_id, role, action, target, result, data_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    log.unitId || null,
    log.category || "Nghiệp vụ",
    log.time,
    log.user,
    log.role,
    log.action,
    log.target,
    log.result,
    JSON.stringify(log),
  )
}

function checkExpectedVersions(
  op: Operation,
  expected: ExpectedVersions | undefined,
  prevReports: (Report & { version: number })[],
  prevCases: (CaseFile & { version: number })[],
  prevClusters: (Cluster & { version: number })[],
  prevAccounts: (StaffAccount & { version: number })[],
): void {
  if (!expected) return

  if (expected.reportVersion !== undefined && "id" in op) {
    const found = prevReports.find((r) => r.id === op.id)
    if (!found || found.version !== expected.reportVersion) {
      throw new HttpOperationError(
        409,
        "Dữ liệu phản ánh đã thay đổi bởi phiên khác. Vui lòng tải lại.",
      )
    }
  }
  if (expected.caseVersion !== undefined && "id" in op) {
    const found = prevCases.find((c) => c.id === op.id)
    if (!found || found.version !== expected.caseVersion) {
      throw new HttpOperationError(
        409,
        "Dữ liệu hồ sơ đã thay đổi bởi phiên khác. Vui lòng tải lại.",
      )
    }
  }
  if (expected.accountVersion !== undefined && op.type === "account-update") {
    const found = prevAccounts.find((a) => a.id === op.id)
    if (!found || found.version !== expected.accountVersion) {
      throw new HttpOperationError(
        409,
        "Dữ liệu tài khoản đã thay đổi bởi phiên khác. Vui lòng tải lại.",
      )
    }
  }
  if (expected.clusterVersion !== undefined) {
    const cid =
      "clusterId" in op
        ? op.clusterId
        : "targetId" in op
          ? op.targetId
          : undefined
    if (cid) {
      const found = prevClusters.find((c) => c.id === cid)
      if (!found || found.version !== expected.clusterVersion) {
        throw new HttpOperationError(
          409,
          "Dữ liệu cụm đã thay đổi bởi phiên khác. Vui lòng tải lại.",
        )
      }
    }
  }
  if (expected.reportVersions) {
    for (const [rid, ver] of Object.entries(expected.reportVersions)) {
      const found = prevReports.find((r) => r.id === rid)
      if (!found || found.version !== ver) {
        throw new HttpOperationError(
          409,
          `Phản ánh ${rid} đã thay đổi bởi phiên khác. Vui lòng tải lại.`,
        )
      }
    }
  }
  if (expected.clusterVersions) {
    for (const [cid, ver] of Object.entries(expected.clusterVersions)) {
      const found = prevClusters.find((c) => c.id === cid)
      if (!found || found.version !== ver) {
        throw new HttpOperationError(
          409,
          `Cụm ${cid} đã thay đổi bởi phiên khác. Vui lòng tải lại.`,
        )
      }
    }
  }
}

export function executeOperation(
  db: DbConnection,
  actor: StaffAccount,
  op: Operation,
  expectedVersions: ExpectedVersions | undefined,
  now: Date,
) {
  const nowIso = now.toISOString()
  let resultLog: LogItem

  try {
    resultLog = db.transaction(() => {
      const unitSnapshot = loadUnitSnapshot(db, actor.unitId)
      const accountRows = db
        .prepare("SELECT data_json, version FROM accounts ORDER BY id ASC")
        .all() as { data_json: string; version: number }[]
      const prevAccounts = accountRows.map((a) => ({
        ...(JSON.parse(a.data_json) as StaffAccount),
        version: a.version,
      }))

      checkExpectedVersions(
        op,
        expectedVersions,
        unitSnapshot.reports,
        unitSnapshot.cases,
        unitSnapshot.clusters,
        prevAccounts,
      )

      const stripVersion = <T extends { version?: number }>(item: T) => {
        const copy = { ...item }
        delete copy.version
        return copy
      }

      const prevReportsRaw = unitSnapshot.reports.map(stripVersion)
      const prevCasesRaw = unitSnapshot.cases.map(stripVersion)
      const prevClustersRaw = unitSnapshot.clusters.map(stripVersion)
      const prevAccountsRaw = prevAccounts.map(stripVersion)

      const next = applyOperation(
        {
          reports: prevReportsRaw,
          cases: prevCasesRaw,
          accounts: prevAccountsRaw,
          clusters: prevClustersRaw,
        },
        actor.id,
        op,
        nowIso,
      )

      // Persist changed or new clusters first (reports/cases reference clusters)
      const prevClusterMap = new Map(prevClustersRaw.map((c) => [c.id, c]))
      const nextClusterIds = new Set((next.clusters || []).map((c) => c.id))
      for (const prevC of prevClustersRaw) {
        if (!nextClusterIds.has(prevC.id)) {
          db.prepare("DELETE FROM clusters WHERE id = ?").run(prevC.id)
        }
      }
      for (const c of next.clusters || []) {
        const old = prevClusterMap.get(c.id)
        if (!old) {
          db.prepare(
            `INSERT INTO clusters (id, name, risk, score, data_json, version, updated_at)
             VALUES (?, ?, ?, ?, ?, 1, ?)`,
          ).run(c.id, c.name, c.risk, c.score, JSON.stringify(c), nowIso)
        } else if (JSON.stringify(old) !== JSON.stringify(c)) {
          db.prepare(
            `UPDATE clusters
             SET name = ?, risk = ?, score = ?, data_json = ?, version = version + 1, updated_at = ?
             WHERE id = ?`,
          ).run(c.name, c.risk, c.score, JSON.stringify(c), nowIso, c.id)
        }
      }

      // Persist changed reports
      const prevReportMap = new Map(prevReportsRaw.map((r) => [r.id, r]))
      for (const r of next.reports) {
        const old = prevReportMap.get(r.id)
        if (!old || JSON.stringify(old) !== JSON.stringify(r)) {
          db.prepare(
            `UPDATE reports
             SET cluster_id = ?, account_norm = ?, phone_norm = ?, website_norm = ?,
                 amount = ?, updated_at = ?, data_json = ?, version = version + 1
             WHERE id = ?`,
          ).run(
            r.cluster || null,
            normalizeEntity("account", r.account),
            normalizeEntity("phone", r.phone),
            normalizeEntity("website", r.website),
            r.amount,
            r.updatedAt || nowIso,
            JSON.stringify(r),
            r.id,
          )
        }
      }

      // Persist changed or new cases + case_reports + versions
      const prevCaseMap = new Map(prevCasesRaw.map((c) => [c.id, c]))
      for (const c of next.cases) {
        const old = prevCaseMap.get(c.id)
        if (!old) {
          db.prepare(
            `INSERT INTO cases (id, unit_id, assigned_to, cluster_id, status, updated_at, data_json, version)
             VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
          ).run(
            c.id,
            c.unitId || UNIT,
            c.assignedTo || null,
            c.clusterId || null,
            c.status,
            c.updated,
            JSON.stringify(c),
          )
          for (const rid of c.reportIds) {
            db.prepare(
              "INSERT OR IGNORE INTO case_reports (case_id, report_id) VALUES (?, ?)",
            ).run(c.id, rid)
          }
          for (const v of c.reportVersions || []) {
            db.prepare(
              `INSERT INTO versions (id, case_id, version_no, state, updated_at, data_json)
               VALUES (?, ?, ?, ?, ?, ?)`,
            ).run(v.id, c.id, v.version, v.state, v.updated, JSON.stringify(v))
          }
        } else if (JSON.stringify(old) !== JSON.stringify(c)) {
          db.prepare(
            `UPDATE cases
             SET assigned_to = ?, cluster_id = ?, status = ?, updated_at = ?, data_json = ?, version = version + 1
             WHERE id = ?`,
          ).run(
            c.assignedTo || null,
            c.clusterId || null,
            c.status,
            c.updated,
            JSON.stringify(c),
            c.id,
          )
          db.prepare("DELETE FROM versions WHERE case_id = ?").run(c.id)
          for (const v of c.reportVersions || []) {
            db.prepare(
              `INSERT INTO versions (id, case_id, version_no, state, updated_at, data_json)
               VALUES (?, ?, ?, ?, ?, ?)`,
            ).run(v.id, c.id, v.version, v.state, v.updated, JSON.stringify(v))
          }
        }
      }

      // Persist changed accounts
      const prevAccountMap = new Map(prevAccountsRaw.map((a) => [a.id, a]))
      for (const a of next.accounts) {
        const old = prevAccountMap.get(a.id)
        if (!old || JSON.stringify(old) !== JSON.stringify(a)) {
          db.prepare(
            `UPDATE accounts
             SET name = ?, role = ?, unit_id = ?, active = ?, data_json = ?, version = version + 1, updated_at = ?
             WHERE id = ?`,
          ).run(
            a.name,
            a.role,
            a.unitId,
            a.active ? 1 : 0,
            JSON.stringify(a),
            nowIso,
            a.id,
          )
          if (!a.active) {
            db.prepare("DELETE FROM sessions WHERE account_id = ?").run(a.id)
          }
        }
      }

      insertLog(db, next.log)
      return next.log
    })
  } catch (err) {
    if (err instanceof HttpOperationError) throw err
    const msg = err instanceof Error ? err.message : "Thao tác bị từ chối."
    const errTarget =
      "id" in op
        ? op.id
        : "clusterId" in op
          ? op.clusterId
          : "targetId" in op
            ? op.targetId
            : "Cụm"
    insertLog(db, {
      unitId: actor.unitId,
      category: actor.role === "Quản trị hệ thống" ? "Quản trị" : "Nghiệp vụ",
      time: nowIso,
      user: actor.id,
      role: actor.role,
      action: "Thao tác bị từ chối",
      target: errTarget,
      result: "Bị từ chối",
      detail: msg,
    })
    throw new HttpOperationError(classifyOperationError(msg), msg)
  }

  return {
    ok: true,
    log: resultLog,
    ...getPermittedReadState(db, actor, now),
  }
}

export function createIntakeReport(
  db: DbConnection,
  actor: StaffAccount,
  payload: IntakePayload,
  now: Date,
) {
  const nowIso = now.toISOString()
  if (!permit(actor, "report.create")) {
    const msg = "Tài khoản không có quyền tạo phản ánh."
    insertLog(db, {
      unitId: actor.unitId,
      category: "Nghiệp vụ",
      time: nowIso,
      user: actor.id,
      role: actor.role,
      action: "Thao tác bị từ chối",
      target: "PA-NEW",
      result: "Bị từ chối",
      detail: msg,
    })
    throw new HttpOperationError(403, msg)
  }

  if (
    !payload.report.title.trim() ||
    !payload.report.content.trim() ||
    !Number.isFinite(payload.report.amount) ||
    payload.report.amount < 0 ||
    (payload.report.transferStatus === "Có" && payload.report.amount <= 0)
  ) {
    throw new HttpOperationError(
      400,
      "Kiểm tra tiêu đề, nội dung và số tiền trước khi gửi.",
    )
  }

  const created = db.transaction(() => {
    const rows = db
      .prepare("SELECT data_json FROM reports ORDER BY id ASC")
      .all() as { data_json: string }[]
    const allReports = rows.map((r) => JSON.parse(r.data_json) as Report)

    if (payload.sample && allReports.some((r) => r.id === "PA-013")) {
      throw new HttpOperationError(409, "Tình huống mẫu đã được tạo.")
    }

    const built = buildSubmittedReport(
      payload,
      allReports,
      actor,
      samplePeople("PA-013")?.people,
    )
    const report: Report = {
      ...built,
      receivedAt: nowIso,
      occurredAt: payload.report.occurredAt || nowIso,
      updatedAt: nowIso,
    }

    db.prepare(
      `INSERT INTO reports (
        id, unit_id, submitted_by, cluster_id,
        account_norm, phone_norm, website_norm,
        amount, received_at, updated_at, data_json, version
      ) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, 1)`,
    ).run(
      report.id,
      report.unitId || UNIT,
      report.submittedBy || null,
      normalizeEntity("account", report.account),
      normalizeEntity("phone", report.phone),
      normalizeEntity("website", report.website),
      report.amount,
      nowIso,
      nowIso,
      JSON.stringify(report),
    )

    const log: LogItem = {
      time: nowIso,
      user: actor.id,
      role: actor.role,
      unitId: actor.unitId,
      category: "Nghiệp vụ",
      action: "Tạo phản ánh",
      target: report.id,
      result: "Thành công",
      detail: `${report.amount} triệu; chờ tiếp nhận, chưa liên kết.`,
    }
    insertLog(db, log)
    return { report, log }
  })

  return {
    report: { ...maskReport(created.report), version: 1 },
    log: created.log,
  }
}

export function revealReportField(
  db: DbConnection,
  actor: StaffAccount,
  reportId: string,
  field:
    | "senderContact"
    | "people.email"
    | "socialAccount"
    | "people.subjectSocial"
    | "phone"
    | "account",
  label: string,
  now: Date,
) {
  const snapshot = loadUnitSnapshot(db, actor.unitId)
  const report = snapshot.reports.find((r) => r.id === reportId)
  if (!report || !permit(actor, "sensitive.read", report, snapshot.cases)) {
    throw new HttpOperationError(
      404,
      "Không tìm thấy phản ánh hoặc không có quyền xem thông tin.",
    )
  }

  const p = reportPeople(report)
  let value: string | undefined
  switch (field) {
    case "senderContact":
      value = p.senderContact
      break
    case "people.email":
      value = p.email
      break
    case "socialAccount":
      value = report.socialAccount || p.subjectSocial
      break
    case "people.subjectSocial":
      value = p.subjectSocial || report.socialAccount
      break
    case "phone":
      value = report.phone
      break
    case "account":
      value = report.account
      break
  }

  const log: LogItem = {
    time: now.toISOString(),
    user: actor.id,
    role: actor.role,
    unitId: actor.unitId,
    category: "Nghiệp vụ",
    action: "Xem thông tin đã che",
    target: report.id,
    result: "Thành công",
    detail: label,
  }
  insertLog(db, log)

  return {
    field,
    value: value || null,
    log,
  }
}

export function resetDemoData(
  db: DbConnection,
  actor: StaffAccount,
  now: Date,
  config: AppConfig,
) {
  if (!permit(actor, "account.manage")) {
    throw new HttpOperationError(
      403,
      "Chỉ quản trị hệ thống được đặt lại dữ liệu thử nghiệm.",
    )
  }
  if (config.nodeEnv === "production") {
    throw new HttpOperationError(
      403,
      "Không được phép đặt lại dữ liệu mẫu trong môi trường production.",
    )
  }

  const seedNow = new Date(config.demoSeedNow)
  const sample = makeSampleData(seedNow)
  const reports = sample.reports.map(migrateReport)
  const cases = sample.cases.map(migrateCase)
  const nowIso = now.toISOString()

  db.transaction(() => {
    db.exec("DELETE FROM versions;")
    db.exec("DELETE FROM case_reports;")
    db.exec("DELETE FROM cases;")
    db.exec("DELETE FROM reports;")
    db.exec("DELETE FROM clusters;")

    const insertCluster = db.prepare(
      `INSERT INTO clusters (id, name, risk, score, data_json, version, updated_at)
       VALUES (?, ?, ?, ?, ?, 1, ?)`,
    )
    for (const cl of clusterSeeds) {
      insertCluster.run(
        cl.id,
        cl.name,
        cl.risk,
        cl.score,
        JSON.stringify(cl),
        nowIso,
      )
    }

    const insertReport = db.prepare(
      `INSERT INTO reports (
        id, unit_id, submitted_by, cluster_id,
        account_norm, phone_norm, website_norm,
        amount, received_at, updated_at, data_json, version
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
    )
    for (const r of reports) {
      insertReport.run(
        r.id,
        r.unitId || UNIT,
        r.submittedBy || null,
        r.cluster || null,
        normalizeEntity("account", r.account),
        normalizeEntity("phone", r.phone),
        normalizeEntity("website", r.website),
        r.amount,
        r.receivedAt || null,
        r.updatedAt || null,
        JSON.stringify(r),
      )
    }

    const insertCase = db.prepare(
      `INSERT INTO cases (id, unit_id, assigned_to, cluster_id, status, updated_at, data_json, version)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
    )
    const insertCaseReport = db.prepare(
      "INSERT INTO case_reports (case_id, report_id) VALUES (?, ?)",
    )
    for (const c of cases) {
      insertCase.run(
        c.id,
        c.unitId || UNIT,
        c.assignedTo || null,
        c.clusterId || null,
        c.status,
        c.updated,
        JSON.stringify(c),
      )
      for (const rid of c.reportIds) {
        insertCaseReport.run(c.id, rid)
      }
    }

    appendAuthLog(
      db,
      {
        unitId: actor.unitId,
        category: "Quản trị",
        user: actor.id,
        role: actor.role,
        action: "Đặt lại dữ liệu thử nghiệm",
        target: "Dữ liệu thử nghiệm",
        result: "Thành công",
      },
      now,
    )
  })

  return {
    ok: true,
    ...getPermittedReadState(db, actor, now),
  }
}
