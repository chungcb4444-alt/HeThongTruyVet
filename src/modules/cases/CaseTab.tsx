import { useState } from "react"
import type { CaseFile, Report } from "../../types/types"
import { Badge, Card } from "../../components/common"
import { formatDateTime } from "../../utils/demoTime"
import type { getEntities } from "../../utils/entity"
import ReportTable from "../reports/ReportTable"

type TimelineCategory = "all" | "report" | "work" | "history"

interface TimelineEvent {
  id: string
  time: string
  category: Exclude<TimelineCategory, "all">
  badge: string
  tone: "blue" | "purple" | "orange" | "green" | "gray"
  title: string
  detail?: string
  duplicateInAll?: boolean
}

function buildCaseTimeline(item: CaseFile, related: Report[]): TimelineEvent[] {
  const events: TimelineEvent[] = []
  const structuredKeys = new Set<string>()

  for (const r of related) {
    if (r.receivedAt) {
      events.push({
        id: `report-${r.id}`,
        time: r.receivedAt,
        category: "report",
        badge: "Phản ánh nguồn",
        tone: "blue",
        title: `Tiếp nhận ${r.id} · ${r.title}`,
        detail: `${r.amount} triệu đồng · ${r.source}`,
      })
    }
  }

  for (const a of item.assignments || []) {
    structuredKeys.add(`assign:${a.assigned.at}`)
    events.push({
      id: `assign-${a.id}`,
      time: a.assigned.at,
      category: "work",
      badge: "Phân công",
      tone: "purple",
      title: `Phân công ${a.assigneeName || a.assignee}`,
      detail: `Người giao: ${a.assigned.name}`,
    })
    if (a.received) {
      structuredKeys.add(`accept:${a.received.at}`)
      events.push({
        id: `receive-${a.id}`,
        time: a.received.at,
        category: "work",
        badge: "Nhận xử lý",
        tone: "green",
        title: `${a.received.name} đã nhận xử lý hồ sơ`,
      })
    }
  }

  for (const [idx, d] of (item.directives || []).entries()) {
    structuredKeys.add(`directive:${d.time}`)
    events.push({
      id: `dir-${idx}-${d.time}`,
      time: d.time,
      category: "work",
      badge: "Chỉ đạo",
      tone: "orange",
      title: `${d.author} chỉ đạo xử lý`,
      detail: d.content,
    })
  }

  for (const [idx, w] of (item.workItems || []).entries()) {
    structuredKeys.add(`work:${w.time}`)
    events.push({
      id: `work-${idx}-${w.time}`,
      time: w.time,
      category: "work",
      badge: w.kind,
      tone: w.kind === "Yêu cầu xem xét lại" ? "orange" : "green",
      title: `${w.author} · ${w.kind}`,
      detail: w.content,
    })
  }

  for (const [idx, entry] of (item.history || []).entries()) {
    const [rawTime, ...rest] = entry.split(" · ")
    const text = rest.join(" · ") || entry
    const timeStr = rest.length ? rawTime || "" : ""
    const isStructuredDuplicate =
      Boolean(timeStr) &&
      ((structuredKeys.has(`assign:${timeStr}`) && /phân công/i.test(text)) ||
        (structuredKeys.has(`accept:${timeStr}`) && /nhận xử lý/i.test(text)) ||
        (structuredKeys.has(`directive:${timeStr}`) && /chỉ đạo/i.test(text)) ||
        (structuredKeys.has(`work:${timeStr}`) &&
          /(cập nhật tiến độ|yêu cầu xem xét)/i.test(text)))
    events.push({
      id: `hist-${idx}-${rawTime || "none"}`,
      time: timeStr,
      category: "history",
      badge: "Nhật ký hồ sơ",
      tone: "gray",
      title: text,
      duplicateInAll: isStructuredDuplicate,
    })
  }

  return events.sort((a, b) => (b.time || "").localeCompare(a.time || ""))
}

