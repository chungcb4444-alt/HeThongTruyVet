import {
  UNIT,
  accountSeeds,
  clusters,
  makeSampleData,
  migrateCase,
  migrateReport,
  normalizeEntity,
} from "@scamgraph/domain"
import { loadConfig } from "../config.ts"
import { openDatabase, type DbConnection } from "./connection.ts"
import { applySchema } from "./schema.ts"
import { hashPassword } from "../services/password.ts"

export async function seedDatabase(
  db: DbConnection,
  options: {
    now: Date
    defaultPassword: string
    nodeEnv: "development" | "test" | "production"
  },
): Promise<void> {
  if (options.nodeEnv === "production") {
    throw Error("Từ chối chạy seed dữ liệu mẫu khi NODE_ENV=production.")
  }

  applySchema(db)

  const sample = makeSampleData(options.now)
  const reports = sample.reports.map(migrateReport)
  const cases = sample.cases.map(migrateCase)
  const nowIso = options.now.toISOString()

  const passwordHashes = new Map<string, string>()
  for (const acc of accountSeeds) {
    passwordHashes.set(acc.id, await hashPassword(options.defaultPassword))
  }

  db.transaction(() => {
    db.exec("DELETE FROM sessions;")
    db.exec("DELETE FROM versions;")
    db.exec("DELETE FROM case_reports;")
    db.exec("DELETE FROM cases;")
    db.exec("DELETE FROM reports;")
    db.exec("DELETE FROM clusters;")
    db.exec("DELETE FROM logs;")
    db.exec("DELETE FROM accounts;")

    const insertAccount = db.prepare(`
      INSERT INTO accounts (id, name, role, unit_id, kind, active, password_hash, data_json, version, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `)
    for (const acc of accountSeeds) {
      insertAccount.run(
        acc.id,
        acc.name,
        acc.role,
        acc.unitId,
        acc.kind,
        acc.active ? 1 : 0,
        passwordHashes.get(acc.id)!,
        JSON.stringify(acc),
        nowIso,
      )
    }

    const insertCluster = db.prepare(`
      INSERT INTO clusters (id, name, risk, score, data_json, version, updated_at)
      VALUES (?, ?, ?, ?, ?, 1, ?)
    `)
    for (const cl of clusters) {
      insertCluster.run(
        cl.id,
        cl.name,
        cl.risk,
        cl.score,
        JSON.stringify(cl),
        nowIso,
      )
    }

    const insertReport = db.prepare(`
      INSERT INTO reports (
        id, unit_id, submitted_by, cluster_id,
        account_norm, phone_norm, website_norm,
        amount, received_at, updated_at, data_json, version
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    `)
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

    const insertCase = db.prepare(`
      INSERT INTO cases (id, unit_id, assigned_to, cluster_id, status, updated_at, data_json, version)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1)
    `)
    const insertCaseReport = db.prepare(`
      INSERT INTO case_reports (case_id, report_id) VALUES (?, ?)
    `)
    const insertVersion = db.prepare(`
      INSERT INTO versions (id, case_id, version_no, state, updated_at, data_json)
      VALUES (?, ?, ?, ?, ?, ?)
    `)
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
      for (const v of c.reportVersions || []) {
        insertVersion.run(v.id, c.id, v.version, v.state, v.updated, JSON.stringify(v))
      }
    }

    const insertLog = db.prepare(`
      INSERT INTO logs (unit_id, category, time, user_id, role, action, target, result, data_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    for (const l of sample.logs) {
      insertLog.run(
        l.unitId || UNIT,
        l.category || "Nghiệp vụ",
        l.time,
        l.user,
        l.role,
        l.action,
        l.target,
        l.result,
        JSON.stringify(l),
      )
    }
  })
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, "/")}`) {
  const cfg = loadConfig()
  const db = openDatabase(cfg.databasePath)
  try {
    await seedDatabase(db, {
      now: new Date(cfg.demoSeedNow),
      defaultPassword: cfg.demoDefaultPassword,
      nodeEnv: cfg.nodeEnv,
    })
    console.log("Seed dữ liệu mẫu hoàn tất:", cfg.databasePath)
  } finally {
    db.close()
  }
}
