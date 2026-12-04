import { useState, type ReactNode } from "react"
import type { Report, StaffAccount } from "../../types/types"
import {
  Button,
  Card,
  Field,
  FilterChips,
  FilterField,
  PageHeader,
  type FilterChipItem,
} from "../../components/common"
import { R } from "../authentication/access"
import { dayKey } from "../../utils/demoTime"
import { reportTypeLabel } from "./intakeModel"
import { reportSearchText } from "./reportPeople"
import { reportStages } from "./reportStages"
import ReportTable from "./ReportTable"
import type { ReportSection } from "./ReportTabs"

export default function Reports({
  citizen,
  actor,
  canCreate,
  reports,
  summary,
  onNew,
  onOpen,
}: {
  citizen: boolean
  actor: StaffAccount
  canCreate: boolean
  reports: Report[]
  summary: ReactNode
  onNew: () => void
  onOpen: (id: string, section?: ReportSection) => void
}) {
  const [queue, setQueue] = useState(
    actor.role === R.analyst
      ? "mine"
      : actor.role === R.reception
        ? "waiting"
        : "all",
  )
  const [receiptFilter, setReceiptFilter] = useState("")
  const [advanced, setAdvanced] = useState(false)
  const [query, setQuery] = useState("")
  const [status, setStatus] = useState("Tất cả trạng thái")
  const [behavior, setBehavior] = useState("Tất cả loại phản ánh")
  const [from, setFrom] = useState("")
  const [to, setTo] = useState("")
  const [source, setSource] = useState("")
  const [area, setArea] = useState("")
  const intakeFilter = actor.kind === "citizen" || actor.role === R.reception
  const statusOptions = intakeFilter
    ? [
        "Tất cả trạng thái",
        "Mới tiếp nhận",
        "Đang kiểm tra",
        "Chờ bổ sung",
        "Chuyển phân tích",
        "Không hợp lệ",
      ]
    : ["Tất cả trạng thái", "Chờ phân tích", "Đang phân tích", "Đã kiểm tra"]
  const statusOf = (r: Report) =>
    intakeFilter ? reportStages(r).intake : reportStages(r).analysis
  const filtered = reports.filter(
    (r) =>
      (queue === "all" ||
        (queue === "waiting"
          ? ["Mới tiếp nhận", "Đang kiểm tra", "Chờ bổ sung"].includes(
              r.intakeStatus || "",
            )
          : r.intakeStatus === "Chuyển phân tích" &&
            (!r.analysisAssignee || r.analysisAssignee === actor.id))) &&
      reportSearchText(r).includes(
        query
          .trim()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/đ/gi, "d")
          .toLowerCase(),
      ) &&
      (status.startsWith("Tất cả") || statusOf(r) === status) &&
      (behavior.startsWith("Tất cả") ||
        reportTypeLabel(r.behavior) === behavior) &&
      (!receiptFilter ||
        (receiptFilter === "pending"
          ? r.receiptWorkflow === 2 && !r.intakeReceipt
          : !!r.intakeReceipt)) &&
      (!source || r.source === source) &&
      (!area || r.area === area) &&
      (!from || dayKey(r.receivedAt || "") >= from) &&
      (!to || dayKey(r.receivedAt || "") <= to),
  )
  const advancedCount =
    Number(!behavior.startsWith("Tất cả")) +
    Number(!!receiptFilter) +
    Number(!!source) +
    Number(!!area) +
    Number(!!from) +
    Number(!!to)
  const resetFilters = () => {
    setQuery("")
    setReceiptFilter("")
    setStatus("Tất cả trạng thái")
    setBehavior("Tất cả loại phản ánh")
    setSource("")
    setArea("")
    setFrom("")
    setTo("")
    // Work scope is an independent, account-specific choice; keep it intact.
  }
  const activeChips: FilterChipItem[] = [
    ...(query.trim()
      ? [{ key: "query", label: "Từ khóa", value: query.trim(), onRemove: () => setQuery("") }]
      : []),
    ...(!status.startsWith("Tất cả")
      ? [{ key: "status", label: "Trạng thái", value: status, onRemove: () => setStatus("Tất cả trạng thái") }]
      : []),
    ...(!behavior.startsWith("Tất cả")
      ? [{ key: "behavior", label: "Loại", value: behavior, onRemove: () => setBehavior("Tất cả loại phản ánh") }]
      : []),
    ...(receiptFilter
      ? [{
          key: "receipt",
          label: "Tiếp nhận",
          value: receiptFilter === "pending" ? "Chờ cán bộ tiếp nhận" : "Đã xác nhận tiếp nhận",
          onRemove: () => setReceiptFilter(""),
        }]
      : []),
    ...(source
      ? [{ key: "source", label: "Nguồn", value: source, onRemove: () => setSource("") }]
      : []),
    ...(area
      ? [{ key: "area", label: "Địa bàn", value: area, onRemove: () => setArea("") }]
      : []),
    ...(from
      ? [{ key: "from", label: "Từ ngày", value: from, onRemove: () => setFrom("") }]
      : []),
    ...(to
      ? [{ key: "to", label: "Đến ngày", value: to, onRemove: () => setTo("") }]
      : []),
  ]
  return (
    <div className="page-stack reports-list-page">
      <PageHeader
        title={
          citizen
            ? "Phản ánh của tôi"
            : actor.role === R.reception
              ? "Tiếp nhận phản ánh"
              : actor.role === R.analyst
                ? "Phản ánh cần phân tích"
                : "Phản ánh liên quan"
        }
        action={
          <>
            {" "}
            {canCreate && (
              <Button onClick={onNew}>
                {citizen ? "Gửi phản ánh" : "Tiếp nhận phản ánh"}
              </Button>
            )}{" "}
          </>
        }
      />
      {summary}
      <div className="status-tabs" aria-label="Lọc trạng thái phản ánh">
        {statusOptions.map((value) => (
          <button
            key={value}
            className={status === value ? "active" : ""}
            aria-pressed={status === value}
            onClick={() => setStatus(value)}
          >
            {value} (
            {
              reports.filter(
                (r) => value === "Tất cả trạng thái" || statusOf(r) === value,
              ).length
            }
            )
          </button>
        ))}
      </div>
      <Card className="reports-filter-card">
        <div className="reports-primary-filters">
          <FilterField label="Tìm kiếm · Mã, nội dung, tên người gửi">
            <div className="search-wrap">
              <span>⌕</span>
              <input
                placeholder="Tìm theo mã hoặc tiêu đề..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
          </FilterField>
          <FilterField label="Trạng thái">
            <select
              aria-label="Trạng thái"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              {statusOptions.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </FilterField>
          <div className="role-queue-filter">
            <Field label="Phạm vi công việc">
              <select value={queue} onChange={(e) => setQueue(e.target.value)}>
                <option value="all">
                  {citizen ? "Tất cả phản ánh của tôi" : "Trong đơn vị"}
                </option>
                {actor.role === R.reception && (
                  <option value="waiting">Chờ tiếp nhận / Bổ sung</option>
                )}
                {actor.role === R.analyst && (
                  <option value="mine">Được giao / Chờ phân tích</option>
                )}
              </select>
            </Field>
          </div>
        </div>
        <div className="reports-filter-actions">
          <button
            type="button"
            className="reports-advanced-toggle"
            aria-expanded={advanced}
            aria-controls="report-advanced-filters"
            onClick={() => setAdvanced(!advanced)}
          >
            Bộ lọc nâng cao{advancedCount ? ` (${advancedCount})` : ""}{" "}
            <span aria-hidden="true">{advanced ? "⌃" : "⌄"}</span>
          </button>
          <button
            type="button"
            className="reports-clear-filters"
            onClick={resetFilters}
          >
            Xóa bộ lọc
          </button>
        </div>
        <div
          id="report-advanced-filters"
          className="reports-advanced-filters"
          hidden={!advanced}
        >
          <FilterField label="Xác nhận tiếp nhận">
            <select
              aria-label="Xác nhận tiếp nhận"
              value={receiptFilter}
              onChange={(e) => setReceiptFilter(e.target.value)}
            >
              <option value="">Tất cả thông tin tiếp nhận</option>
              <option value="pending">Chờ cán bộ tiếp nhận</option>
              <option value="accepted">Đã xác nhận tiếp nhận</option>
            </select>
          </FilterField>
          <FilterField label="Loại phản ánh">
            <select
              aria-label="Loại phản ánh"
              value={behavior}
              onChange={(e) => setBehavior(e.target.value)}
            >
              <option>Tất cả loại phản ánh</option>
              {Array.from(
                new Set(reports.map((r) => reportTypeLabel(r.behavior))),
              ).map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </FilterField>
          <FilterField label="Nguồn tiếp nhận">
            <select
              aria-label="Nguồn tiếp nhận"
              value={source}
              onChange={(e) => setSource(e.target.value)}
            >
              <option value="">Mọi nguồn tin</option>
              {Array.from(new Set(reports.map((r) => r.source))).map(
                (value) => (
                  <option key={value}>{value}</option>
                ),
              )}
            </select>
          </FilterField>
          <FilterField label="Địa bàn">
            <select
              aria-label="Địa bàn phản ánh"
              value={area}
              onChange={(e) => setArea(e.target.value)}
            >
              <option value="">Mọi địa bàn</option>
              {Array.from(new Set(reports.map((r) => r.area))).map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </FilterField>
          <FilterField label="Tiếp nhận từ ngày">
            <input
              type="date"
              aria-label="Tiếp nhận từ ngày"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </FilterField>
          <FilterField label="Đến ngày">
            <input
              type="date"
              aria-label="Đến ngày"
              min={from}
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </FilterField>
        </div>
      </Card>
      <FilterChips items={activeChips} onClearAll={resetFilters} />
      <Card className="table-card">
        <div className="table-summary">
          <span>
            Hiển thị <b>{filtered.length}</b> phản ánh
          </span>
          <span>Thống kê theo thời gian tiếp nhận · Asia/Ho_Chi_Minh</span>
        </div>
        <ReportTable reports={filtered} onOpen={onOpen} />
      </Card>
    </div>
  )
}
