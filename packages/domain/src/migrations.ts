import type { CaseFile, Report } from "./types/index.ts"
import { R, UNIT, accountSeeds, formerStaffNames } from "./accountSeeds.ts"

export function migrateReport(r: Report): Report {
  return {
    ...r,
    unitId: r.unitId || UNIT,
    intakeStatus:
      r.intakeStatus ||
      (r.reviewed ||
      r.cluster ||
      !["Mới tiếp nhận", "Chờ kiểm tra", "Không hợp lệ"].includes(r.status)
        ? "Chuyển phân tích"
        : r.status === "Không hợp lệ"
          ? "Không hợp lệ"
          : "Mới tiếp nhận"),
    analysisStatus:
      r.analysisStatus ||
      (r.reviewed
        ? "Đã kiểm tra"
        : r.cluster
          ? "Đang phân tích"
          : "Chờ phân tích"),
    analysisAssignee:
      r.analysisAssignee ||
      (r.cluster || r.reviewed ? "phan.tich.demo" : undefined),
  }
}

export function migrateCase(c: CaseFile): CaseFile {
  const known = accountSeeds.find(
    (a) => a.kind === "staff" && a.role === R.worker && a.name === c.officer,
  )
  return {
    ...c,
    officer: formerStaffNames[c.officer] || c.officer,
    unitId: c.unitId || UNIT,
    assignedTo: c.assignedTo || known?.id,
    reportVersions: c.reportVersions || [],
    directives: c.directives || [],
    workItems: c.workItems || [],
  }
}
