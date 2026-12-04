import { useEffect, useRef, useState, type ReactNode } from "react"
import type { StaffAccount } from "../../types/types"
import {
  R,
  allowedScreens,
  type Screen,
} from "../../modules/authentication/access"
import AppearanceToggle from "./AppearanceToggle"
import BrandMark from "./BrandMark"
import Button from "./Button"
import Field from "./Field"

export interface GlobalSearchItem {
  id: string
  kind: "Phản ánh" | "Hồ sơ"
  title: string
  sub: string
  searchText: string
  onSelect: () => void
}

function normalizeSearchValue(value: string): string {
  return value
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
}

const navItems: { screen: Screen; label: string; icon: string }[] = [
  { screen: "dashboard", label: "Tổng quan", icon: "TQ" },
  { screen: "reports", label: "Phản ánh", icon: "PA" },
  { screen: "graph", label: "Phân tích liên kết", icon: "LK" },
  { screen: "alerts", label: "Cảnh báo", icon: "CB" },
  { screen: "cases", label: "Hồ sơ vụ việc", icon: "HS" },
  { screen: "accounts", label: "Tài khoản và phân quyền", icon: "PQ" },
  { screen: "logs", label: "Nhật ký hệ thống", icon: "NK" },
]

export default function AppChrome({
  actor,
  activeScreen,
  accounts,
  accountId,
  dirty,
  searchItems = [],
  onNavigate,
  onSwitchAccount,
  onReset,
  onLogout,
  onFormDirty,
  children,
}: {
  actor: StaffAccount
  activeScreen: Screen
  accounts: StaffAccount[]
  accountId: string
  dirty: boolean
  searchItems?: GlobalSearchItem[]
  onNavigate: (screen: Screen) => void
  onSwitchAccount: (id: string) => void
  onReset: () => void
  onLogout: () => void
  onFormDirty: () => void
  children: ReactNode
}) {
  const [searchQuery, setSearchQuery] = useState("")
  const [searchOpen, setSearchOpen] = useState(false)
  const searchRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setSearchQuery("")
    setSearchOpen(false)
  }, [accountId])

  useEffect(() => {
    if (!searchItems.length) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return
      const target = e.target as HTMLElement | null
      if (
        target &&
        (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) ||
          target.isContentEditable)
      )
        return
      e.preventDefault()
      searchInputRef.current?.focus()
      setSearchOpen(true)
    }
    const onPointerDown = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setSearchOpen(false)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    document.addEventListener("mousedown", onPointerDown)
    return () => {
      window.removeEventListener("keydown", onKeyDown)
      document.removeEventListener("mousedown", onPointerDown)
    }
  }, [searchItems.length])

  const normalizedQuery = normalizeSearchValue(searchQuery)
  const searchMatches = normalizedQuery
    ? searchItems
        .filter((item) =>
          normalizeSearchValue(item.searchText).includes(normalizedQuery),
        )
        .slice(0, 8)
    : []
  const role = actor.role
  const citizen = actor.kind === "citizen"
  const admin = role === R.admin
  const labels: Partial<Record<Screen, string>> = {
    reports: citizen
      ? "Phản ánh của tôi"
      : role === R.reception
        ? "Tiếp nhận phản ánh"
        : role === R.analyst
          ? "Phản ánh phân tích"
          : "Phản ánh liên quan",
    cases: role === R.worker ? "Hồ sơ được giao" : "Hồ sơ vụ việc",
    dashboard: "Điều hành xử lý",
    "new-report": citizen ? "Gửi phản ánh" : "Tạo phiếu tiếp nhận",
  }

  return (
    <div
      className={`app-shell ${activeScreen === "new-report" ? "intake-shell" : ""} ${citizen ? "citizen-shell" : ""} ${admin ? "admin-shell" : ""}`}
    >
      <aside className="sidebar">
        <div className="brand">
          <BrandMark />
          <div className="brand-name">
            Phân Tích Và Truy Vết Tội Phạm Công Nghệ Cao
          </div>
        </div>
        <nav className="nav">
          {allowedScreens(actor).map((s) => {
            const base = navItems.find((n) => n.screen === s)
            return (
              <button
                key={s}
                className={`nav-item ${
                  activeScreen === s ||
                  (s === "reports" && activeScreen === "report-detail") ||
                  (s === "cases" && activeScreen === "case-detail")
                    ? "active"
                    : ""
                }`}
                onClick={() => onNavigate(s)}
              >
                <span className="nav-icon">{base?.icon || "PA"}</span>
                <span>{labels[s] || base?.label || s}</span>
              </button>
            )
          })}
        </nav>
        <div className="sidebar-foot">
          <div className="user-avatar">
            {actor.name
              .split(" ")
              .slice(-2)
              .map((x) => x[0])
              .join("")}
          </div>
          <div className="sidebar-user">
            <strong>{actor.name}</strong>
            <span>{role}</span>
          </div>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="topbar-left">
            <span className="current-unit">{actor.unitId}</span>
            {searchItems.length > 0 && (
              <div className="global-search" ref={searchRef}>
                <span className="global-search-icon" aria-hidden="true">
                  ⌕
                </span>
                <input
                  ref={searchInputRef}
                  type="search"
                  aria-label="Tìm nhanh mã phản ánh, hồ sơ, STK, SĐT"
                  placeholder="Tìm nhanh PA, HS, STK, SĐT... (phím /)"
                  value={searchQuery}
                  onFocus={() => setSearchOpen(true)}
                  onChange={(e) => {
                    setSearchQuery(e.target.value)
                    setSearchOpen(true)
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      setSearchOpen(false)
                      searchInputRef.current?.blur()
                    } else if (e.key === "Enter" && searchMatches[0]) {
                      e.preventDefault()
                      searchMatches[0].onSelect()
                      setSearchQuery("")
                      setSearchOpen(false)
                    }
                  }}
                />
                {searchOpen && normalizedQuery && (
                  <div
                    className="global-search-popover"
                    role="listbox"
                    aria-label="Kết quả tìm nhanh"
                  >
                    {searchMatches.length > 0 ? (
                      searchMatches.map((item) => (
                        <button
                          key={`${item.kind}-${item.id}`}
                          type="button"
                          className="global-search-item"
                          onClick={() => {
                            item.onSelect()
                            setSearchQuery("")
                            setSearchOpen(false)
                          }}
                        >
                          <span className="global-search-kind">{item.kind}</span>
                          <div>
                            <b>{item.title}</b>
                            <small>{item.sub}</small>
                          </div>
                        </button>
                      ))
                    ) : (
                      <div className="global-search-empty">
                        Không tìm thấy dữ liệu trong phạm vi quyền.
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
          <div className="top-actions">
            <span className="demo-label">Dữ liệu giả lập</span>
            <AppearanceToggle />
            <details className="account-tools">
              <summary>Tài khoản thử nghiệm</summary>
              <div className="account-popover">
                <Field label="Chuyển tài khoản thử nghiệm">
                  <select
                    value={accountId}
                    onChange={(e) => {
                      onSwitchAccount(e.target.value)
                      e.currentTarget
                        .closest("details")
                        ?.removeAttribute("open")
                    }}
                  >
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id} disabled={!a.active}>
                        {a.name} · {a.role}
                        {a.active ? "" : " (Đã khóa)"}
                      </option>
                    ))}
                  </select>
                </Field>
                <small>Tài khoản hiện tại: {actor.id}</small>
                {admin && (
                  <Button variant="ghost" onClick={onReset}>
                    Đặt lại dữ liệu thử nghiệm
                  </Button>
                )}
              </div>
            </details>
            <Button
              variant="ghost"
              onClick={() => {
                if (
                  dirty &&
                  !window.confirm(
                    "Đăng xuất và bỏ thay đổi chưa lưu? Bản nháp tiếp nhận được giữ riêng.",
                  )
                )
                  return
                onLogout()
              }}
            >
              Đăng xuất
            </Button>
          </div>
        </header>
        <main
          className={`content ${
            activeScreen === "reports"
              ? "reports-workspace"
              : activeScreen === "report-detail"
                ? "report-detail-workspace"
                : ""
          }`}
          onChangeCapture={(e) => {
            if (
              (e.target as HTMLElement).closest(
                ".entity-form,.reception-panel .role-form,.report-intake .intake-card,.modal",
              )
            )
              onFormDirty()
          }}
        >
          {children}
        </main>
      </div>
    </div>
  )
}
