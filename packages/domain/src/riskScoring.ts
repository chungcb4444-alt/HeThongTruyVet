import type { AlertItem, Cluster, Report } from "./types/index.ts"
import { normalizeEntity } from "./entity.ts"

const LINK_KEYS = ["account", "phone", "website"] as const

export type RiskAssessment = {
  score: number
  level: "Cao" | "Trung bình" | "Thấp"
  sharedEntityCount: number
  totalAmount: number
  latestReceivedAt: string
  factors: [string, string][]
}

export function assertValidDate(value: Date, label = "Thời gian"): Date {
  if (!(value instanceof Date) || !Number.isFinite(value.getTime())) {
    throw Error(`${label} không hợp lệ.`)
  }
  return value
}

/** Calculate dynamic risk score and factor breakdown from real cluster reports. */
export function scoreClusterRisk(
  clusterReports: Report[],
  now: Date,
): RiskAssessment {
  assertValidDate(now, "Thời điểm đánh giá rủi ro")
  const totalAmount = clusterReports.reduce((sum, r) => sum + r.amount, 0)
  const entityCounts = new Map<string, number>()
  for (const r of clusterReports) {
    const seenInReport = new Set<string>()
    for (const key of LINK_KEYS) {
      const norm = normalizeEntity(key, r[key])
      if (!norm) continue
      const token = `${key}:${norm}`
      if (seenInReport.has(token)) continue
      seenInReport.add(token)
      entityCounts.set(token, (entityCounts.get(token) || 0) + 1)
    }
  }
  const sharedEntityCount = Array.from(entityCounts.values()).filter(
    (count) => count >= 2,
  ).length

  const reportPts = Math.min(35, clusterReports.length * 10)
  const entityPts = sharedEntityCount
    ? Math.min(30, sharedEntityCount * 12)
    : Math.min(12, entityCounts.size * 4)
  const amountPts = Math.min(25, Math.round(totalAmount / 2))

  const latestReceivedAt =
    clusterReports
      .map((r) => r.receivedAt || "")
      .filter(Boolean)
      .sort()
      .at(-1) || ""
  const latestMs = latestReceivedAt ? new Date(latestReceivedAt).getTime() : NaN
  const ageDays = Number.isFinite(latestMs)
    ? Math.max(0, (now.getTime() - latestMs) / 86400000)
    : 30
  const recencyPts = ageDays <= 2 ? 10 : ageDays <= 7 ? 6 : 2

  const score = Math.min(100, reportPts + entityPts + amountPts + recencyPts)
  const level: RiskAssessment["level"] =
    score >= 70 ? "Cao" : score >= 45 ? "Trung bình" : "Thấp"

  const factors: [string, string][] = [
    [
      `Có ${clusterReports.length} phản ánh liên quan trong cụm`,
      `${reportPts} điểm`,
    ],
    [
      sharedEntityCount
        ? `Phát hiện ${sharedEntityCount} thực thể trùng khớp lặp lại`
        : `Ghi nhận ${entityCounts.size} thực thể độc lập`,
      `${entityPts} điểm`,
    ],
    [
      `Tổng thiệt hại ghi nhận ${totalAmount} triệu đồng`,
      `${amountPts} điểm`,
    ],
    [
      ageDays <= 2
        ? "Phát sinh phản ánh mới trong 48 giờ gần nhất"
        : ageDays <= 7
          ? "Phát sinh phản ánh trong 7 ngày gần nhất"
          : "Dữ liệu phát sinh trên 7 ngày",
      `${recencyPts} điểm`,
    ],
  ]

  return {
    score,
    level,
    sharedEntityCount,
    totalAmount,
    latestReceivedAt,
    factors,
  }
}

export function scoreStandaloneReport(report: Report): {
  score: number
  level: "Cao" | "Trung bình" | "Thấp"
  factors: [string, string][]
} {
  const amountPts = Math.min(70, Math.round(report.amount * 0.8))
  const basePts = 12
  const score = Math.min(100, basePts + amountPts)
  const level = score >= 70 ? "Cao" : score >= 45 ? "Trung bình" : "Thấp"
  return {
    score,
    level,
    factors: [
      [
        `Số tiền phản ánh ${report.amount} triệu đồng cần ưu tiên rà soát`,
        `${amountPts} điểm`,
      ],
      ["Phản ánh độc lập chưa liên kết cụm", `${basePts} điểm`],
    ],
  }
}

/** Build dynamic alerts from real clusters and high-value unlinked reports. */
export function buildDynamicAlerts(
  reports: Report[],
  clusters: Cluster[],
  now: Date,
): AlertItem[] {
  assertValidDate(now, "Thời điểm tạo cảnh báo")
  const clusterAlerts: AlertItem[] = clusters
    .map((cluster, idx): AlertItem | null => {
      const members = reports.filter((r) => r.cluster === cluster.id)
      if (!members.length) return null
      const assessment = scoreClusterRisk(members, now)
      return {
        id: `CB-${String(idx + 1).padStart(3, "0")}`,
        subjectId: cluster.id,
        clusterId: cluster.id,
        title:
          assessment.sharedEntityCount >= 2
            ? "Cụm có nhiều thực thể trùng khớp"
            : "Cụm phản ánh có liên kết chung",
        level: assessment.level,
        score: assessment.score,
        description: `${members.length} phản ánh · ${assessment.sharedEntityCount} thực thể dùng chung · ${assessment.totalAmount} triệu đồng.`,
      }
    })
    .filter((item): item is AlertItem => item !== null)

  let nextIdx = clusterAlerts.length + 1
  const standaloneAlerts: AlertItem[] = reports
    .filter((r) => !r.cluster && r.amount >= 20)
    .map((r) => {
      const assessed = scoreStandaloneReport(r)
      return {
        id: `CB-${String(nextIdx++).padStart(3, "0")}`,
        subjectId: r.id,
        reportId: r.id,
        title: "Số tiền phản ánh đáng chú ý",
        level: assessed.level,
        score: assessed.score,
        description: `Phản ánh độc lập ${r.amount} triệu đồng cần tiếp tục theo dõi.`,
      }
    })

  return [...clusterAlerts, ...standaloneAlerts].sort(
    (a, b) => b.score - a.score,
  )
}
