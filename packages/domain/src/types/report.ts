import type { ActionStamp } from "./account.ts"
import type { RiskLevel } from "./cluster.ts"

export type IntakeStatus =
  | "Mới tiếp nhận"
  | "Đang kiểm tra"
  | "Chờ bổ sung"
  | "Chuyển phân tích"
  | "Không hợp lệ"

export type AnalysisStatus = "Chờ phân tích" | "Đang phân tích" | "Đã kiểm tra"

export type ReportStatus =
  | IntakeStatus
  | AnalysisStatus
  | "Chờ kiểm tra"
  | "Đã phân tích"
  | "Cần xác minh"
  | "Có liên quan"

export type Report = {
  receiptWorkflow?: 2
  intakeReceipt?: ActionStamp
  unitId?: string
  intakeStatus?: IntakeStatus
  intakeNote?: string
  supplementRequest?: string
  supplements?: {
    id: string
    time: string
    author: string
    content: string
    attachment: boolean
  }[]
  analysisAssignee?: string
  analysisStatus?: AnalysisStatus
  analysisNote?: string
  id: string
  title: string
  source: string
  area: string
  time?: string
  occurredAt?: string
  receivedAt?: string
  updatedAt?: string
  timeMigration?: string
  amount: number
  status: ReportStatus
  senderName?: string
  senderContact?: string
  people?: {
    birthYear?: number
    residence?: string
    email?: string
    capacity?: string
    subjectName?: string
    subjectSocial?: string
    currentSituation?: string
    followUp?: string
  }
  submittedBy?: string
  sourceOther?: string
  behaviorOther?: string
  initialBehavior?: string
  initialBehaviorOther?: string
  occurredTimeUnknown?: boolean
  transferStatus?: "Có" | "Không" | "Chưa rõ"
  socialAccount?: string
  behavior: string
  content: string
  account?: string
  bank?: string
  phone?: string
  website?: string
  cluster?: string
  extracted?: boolean
  reviewed?: boolean
  rejectedClusters?: string[]
  attachment?: boolean
}

export type ReportVersion = {
  id: string
  version: number
  state: "Bản nháp" | "Chờ xem xét" | "Yêu cầu chỉnh sửa" | "Đã phê duyệt"
  author: string
  updated: string
  submittedAt?: string
  reviewedAt?: string
  reviewer?: string
  reviewNote?: string
  content: string
  previousSubmissions?: {
    author: string
    content: string
    snapshot: ReportVersion["snapshot"]
    submittedAt?: string
    reviewedAt?: string
    reviewer?: string
    reviewNote?: string
    state: ReportVersion["state"]
    updated: string
  }[]
  snapshot: {
    caseId: string
    name: string
    status: "Mới tạo" | "Đang xác minh" | "Chờ bổ sung" | "Hoàn tất phân tích" | "Đã đóng"
    priority: RiskLevel
    officer: string
    note: string
    reportIds: string[]
    reports: Report[]
  }
}
