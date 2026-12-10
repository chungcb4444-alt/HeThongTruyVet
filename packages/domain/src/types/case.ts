import type { ActionStamp } from "./account.ts"
import type { RiskLevel } from "./cluster.ts"
import type { ReportVersion } from "./report.ts"

export type CaseStatus =
  | "Mới tạo"
  | "Đang xác minh"
  | "Chờ bổ sung"
  | "Hoàn tất phân tích"
  | "Đã đóng"

export type CasePriority = RiskLevel

export type CaseAssignment = {
  id: string
  assignee: string
  assigneeName?: string
  assigned: ActionStamp
  received?: ActionStamp
}

export type CaseMessageVersion = {
  recipientId: string
  version: number
  content: string
  state:
    | "Bản nháp"
    | "Đã gửi"
    | "Đã tiếp nhận"
    | "Yêu cầu chỉnh sửa"
    | "Đã duyệt"
    | "Không chấp thuận"
  created: ActionStamp
  submitted?: ActionStamp
  received?: ActionStamp
  decision?: { actor: ActionStamp; reason: string }
}

export type CaseMessage = {
  id: string
  kind: "Ghi chú" | "Kiến nghị"
  recipientId: string
  requiresReceipt: boolean
  versions: CaseMessageVersion[]
}

export type CaseFile = {
  receiptWorkflow?: 2
  assignments?: CaseAssignment[]
  messages?: CaseMessage[]
  unitId?: string
  assignedTo?: string
  directives?: { time: string; author: string; content: string }[]
  workItems?: {
    time: string
    author: string
    content: string
    attachment: boolean
    kind: "Tiến độ" | "Yêu cầu xem xét lại"
    requestId?: string
    requestState?: "Chờ tiếp nhận" | "Đang xử lý" | "Đã hoàn thành"
    received?: ActionStamp
    response?: { actor: ActionStamp; content: string }
  }[]
  reportVersions?: ReportVersion[]
  id: string
  name: string
  priority: CasePriority
  officer: string
  status: CaseStatus
  updated: string
  note: string
  reportIds: string[]
  clusterId?: string
  history: string[]
}
