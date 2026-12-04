export interface FilterChipItem {
  key: string
  label: string
  value: string
  onRemove: () => void
}

export default function FilterChips({
  items,
  onClearAll,
}: {
  items: FilterChipItem[]
  onClearAll: () => void
}) {
  if (!items.length) return null
  return (
    <div className="filter-chips-bar" role="region" aria-label="Bộ lọc đang áp dụng">
      <span className="filter-chips-title">Đang lọc ({items.length}):</span>
      <div className="filter-chips-list">
        {items.map((item) => (
          <button
            key={item.key}
            type="button"
            className="filter-chip"
            aria-label={`Bỏ lọc ${item.label}: ${item.value}`}
            onClick={item.onRemove}
          >
            <span className="filter-chip-label">{item.label}:</span>
            <b>{item.value}</b>
            <span className="filter-chip-close" aria-hidden="true">
              ×
            </span>
          </button>
        ))}
      </div>
      <button
        type="button"
        className="filter-chips-clear"
        onClick={onClearAll}
      >
        Xóa tất cả
      </button>
    </div>
  )
}
