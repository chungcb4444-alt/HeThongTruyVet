import {
  type AlertItem,
  type CaseFile,
  type Cluster,
  type LogItem,
  type Report,
  type StaffAccount,
  canReadCase,
  canReadReport,
  deriveClusters,
  getAlerts,
  normalizeEntity,
  permit,
  screenAllowed,
  visibleLogs,
} from "@scamgraph/domain"
import type { DbConnection } from "../db/connection.ts"
import { maskCase, maskReport } from "./masking.ts"

export type Versioned<T> = T & { version: number }

export type UnitSnapshot = {
  reports: Versioned<Report>[]
  cases: Versioned<CaseFile>[]
  clusters: Versioned<Cluster>[]
  logs: LogItem[]
}

export function loadUnitSnapshot(
  db: DbConnection,
  unitId: string,
): UnitSnapshot {
  const reportRows = db
    .prepare(
      "SELECT data_json, version FROM reports WHERE unit_id = ? ORDER BY received_at DESC, id ASC",
    )
    .all(unitId) as { data_json: string; version: number }[]

  const caseRows = db
    .prepare(
      "SELECT data_json, version FROM cases WHERE unit_id = ? ORDER BY updated_at DESC, id ASC",
    )
    .all(unitId) as { data_json: string; version: number }[]

  const clusterRows = db
    .prepare("SELECT data_json, version FROM clusters ORDER BY id ASC")
    .all() as { data_json: string; version: number }[]

  const logRows = db
    .prepare("SELECT data_json FROM logs WHERE unit_id = ? ORDER BY seq DESC LIMIT 300")
    .all(unitId) as { data_json: string }[]

  return {
    reports: reportRows.map((r) => ({
      ...(JSON.parse(r.data_json) as Report),
      version: r.version,
    })),
    cases: caseRows.map((c) => ({
      ...(JSON.parse(c.data_json) as CaseFile),
      version: c.version,
    })),
    clusters: clusterRows.map((c) => ({
      ...(JSON.parse(c.data_json) as Cluster),
      version: c.version,
    })),
    logs: logRows.map((l) => JSON.parse(l.data_json) as LogItem),
  }
}

export function getPermittedReadState(
  db: DbConnection,
  actor: StaffAccount,
  now: Date,
) {
  const snapshot = loadUnitSnapshot(db, actor.unitId)
  const unitClusters = deriveClusters(
    snapshot.reports,
    snapshot.clusters,
    now,
  ).map((c) => {
    const stored = snapshot.clusters.find((s) => s.id === c.id)
    return { ...c, version: stored?.version ?? 1 }
  })
  const unitAlerts = getAlerts(snapshot.reports, unitClusters, now)

  const permittedReports = snapshot.reports
    .filter((r) => canReadReport(actor, r, snapshot.cases))
    .map((r) => ({ ...maskReport(r), version: r.version }))

  const permittedReportIds = new Set(permittedReports.map((r) => r.id))

  const permittedCases = snapshot.cases
    .filter((c) => canReadCase(actor, c))
    .map((c) => ({ ...maskCase(c), version: c.version }))

  const permittedClusters = screenAllowed(actor, "graph")
    ? unitClusters.filter((c) =>
        permittedReports.some((r) => r.cluster === c.id),
      )
    : []

  const permittedAlerts: AlertItem[] = screenAllowed(actor, "alerts")
    ? unitAlerts.filter((a) =>
        a.clusterId
          ? permittedReports.some((r) => r.cluster === a.clusterId)
          : Boolean(a.reportId && permittedReportIds.has(a.reportId)),
      )
    : []

  const permittedLogs = visibleLogs(actor, snapshot.logs)

  const accountsSummary = permit(actor, "account.manage")
    ? (
        db
          .prepare("SELECT data_json, version FROM accounts ORDER BY id ASC")
          .all() as { data_json: string; version: number }[]
      ).map((a) => ({
        ...(JSON.parse(a.data_json) as StaffAccount),
        version: a.version,
      }))
    : []

  return {
    reports: permittedReports,
    cases: permittedCases,
    clusters: permittedClusters,
    alerts: permittedAlerts,
    logs: permittedLogs,
    accounts: accountsSummary,
  }
}

export function filterReports(
  reports: Versioned<Report>[],
  filters: {
    q?: string
    status?: string
    clusterId?: string
    account?: string
    phone?: string
    limit: number
  },
): { items: Versioned<Report>[]; total: number } {
  const normAccount = filters.account
    ? normalizeEntity("account", filters.account)
    : ""
  const normPhone = filters.phone ? normalizeEntity("phone", filters.phone) : ""
  const q = filters.q?.trim().toLowerCase() || ""

  const matched = reports.filter((r) => {
    if (filters.status && r.status !== filters.status && r.intakeStatus !== filters.status && r.analysisStatus !== filters.status) {
      return false
    }
    if (filters.clusterId && r.cluster !== filters.clusterId) {
      return false
    }
    if (q) {
      const hay = `${r.id} ${r.title} ${r.area} ${r.behavior} ${r.source}`.toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })

  // Note: for exact account/phone matching, filter against raw DB index before masking!
  void normAccount
  void normPhone
  return {
    total: matched.length,
    items: matched.slice(0, filters.limit),
  }
}

export function searchReportsWithExactEntity(
  db: DbConnection,
  actor: StaffAccount,
  filters: {
    q?: string
    status?: string
    clusterId?: string
    account?: string
    phone?: string
    limit: number
  },
): { items: Versioned<Report>[]; total: number } {
  const snapshot = loadUnitSnapshot(db, actor.unitId)
  const normAccount = filters.account
    ? normalizeEntity("account", filters.account)
    : ""
  const normPhone = filters.phone ? normalizeEntity("phone", filters.phone) : ""
  const q = filters.q?.trim().toLowerCase() || ""

  const matched = snapshot.reports
    .filter((r) => canReadReport(actor, r, snapshot.cases))
    .filter((r) => {
      if (
        filters.status &&
        r.status !== filters.status &&
        r.intakeStatus !== filters.status &&
        r.analysisStatus !== filters.status
      ) {
        return false
      }
      if (filters.clusterId && r.cluster !== filters.clusterId) {
        return false
      }
      if (normAccount && normalizeEntity("account", r.account) !== normAccount) {
        return false
      }
      if (normPhone && normalizeEntity("phone", r.phone) !== normPhone) {
        return false
      }
      if (q) {
        const hay = `${r.id} ${r.title} ${r.area} ${r.behavior} ${r.source}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
    .map((r) => ({ ...maskReport(r), version: r.version }))

  return {
    total: matched.length,
    items: matched.slice(0, filters.limit),
  }
}
