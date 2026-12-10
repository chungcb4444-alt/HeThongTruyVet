export type RiskLevel = "Cao" | "Trung bình" | "Thấp"

export type Cluster = {
  id: string
  name: string
  risk: RiskLevel
  score: number
}

export type AlertItem = {
  id: string
  subjectId: string
  clusterId?: string
  reportId?: string
  title: string
  level: RiskLevel
  score: number
  description: string
}
