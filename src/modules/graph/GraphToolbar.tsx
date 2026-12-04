export default function GraphToolbar({
  query,
  type,
  grouping,
  selected,
  isolate,
  showLabels,
  hasSavedLayout,
  zoomPercent,
  onQueryChange,
  onTypeChange,
  onGroupingChange,
  onToggleIsolate,
  onToggleLabels,
  onResetLayout,
  onZoomBy,
  onFit,
}: {
  query: string
  type: string
  grouping: string
  selected: string
  isolate: boolean
  showLabels: boolean
  hasSavedLayout: boolean
  zoomPercent: number
  onQueryChange: (value: string) => void
  onTypeChange: (value: string) => void
  onGroupingChange: (value: string) => void
  onToggleIsolate: () => void
  onToggleLabels: (checked: boolean) => void
  onResetLayout: () => void
  onZoomBy: (delta: number) => void
  onFit: () => void
}) {
  return (
    <div className="explorer-toolbar card graph-toolbar">
      <input
        aria-label="Tìm thực thể hoặc phản ánh"
        placeholder="Tìm tài khoản, điện thoại, website, tên hoặc mã PA..."
        value={query}
        onChange={(e) => onQueryChange(e.target.value)}
      />
      <select
        aria-label="Loại thực thể"
        value={type}
        onChange={(e) => onTypeChange(e.target.value)}
      >
        <option value="all">Tất cả thực thể</option>
        <option value="account">Tài khoản ngân hàng</option>
        <option value="phone">Số điện thoại</option>
        <option value="website">Website</option>
        <option value="name">Tên đối tượng</option>
      </select>
      <select
        aria-label="Gom nhóm phản ánh"
        value={grouping}
        onChange={(e) => onGroupingChange(e.target.value)}
      >
        <option value="behavior">Nhóm theo loại hành vi</option>
        <option value="day">Nhóm theo ngày tiếp nhận</option>
      </select>
      <button
        className={`btn btn-secondary ${isolate ? "is-on" : ""}`}
        disabled={!selected}
        title="Làm mờ các nút và cạnh không liên quan tới lựa chọn"
        onClick={onToggleIsolate}
      >
        Cô lập nhánh
      </button>
      <label className="inline-check">
        <input
          type="checkbox"
          checked={showLabels}
          onChange={(e) => onToggleLabels(e.target.checked)}
        />
        Hiện nhãn
      </label>
      <button
        type="button"
        className="btn btn-secondary"
        disabled={!hasSavedLayout}
        title="Đưa các nút đã kéo về vị trí mặc định"
        onClick={onResetLayout}
      >
        Đặt lại bố cục
      </button>
      <div className="zoom-actions">
        <button aria-label="Thu nhỏ" onClick={() => onZoomBy(-0.15)}>
          −
        </button>
        <span className="zoom-value">{zoomPercent}%</span>
        <button aria-label="Phóng to" onClick={() => onZoomBy(0.15)}>
          ＋
        </button>
        <button onClick={onFit}>Vừa màn hình</button>
      </div>
    </div>
  )
}
