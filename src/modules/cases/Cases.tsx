import { useState } from "react"
import type { CaseFile, Report } from "../../types/types"
import {
  Badge,
  Button,
  Card,
  DataTable,
  EmptyState,
  FilterChips,
  FilterField,
  PageHeader,
  type FilterChipItem,
} from "../../components/common"
import { formatDateTime } from "../../utils/demoTime"
import { statusTone } from "../../utils/statusTone"
import { reportTypeLabel } from "../reports/intakeModel"
import { caseReceiptLabel } from "./receiptWorkflow"

export default function Cases({
  cases,
  reports,
  onOpen,
  onCreate,
  canCreate = false,
}: {
  cases: CaseFile[]
  reports: Report[]
  onOpen: (id: string) => void
  canCreate?: boolean
  onCreate: () => void
}) {
  const [receiptFilter, setReceiptFilter] = useState("")
  const [reviewFilter, setReviewFilter] = useState("")
  const [query, setQuery] = useState("")
  const [status, setStatus] = useState("Tất cả trạng thái")
  const filtered = cases.filter(
    (item) =>
      `${item.id} ${item.name}`.toLowerCase().includes(query.toLowerCase()) &&
      (status === "Tất cả trạng thái" || item.status === status) &&
      (!receiptFilter || caseReceiptLabel(item) === receiptFilter) &&
      (!reviewFilter ||
        (item.reportVersions?.at(-1)?.state || "Chưa trình") === reviewFilter),
  )
  const resetFilters = () => {
    setQuery("")
    setStatus("Tất cả trạng thái")
    setReceiptFilter("")
    setReviewFilter("")
  }
  const activeChips: FilterChipItem[] = [
    ...(query.trim()
      ? [{ key: "query", label: "Từ khóa", value: query.trim(), onRemove: () => setQuery("") }]
      : []),
    ...(status !== "Tất cả trạng thái"
      ? [{ key: "status", label: "Trạng thái", value: status, onRemove: () => setStatus("Tất cả trạng thái") }]
      : []),
    ...(receiptFilter
      ? [{ key: "receipt", label: "Nhận xử lý", value: receiptFilter, onRemove: () => setReceiptFilter("") }]
      : []),
    ...(reviewFilter
      ? [{ key: "review", label: "Báo cáo", value: reviewFilter, onRemove: () => setReviewFilter("") }]
      : []),
  ]
  return (
    <div className="page-stack">
      <PageHeader
        title="Hồ sơ vụ việc"
        description={
          <> Theo dõi quá trình xác minh và tổng hợp nhận định nghiệp vụ. </>
        }
        action={
          <>
            {" "}
            {canCreate && (
              <Button onClick={onCreate}>＋ Tạo hồ sơ phân tích</Button>
            )}{" "}
          </>
        }
      />
      <div className="stats-grid case-stats">
        <div className="stat-card">
          <div className="stat-label">Tổng hồ sơ</div>
          <div className="stat-value">{cases.length}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Đang xác minh</div>
          <div className="stat-value">
            {cases.filter((x) => x.status === "Đang xác minh").length}
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Chờ bổ sung</div>
          <div className="stat-value">
            {cases.filter((x) => x.status === "Chờ bổ sung").length}
          </div>
        </div>
      </div>
      <Card className="filter-card case-filter">
        <FilterField label="Tìm hồ sơ">
          <div className="search-wrap">
            <span>⌕</span>
            <input
              placeholder="Tìm mã hoặc tên hồ sơ..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </FilterField>
        <FilterField label="Trạng thái">
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option>Tất cả trạng thái</option>
            <option>Mới tạo</option>
            <option>Đang xác minh</option>
            <option>Chờ bổ sung</option>
            <option>Hoàn tất phân tích</option>
          </select>
        </FilterField>
        <FilterField label="Nhận xử lý">
          <select
            aria-label="Nhận xử lý"
            value={receiptFilter}
            onChange={(e) => setReceiptFilter(e.target.value)}
          >
            <option value="">Tất cả nhận việc</option>
            {[
              "Chưa phân công",
              "Chờ nhận xử lý",
              "Đã nhận xử lý",
              "Dữ liệu cũ chưa ghi nhận nhận việc",
            ].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </FilterField>
        <FilterField label="Xem xét báo cáo">
          <select
            aria-label="Xem xét báo cáo"
            value={reviewFilter}
            onChange={(e) => setReviewFilter(e.target.value)}
          >
            <option value="">Tất cả báo cáo</option>
            {[
              "Chưa trình",
              "Bản nháp",
              "Chờ xem xét",
              "Yêu cầu chỉnh sửa",
              "Đã phê duyệt",
            ].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </FilterField>
      </Card>
      <FilterChips items={activeChips} onClearAll={resetFilters} />
      <Card className="table-card">
        <DataTable>
          <thead>
            <tr>
              <th>Mã hồ sơ</th>
              <th>Tên hồ sơ</th>
              <th>Nhóm hành vi</th>
              <th>Tổng tiền phản ánh</th>
              <th>Mức ưu tiên</th>
              <th>Cán bộ phụ trách</th>
              <th>Trạng thái</th>
              <th>Ngày cập nhật</th>
              <th>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((c) => {
              const related = reports.filter((report) =>
                c.reportIds.includes(report.id),
              )
              const total = related.reduce(
                (sum, report) => sum + report.amount,
                0,
              )
              return (
                <tr key={c.id} onClick={() => onOpen(c.id)}>
                  <td>
                    <b className="id-link">{c.id}</b>
                  </td>
                  <td>
                    <div className="cell-title">{c.name}</div>
                    <span className="cell-sub">
                      Nguồn:{" "}
                      {c.clusterId ||
                        `Phản ánh độc lập ${c.reportIds.join(", ")}`}
                    </span>
                  </td>
                  <td>
                    {reportTypeLabel(related[0]?.behavior || "Chưa xác định")}
                  </td>
                  <td className="num-cell">
                    <b>{total} triệu</b>
                  </td>
                  <td>
                    <Badge tone={statusTone(c.priority)}>{c.priority}</Badge>
                  </td>
                  <td>
                    {c.officer}
                    <span className="cell-sub">{caseReceiptLabel(c)}</span>
                  </td>
                  <td>
                    <Badge tone={statusTone(c.status)}>
                      {c.status === "Hoàn tất phân tích"
                        ? "Hoàn tất rà soát"
                        : c.status}
                    </Badge>
                    <span className="cell-sub">
                      Báo cáo: {c.reportVersions?.at(-1)?.state || "Chưa trình"}
                    </span>
                  </td>
                  <td className="num-cell">{formatDateTime(c.updated)}</td>
                  <td>
                    <Button variant="ghost" onClick={() => onOpen(c.id)}>
                      Chi tiết
                    </Button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </DataTable>
        {!filtered.length && (
          <EmptyState>Không tìm thấy hồ sơ phù hợp.</EmptyState>
        )}
      </Card>
    </div>
  )
}
