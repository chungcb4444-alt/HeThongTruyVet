import type { Cluster, Report } from "./types/index.ts"
import { normalizeEntity } from "./entity.ts"
import { assertValidDate, scoreClusterRisk } from "./riskScoring.ts"

export const CLUSTER_ENTITY_KEYS = ["account", "phone", "website"] as const

export type ConnectedComponent = {
  reportIds: string[]
  sharedEntities: { key: (typeof CLUSTER_ENTITY_KEYS)[number]; value: string }[]
  totalAmount: number
}

/** Group reports into connected components based on shared normalized entities. */
export function buildConnectedComponents(reports: Report[]): ConnectedComponent[] {
  const entityToReports = new Map<string, number[]>()
  const entityLabels = new Map<
    string,
    { key: (typeof CLUSTER_ENTITY_KEYS)[number]; value: string }
  >()

  reports.forEach((r, idx) => {
    for (const key of CLUSTER_ENTITY_KEYS) {
      const raw = r[key]?.trim()
      const norm = normalizeEntity(key, raw)
      if (!raw || !norm) continue
      const token = `${key}:${norm}`
      if (!entityLabels.has(token)) entityLabels.set(token, { key, value: raw })
      const list = entityToReports.get(token)
      if (list) list.push(idx)
      else entityToReports.set(token, [idx])
    }
  })

  const adj = reports.map(() => new Set<number>())
  for (const indices of entityToReports.values()) {
    if (indices.length < 2) continue
    for (let i = 0; i < indices.length; i++) {
      const a = indices[i]
      if (a === undefined) continue
      for (let j = i + 1; j < indices.length; j++) {
        const b = indices[j]
        if (b === undefined) continue
        adj[a]?.add(b)
        adj[b]?.add(a)
      }
    }
  }

  const visited = new Set<number>()
  const components: ConnectedComponent[] = []
  for (let i = 0; i < reports.length; i++) {
    if (visited.has(i)) continue
    const queue = [i]
    const group: number[] = []
    visited.add(i)
    while (queue.length) {
      const curr = queue.shift()!
      group.push(curr)
      for (const next of adj[curr] || []) {
        if (!visited.has(next)) {
          visited.add(next)
          queue.push(next)
        }
      }
    }
    if (group.length < 2) continue
    const groupSet = new Set(group)
    const sharedEntities: ConnectedComponent["sharedEntities"] = []
    for (const [token, indices] of entityToReports.entries()) {
      const hits = indices.filter((idx) => groupSet.has(idx))
      if (hits.length >= 2) {
        const meta = entityLabels.get(token)
        if (meta) sharedEntities.push(meta)
      }
    }
    components.push({
      reportIds: group.flatMap((idx) => (reports[idx] ? [reports[idx].id] : [])),
      sharedEntities,
      totalAmount: group.reduce((sum, idx) => sum + (reports[idx]?.amount ?? 0), 0),
    })
  }
  return components
}

export function nextClusterId(clusters: Cluster[], reports: Report[]): string {
  const maxNum = Math.max(
    0,
    ...clusters.map((c) => Number(c.id.match(/^CUM-(\d+)$/)?.[1]) || 0),
    ...reports.map((r) => Number(r.cluster?.match(/^CUM-(\d+)$/)?.[1]) || 0),
  )
  return `CUM-${String(maxNum + 1).padStart(3, "0")}`
}

/** Merge stored cluster metadata with any cluster IDs present on reports and compute dynamic risk scores. */
export function deriveClusters(
  reports: Report[],
  storedClusters: Cluster[],
  now: Date,
): Cluster[] {
  assertValidDate(now, "Thời điểm tổng hợp cụm")
  const byId = new Map<string, Cluster>()
  for (const c of storedClusters) byId.set(c.id, c)
  for (const r of reports) {
    if (r.cluster && !byId.has(r.cluster)) {
      byId.set(r.cluster, {
        id: r.cluster,
        name: `Cụm liên kết ${r.cluster}`,
        risk: "Trung bình",
        score: 50,
      })
    }
  }
  return Array.from(byId.values()).map((c) => {
    const memberReports = reports.filter((r) => r.cluster === c.id)
    if (!memberReports.length) return { ...c, score: 0, risk: "Thấp" }
    const computed = scoreClusterRisk(memberReports, now)
    return {
      ...c,
      score: computed.score,
      risk: computed.level,
    }
  })
}
