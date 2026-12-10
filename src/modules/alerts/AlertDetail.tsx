import type { AlertItem, Report } from "../../types/types"
import { Badge, Button, Modal } from "../../components/common"
import {
  scoreClusterRisk,
  scoreStandaloneReport,
} from "../../core/riskScoring"
import { nowDate } from "../../utils/demoTime"
import { getEntities } from "../../utils/entity"

export default function AlertDetail({
  alert,
  reports,
  onClose,
  onGraph,
  onCreate,
  allowCreate = false,
}: {
  alert: AlertItem
  reports: Report[]
  onClose: () => void
  onGraph: () => void
  allowCreate?: boolean
  onCreate: () => void
}) {
  const related = alert.clusterId
    ? reports.filter((report) => report.cluster === alert.clusterId)
    : reports.filter((report) => report.id === alert.reportId)
  const total = related.reduce((sum, report) => sum + report.amount, 0)
  const entityCount = Object.values(getEntities(related)).flat().length
  const factors = alert.clusterId
    ? scoreClusterRisk(related, nowDate()).factors
    : related[0]
      ? scoreStandaloneReport(related[0]).factors
      : [["Không có dữ liệu nguồn liên quan", "0 điểm"]]
  return (
    <Modal
      title={`Lý do cảnh báo ${alert.subjectId}`}
      onClose={onClose}
      wide
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Đóng
          </Button>
          {alert.clusterId && (
            <Button variant="secondary" onClick={onGraph}>
              Mở sơ đồ liên kết
            </Button>
          )}
          {alert.clusterId && allowCreate && (
            <Button onClick={onCreate}>Tạo hồ sơ</Button>
          )}
        </>
      }
    >
      <div className="alert-detail-top">
        <div className="score-box">
          <b>{alert.score}</b>
          <span>/100</span>
        </div>
        <div>
          <Badge
            tone={
              alert.level === "Cao"
                ? "red"
                : alert.level === "Trung bình"
                  ? "orange"
                  : "green"
            }
          >
            Mức {alert.level}
          </Badge>
          <div className="section-title">{alert.title}</div>
          <p>
            {related.length} phản ánh · {entityCount} thực thể · {total} triệu
            đồng
          </p>
        </div>
      </div>
      <div className="factor-list">
        {factors.map(([label, point]) => (
          <div className="factor" key={label}>
            <span className="factor-check">✓</span>
            <div>
              <b>{label}</b>
              <span>Dựa trên dữ liệu phản ánh giả lập đã tiếp nhận.</span>
            </div>
            <strong>+{point}</strong>
          </div>
        ))}
      </div>
      <div className="warning-note">
        <b>Nguyên tắc sử dụng</b>
        <span>
          Điểm minh họa dùng để ưu tiên xác minh. Cảnh báo không tự động kết
          luận cá nhân hoặc tổ chức vi phạm.
        </span>
      </div>
    </Modal>
  )
}
