export type LogItem = {
  unitId?: string
  category?: "Nghiệp vụ" | "Quản trị"
  time: string
  user: string
  role: string
  action: string
  target: string
  result: string
  detail?: string
}