function CaseTimelineView({
  item,
  related,
}: {
  item: CaseFile
  related: Report[]
}) {
  const [filter, setFilter] = useState<TimelineCategory>("all")
  const [newestFirst, setNewestFirst] = useState(true)
  const allEvents = buildCaseTimeline(item, related)
  const visibleInAllCount = allEvents.filter((ev) => !ev.duplicateInAll).length
  const filtered = allEvents.filter((ev) =>
    filter === "all" ? !ev.duplicateInAll : ev.category === filter,
  )
  const ordered = newestFirst ? filtered : [...filtered].reverse()

  return (
    <Card className="case-timeline-card">
      <div className="case-timeline-head">
        <div className="case-timeline-filters" role="group" aria-label="Lọc dòng thời gian">
          {(
            [
              ["all", `Tất cả (${visibleInAllCount})`],
              ["report", "Phản ánh nguồn"],
              ["work", "Phân công & Xử lý"],
              ["history", "Nhật ký hồ sơ"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`timeline-filter-btn ${filter === key ? "active" : ""}`}
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="timeline-sort-btn"
          onClick={() => setNewestFirst((v) => !v)}
        >
          {newestFirst ? "Mới nhất trước ↓" : "Cũ nhất trước ↑"}
        </button>
      </div>
      {ordered.length > 0 ? (
        <div className="timeline case-timeline-list">
          {ordered.map((ev) => (
            <div key={ev.id}>
              <i />
              <div className="case-timeline-meta">
                <Badge tone={ev.tone}>{ev.badge}</Badge>
                <span>{ev.time ? formatDateTime(ev.time) : "Không rõ thời gian"}</span>
              </div>
              <b>{ev.title}</b>
              {ev.detail && <p className="case-timeline-detail">{ev.detail}</p>}
            </div>
          ))}
        </div>
      ) : (
        <div className="empty">Chưa có sự kiện nào trong mục này.</div>
      )}
    </Card>
  )
}

export default function CaseTab({
  tab,
  item,
  related,
  entities,
  onReport,
}: {
  tab: string
  item: CaseFile
  related: Report[]
  entities: ReturnType<typeof getEntities>
  onReport: (id: string) => void
}) {
  if (tab === "Phản ánh liên quan")
    return (
      <Card className="table-card">
        <ReportTable reports={related} onOpen={onReport} />
        {related.length === 0 && (
          <div className="empty">Không có kết quả phù hợp.</div>
        )}
      </Card>
    )
  if (tab === "Thực thể") {
    const list = [
      ...entities.accounts.map((value) => [
        "TK",
        value,
        related.find((report) => report.account === value)?.bank ||
          "Ngân hàng chưa xác định",
      ]),
      ...entities.phones.map((value) => [
        "SĐT",
        value,
        "Số điện thoại giả lập",
      ]),
      ...entities.websites.map((value) => ["WEB", value, "Website giả lập"]),
    ]
    return (
      <Card className="entity-list">
        {list.map(([type, value, detail]) => (
          <div key={value}>
            <span>{type}</span>
            <b>{value}</b>
            <small>{detail} · Cần xác minh</small>
          </div>
        ))}
        {list.length === 0 && (
          <div className="empty">Không có thực thể được ghi nhận.</div>
        )}
      </Card>
    )
  }
  if (tab === "Tài liệu") {
    const documents = related.filter((report) => report.attachment)
    return (
      <Card className="detail-card">
        {documents.map((report) => (
          <div className="file-row" key={report.id}>
            <div className="file-icon">PNG</div>
            <div>
              <b>anh-chuyen-khoan-mau-{report.id}.png</b>
              <span>Tài liệu giả lập · Đính kèm từ {report.id}</span>
            </div>
            <details>
              <summary>Xem bằng chứng mẫu</summary>
              <p>
                Ảnh chuyển khoản mô phỏng · {report.amount} triệu đồng ·{" "}
                {report.account || "Chưa có tài khoản"}. Không phải chứng từ
                thật.
              </p>
            </details>
          </div>
        ))}
        {(item.workItems || [])
          .filter((w) => w.attachment)
          .map((w, i) => (
            <div className="file-row" key={`work-${i}`}>
              <div className="file-icon">MẪU</div>
              <div>
                <b>Tài liệu bổ sung {i + 1}</b>
                <span>
                  {w.author} · {formatDateTime(w.time)}
                </span>
                <p>{w.content}</p>
                <small>Tài liệu giả lập</small>
              </div>
            </div>
          ))}
        {documents.length === 0 &&
          !(item.workItems || []).some((w) => w.attachment) && (
            <div className="empty">Hồ sơ chưa có tài liệu đính kèm.</div>
          )}
      </Card>
    )
  }
  return <CaseTimelineView item={item} related={related} />
}
