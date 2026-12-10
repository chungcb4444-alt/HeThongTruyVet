import { Suspense, lazy, useEffect, useLayoutEffect, useRef, useState } from "react"
import { Button, Card, DetailRows, EmptyState, Modal } from "./components/common"
import AppChrome, { type GlobalSearchItem } from "./components/common/AppChrome"
import { deriveClusters } from "./core/clustering"
import { applyOperation, type Operation } from "./core/operations"
import { clusters as clusterSeeds, getAlerts, makeSampleData } from "./data/seed"
import AccountManager from "./modules/accounts/AccountManager"
import AlertDetail from "./modules/alerts/AlertDetail"
import Alerts from "./modules/alerts/Alerts"
import { R, accountForRole, canReadCase, canReadReport, homeScreen, initialAccount, migrateAccounts, migrateCase, migrateReport, permit, renameStaffAccount, roleTask, screenAllowed, visibleLogs, type Screen } from "./modules/authentication/access"
import Login from "./modules/authentication/Login"
import CaseDetail from "./modules/cases/CaseDetail"
import Cases from "./modules/cases/Cases"
import { relatedSourceCases } from "./modules/cases/caseSources"
import CreateCaseModal, { type GraphCaseInheritedContext } from "./modules/cases/CreateCaseModal"
import Dashboard from "./modules/dashboard/Dashboard"
import { selectGraphData } from "./modules/graph/graphSelectors"
import Logs from "./modules/logs/Logs"
import CitizenReportView from "./modules/reports/CitizenReportView"
import { buildSubmittedReport, type IntakePayload, type IntakeResult } from "./modules/reports/intakeModel"
import ReceptionPanel from "./modules/reports/ReceptionPanel"
import ReportDetail from "./modules/reports/ReportDetail"
import { samplePeople } from "./modules/reports/reportPeople"
import Reports from "./modules/reports/Reports"
import type { ReportSection } from "./modules/reports/ReportTabs"
import RoleWork from "./RoleWork"
import { STORAGE_KEYS, capLogs, commitStoredEntries, useStoredState } from "./storage/useStoredState"
import type { CaseFile, Cluster, LogItem, Report, StaffAccount } from "./types/types"
import { formatDateTime, nowDate, nowISO } from "./utils/demoTime"
import { formatHashRoute, parseHashRoute } from "./utils/hashRoute"
import WorkSummary from "./WorkSummary"

const LinkGraph = lazy(() => import("./modules/graph/LinkGraph"))
const ReportIntake = lazy(() => import("./modules/reports/ReportIntake"))

export default function App() {
  const [sampleData] = useState(() => makeSampleData(nowDate()))
  const [loggedIn, setLoggedIn] = useStoredState(STORAGE_KEYS.session, false)
  const [accountId, setAccountId] = useStoredState(STORAGE_KEYS.account, () => initialAccount())
  const [accounts, setAccounts] = useStoredState<StaffAccount[]>(STORAGE_KEYS.accounts, () => migrateAccounts())
  const [reports, setReports] = useStoredState<Report[]>(STORAGE_KEYS.reports, sampleData.reports.map(migrateReport))
  const [cases, setCases] = useStoredState<CaseFile[]>(STORAGE_KEYS.cases, sampleData.cases.map(migrateCase))
  const [logs, setLogs] = useStoredState<LogItem[]>(STORAGE_KEYS.logs, sampleData.logs)
  const [clusters, setClusters] = useStoredState<Cluster[]>(STORAGE_KEYS.clusters, clusterSeeds)
  const [screen, setScreen] = useStoredState<Screen>(STORAGE_KEYS.screen, "reports")
  const [selectedReport, setSelectedReport] = useStoredState(STORAGE_KEYS.selectedReport, "PA-001")
  const [reportSection, setReportSection] = useState<ReportSection>("information")
  const [caseSection, setCaseSection] = useState("Tổng quan")
  const [selectedCase, setSelectedCase] = useStoredState(STORAGE_KEYS.selectedCase, "HS-001")
  const [selectedCluster, setSelectedCluster] = useStoredState(STORAGE_KEYS.selectedCluster, "CUM-001")
  const [selectedAlert, setSelectedAlert] = useState("CB-001")
  const [caseModal, setCaseModal] = useState(false)
  const [caseDraftContext, setCaseDraftContext] = useState<GraphCaseInheritedContext | null>(null)
  const [alertModal, setAlertModal] = useState(false)
  const [logModal, setLogModal] = useState<LogItem | null>(null)
  const [toast, setToast] = useState("")
  const [toastType, setToastType] = useState<"success" | "error">("success")
  const [dirty, setDirty] = useState(false)
  const [viewVersion, setViewVersion] = useState(0)
  const committedState = useRef({ reports, cases, accounts, logs, clusters })
  committedState.current = { reports, cases, accounts, logs, clusters }
  const operationLocks = useRef(new Set<string>())

  const actor = accounts.find((a) => a.id === accountId) || {
    id: accountId, name: "Tài khoản không tồn tại", role: "", unitId: "", kind: "staff" as const, active: false,
  }
  const role = actor.role
  const citizen = actor.kind === "citizen"
  const admin = role === R.admin
  const permittedReports = reports.filter((r) => canReadReport(actor, r, cases))
  const permittedCases = cases.filter((c) => canReadCase(actor, c))
  const scopedLogs = visibleLogs(actor, logs)
  const activeScreen = screenAllowed(actor, screen) ? screen : homeScreen(actor)

  useLayoutEffect(() => {
    if (!dirty || !["report-detail", "case-detail"].includes(activeScreen)) return
    const guard = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ""
    }
    window.addEventListener("beforeunload", guard)
    return () => window.removeEventListener("beforeunload", guard)
  }, [dirty, activeScreen])

  const currentNow = nowDate()
  const dynamicClusters = deriveClusters(permittedReports, clusters, currentNow)
  const report = permittedReports.find((r) => r.id === selectedReport)
  const item = permittedCases.find((c) => c.id === selectedCase)
  const alerts = getAlerts(permittedReports, dynamicClusters, currentNow).filter((a) =>
    a.clusterId ? permittedReports.some((r) => r.cluster === a.clusterId) : permittedReports.some((r) => r.id === a.reportId),
  )
  const activeCluster = dynamicClusters.find((c) => c.id === selectedCluster) || dynamicClusters[0]
  const clusterReports = activeCluster ? permittedReports.filter((r) => r.cluster === activeCluster.id) : []
  const clusterTotal = clusterReports.reduce((s, r) => s + r.amount, 0)
  const graphReports = activeCluster ? selectGraphData(permittedReports, activeCluster.id) : []
  const activeAlert = alerts.find((a) => a.id === selectedAlert)

  const notify = (message: string, type: "success" | "error" = "success") => {
    setToast(message)
    setToastType(type)
  }
  useEffect(() => {
    if (!toast) return
    const id = setTimeout(() => setToast(""), 3500)
    return () => clearTimeout(id)
  }, [toast])
  useEffect(() => {
    setCaseModal(false)
    setAlertModal(false)
    setLogModal(null)
    setToast("")
    setDirty(false)
    setViewVersion((v) => v + 1)
  }, [accountId, actor.role, actor.unitId, actor.active])

  // Sync reports, cases, logs, clusters, and accounts across browser tabs.
  useEffect(() => {
    const changed = (e: StorageEvent) => {
      if (!e.newValue) return
      try {
        const parsed = JSON.parse(e.newValue)
        if (!Array.isArray(parsed)) return
        if (e.key === STORAGE_KEYS.accounts) {
          const next = parsed.map(renameStaffAccount)
          committedState.current = { ...committedState.current, accounts: next }
          setAccounts(next)
        } else if (e.key === STORAGE_KEYS.reports) {
          const next = parsed.map(migrateReport)
          committedState.current = { ...committedState.current, reports: next }
          setReports(next)
        } else if (e.key === STORAGE_KEYS.cases) {
          const next = parsed.map(migrateCase)
          committedState.current = { ...committedState.current, cases: next }
          setCases(next)
        } else if (e.key === STORAGE_KEYS.logs) {
          committedState.current = { ...committedState.current, logs: parsed }
          setLogs(parsed)
        } else if (e.key === STORAGE_KEYS.clusters) {
          committedState.current = { ...committedState.current, clusters: parsed }
          setClusters(parsed)
        }
      } catch {
        /* Keep current data if malformed. */
      }
    }
    window.addEventListener("storage", changed)
    return () => window.removeEventListener("storage", changed)
  }, [setAccounts, setReports, setCases, setLogs, setClusters])

  // Bidirectional hash routing (#/reports/PA-001, #/cases/HS-001, #/graph/CUM-001, ...)
  useEffect(() => {
    if (!loggedIn || !actor.active) return
    const applyHash = () => {
      const parsed = parseHashRoute(window.location.hash)
      if (!parsed || !screenAllowed(actor, parsed.screen)) return
      if (parsed.screen === "report-detail" && parsed.id) {
        if (!permittedReports.some((r) => r.id === parsed.id)) return
        setSelectedReport(parsed.id)
      } else if (parsed.screen === "case-detail" && parsed.id) {
        if (!permittedCases.some((c) => c.id === parsed.id)) return
        setSelectedCase(parsed.id)
      } else if (parsed.screen === "graph" && parsed.id) {
        if (!dynamicClusters.some((c) => c.id === parsed.id)) return
        setSelectedCluster(parsed.id)
      }
      setDirty(false)
      setScreen(parsed.screen)
    }
    applyHash()
    window.addEventListener("hashchange", applyHash)
    return () => window.removeEventListener("hashchange", applyHash)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loggedIn, actor.id, actor.active])

  useEffect(() => {
    if (!loggedIn || !actor.active) return
    const nextHash = formatHashRoute(activeScreen, {
      reportId: selectedReport,
      caseId: selectedCase,
      clusterId: activeCluster?.id || selectedCluster,
    })
    if (window.location.hash !== nextHash) window.location.hash = nextHash
  }, [loggedIn, actor.active, activeScreen, selectedReport, selectedCase, activeCluster?.id, selectedCluster])

  const commit = (
    nextReports: Report[],
    nextCases: CaseFile[],
    nextAccounts: StaffAccount[],
    nextLogs: LogItem[],
    nextClusters = committedState.current.clusters,
  ) => {
    const cappedLogs = capLogs(nextLogs)
    commitStoredEntries([
      [STORAGE_KEYS.reports, nextReports],
      [STORAGE_KEYS.cases, nextCases],
      [STORAGE_KEYS.accounts, nextAccounts],
      [STORAGE_KEYS.logs, cappedLogs],
      [STORAGE_KEYS.clusters, nextClusters],
    ])
    committedState.current = { reports: nextReports, cases: nextCases, accounts: nextAccounts, logs: cappedLogs, clusters: nextClusters }
    setReports(nextReports)
    setCases(nextCases)
    setAccounts(nextAccounts)
    setLogs(cappedLogs)
    setClusters(nextClusters)
  }
  const addLog = (action: string, target: string, detail = "", result = "Thành công") => {
    const log: LogItem = {
      time: nowISO(), user: actor.id, role: actor.role, unitId: actor.unitId,
      category: admin ? "Quản trị" : "Nghiệp vụ", action, target, detail, result,
    }
    const nextLogs = capLogs([log, ...committedState.current.logs])
    committedState.current = { ...committedState.current, logs: nextLogs }
    setLogs(nextLogs)
  }
  const latestAccounts = () => {
    try {
      return (JSON.parse(localStorage.getItem(STORAGE_KEYS.accounts) || "null") as StaffAccount[])?.map(renameStaffAccount) || accounts
    } catch {
      return accounts
    }
  }
  const run = (op: Operation) => {
    const key = JSON.stringify(op)
    if (operationLocks.current.has(key)) return false
    operationLocks.current.add(key)
    try {
      const current = committedState.current
      const next = applyOperation(
        { reports: current.reports, cases: current.cases, accounts: latestAccounts(), clusters: current.clusters },
        accountId,
        op,
        nowISO(),
      )
      commit(next.reports, next.cases, next.accounts, [next.log, ...current.logs], next.clusters || current.clusters)
      if (activeScreen !== "case-detail" && op.type !== "report-accept") setDirty(false)
      notify("Đã lưu: " + next.log.action)
      if (op.type === "create-case") {
        setCaseSection("Tổng quan")
        setSelectedCase(next.log.target)
        setCaseModal(false)
        setCaseDraftContext(null)
        setScreen("case-detail")
      } else if (op.type === "cluster-create" || op.type === "cluster-split") {
        setSelectedCluster(next.log.target)
      } else if (op.type === "cluster-merge") {
        setSelectedCluster(op.targetId)
      }
      return true
    } catch (e) {
      const errTarget = "id" in op ? op.id : "clusterId" in op ? op.clusterId : "targetId" in op ? op.targetId : "Cụm"
      addLog("Thao tác bị từ chối", errTarget, e instanceof Error ? e.message : "Không thể lưu", "Bị từ chối")
      notify(e instanceof Error ? e.message : "Không thể lưu dữ liệu trên trình duyệt", "error")
      return false
    } finally {
      queueMicrotask(() => operationLocks.current.delete(key))
    }
  }
  const go = (next: Screen) => {
    if (!screenAllowed(actor, next)) return notify("Trang này không thuộc quyền truy cập của tài khoản.", "error")
    if (dirty && !window.confirm("Có nội dung chưa lưu. Rời trang sẽ bỏ thay đổi chưa lưu; bản nháp tiếp nhận vẫn được giữ riêng cho tài khoản.")) return
    setDirty(false)
    setScreen(next)
  }
  const openReport = (id: string, section: ReportSection = "information") => {
    if (!permittedReports.some((r) => r.id === id)) return notify("Không có quyền xem phản ánh này.", "error")
    setReportSection(section)
    setSelectedReport(id)
    go("report-detail")
  }
  const openCase = (id: string, section = "Tổng quan") => {
    if (!permittedCases.some((c) => c.id === id)) return notify("Không có quyền xem hồ sơ này.", "error")
    setCaseSection(section)
    setSelectedCase(id)
    go("case-detail")
  }
  const openGraph = (id: string) => {
    if (!screenAllowed(actor, "graph") || !permittedReports.some((r) => r.cluster === id))
      return notify("Không có dữ liệu sơ đồ trong phạm vi tài khoản.", "error")
    setSelectedCluster(id)
    go("graph")
  }
  const openAlert = (id: string) => {
    const a = alerts.find((x) => x.id === id)
    if (!screenAllowed(actor, "alerts") || !a) return notify("Không có quyền xem cảnh báo này.", "error")
    setSelectedAlert(id)
    if (a.clusterId) setSelectedCluster(a.clusterId)
    setAlertModal(true)
  }
  const openCreate = (context?: GraphCaseInheritedContext) => {
    if (!permit(actor, "case.create")) return notify("Chỉ cán bộ phân tích được tạo hồ sơ.", "error")
    if (!clusterReports.length) return notify("Không có nguồn cụm trong phạm vi.", "error")
    setCaseDraftContext(context || null)
    setCaseModal(true)
  }
  const switchAccount = (id: string) => {
    const next = accounts.find((a) => a.id === id)
    if (!next?.active) return notify("Tài khoản đã khóa hoặc không tồn tại.", "error")
    if ((dirty || caseModal) && !window.confirm("Chuyển tài khoản sẽ bỏ thay đổi chưa lưu trên hồ sơ/phân tích. Bản nháp tiếp nhận được giữ riêng cho từng tài khoản. Tiếp tục?")) return
    addLog("Chuyển tài khoản thử nghiệm", id, `Từ ${actor.id}`)
    setCaseModal(false)
    setAlertModal(false)
    setLogModal(null)
    setAccountId(id)
    const firstCluster = reports.find((r) => r.cluster && canReadReport(next, r, cases))?.cluster
    if (firstCluster) setSelectedCluster(firstCluster)
    setScreen(homeScreen(next))
    setDirty(false)
    setViewVersion((v) => v + 1)
  }
  const submitIntake = (payload: IntakePayload): IntakeResult => {
    const currentActor = latestAccounts().find((a) => a.id === accountId)
    if (!currentActor || !permit(currentActor, "report.create")) return { ok: false, error: "Tài khoản không có quyền tạo phản ánh." }
    if (!payload.report.title.trim() || !payload.report.content.trim() || !Number.isFinite(payload.report.amount) || payload.report.amount < 0 || (payload.report.transferStatus === "Có" && payload.report.amount <= 0))
      return { ok: false, error: "Kiểm tra tiêu đề, nội dung và số tiền trước khi gửi." }
    try {
      if (payload.sample && reports.some((r) => r.id === "PA-013")) return { ok: false, error: "Tình huống mẫu đã được tạo." }
      const r = buildSubmittedReport(payload, reports, currentActor, samplePeople("PA-013")?.people)
      const log: LogItem = {
        time: nowISO(), user: actor.id, role: actor.role, unitId: actor.unitId,
        category: "Nghiệp vụ", action: "Tạo phản ánh", target: r.id, result: "Thành công",
        detail: `${r.amount} triệu; chờ tiếp nhận, chưa liên kết.`,
      }
      commit([r, ...reports], cases, accounts, [log, ...logs])
      setDirty(false)
      return { ok: true, report: r }
    } catch {
      return { ok: false, error: "Chưa lưu được phản ánh trên trình duyệt. Nội dung nhập được giữ để thử lại." }
    }
  }
  const updateReport = (next: Report, intent?: "extract-save" | "extract-start") => {
    const old = reports.find((r) => r.id === next.id)
    if (!old) return false
    if (intent === "extract-save") return run({ type: "extract-save", id: next.id, patch: next })
    if (intent === "extract-start") return run({ type: "extract-start", id: next.id })
    if (next.cluster && next.cluster !== old.cluster) return run({ type: "link", id: next.id, clusterId: next.cluster })
    const removed = (old.rejectedClusters || []).find((x) => !next.rejectedClusters?.includes(x))
    const added = next.rejectedClusters?.find((x) => !old.rejectedClusters?.includes(x))
    if (removed || added) return run({ type: "proposal", id: next.id, clusterId: (removed || added)!, restore: !!removed })
    if (next.extracted && !old.extracted && !next.reviewed) return run({ type: "extract-start", id: next.id })
    return run({ type: "extract-save", id: next.id, patch: next })
  }
  const reset = () => {
    if (!permit(actor, "account.manage") || !window.confirm("Khôi phục dữ liệu thử nghiệm? Nhật ký cũ được giữ lại.")) return
    try {
      const fresh = makeSampleData(nowDate())
      commit(fresh.reports.map(migrateReport), fresh.cases.map(migrateCase), accounts, [
        { time: nowISO(), user: actor.id, role: actor.role, unitId: actor.unitId, category: "Quản trị", action: "Đặt lại dữ liệu thử nghiệm", target: "Dữ liệu thử nghiệm", result: "Thành công" },
        ...logs,
      ], clusterSeeds)
      for (const key of Object.keys(localStorage)) if (key.startsWith("scamgraph-intake:") || key.startsWith("scamgraph-graph-layout:")) localStorage.removeItem(key)
      setViewVersion((v) => v + 1)
      notify("Đã khôi phục dữ liệu; giữ nguyên nhật ký và tài khoản.")
    } catch {
      notify("Không thể khôi phục dữ liệu.", "error")
    }
  }

  if (!loggedIn)
    return (
      <>
        <Login onLogin={(requestedRole) => {
          const id = accountForRole(requestedRole), a = accounts.find((x) => x.id === id)
          if (!a?.active) return notify("Tài khoản đã bị khóa.", "error")
          setAccountId(id); setScreen(homeScreen(a)); setLoggedIn(true)
          setLogs((v) => capLogs([{ time: nowISO(), user: a.id, role: a.role, unitId: a.unitId, category: "Quản trị", action: "Đăng nhập mô phỏng", target: a.id, result: "Thành công" }, ...v]))
        }} />
        {toast && <div className="toast toast-error" role="alert">{toast}</div>}
      </>
    )

  if (!actor.active)
    return (
      <div className="page-stack role-blocked">
        <Card className="role-panel">
          <h1>Tài khoản không hoạt động</h1>
          <p>Không thể truy cập dữ liệu. Liên hệ quản trị hệ thống để kiểm tra quyền.</p>
          <Button onClick={() => setLoggedIn(false)}>Đăng xuất</Button>
        </Card>
      </div>
    )

  const notFound = (
    <Card className="role-panel">
      <h2>Không có quyền truy cập đối tượng</h2>
      <p>Đối tượng không tồn tại hoặc nằm ngoài phạm vi tài khoản.</p>
      <Button onClick={() => go(homeScreen(actor))}>Về trang công việc</Button>
    </Card>
  )

  const globalSearchItems: GlobalSearchItem[] = [
    ...(screenAllowed(actor, "report-detail")
      ? permittedReports.map((r) => ({
          id: r.id,
          kind: "Phản ánh" as const,
          title: `${r.id} · ${r.title}`,
          sub: `${r.amount} triệu · ${r.account || r.phone || r.source}`,
          searchText: `${r.id} ${r.title} ${r.account || ""} ${r.phone || ""}`.toLowerCase(),
          onSelect: () => openReport(r.id),
        }))
      : []),
    ...(screenAllowed(actor, "case-detail")
      ? permittedCases.map((c) => ({
          id: c.id,
          kind: "Hồ sơ" as const,
          title: `${c.id} · ${c.name}`,
          sub: `${c.status} · ${c.officer}`,
          searchText: `${c.id} ${c.name} ${c.reportIds.join(" ")}`.toLowerCase(),
          onSelect: () => openCase(c.id),
        }))
      : []),
  ]

  return (
    <>
      <AppChrome
        actor={actor} activeScreen={activeScreen} accounts={accounts} accountId={accountId} dirty={dirty}
        searchItems={globalSearchItems}
        onNavigate={go} onSwitchAccount={switchAccount} onReset={reset}
        onLogout={() => { addLog("Đăng xuất", actor.id); setLoggedIn(false) }} onFormDirty={() => setDirty(true)}
      >
        <div key={`${actor.id}:${actor.role}:${actor.unitId}:${viewVersion}`}>
          {citizen && (
            <nav className="citizen-section-nav" aria-label="Cổng phản ánh">
              <a href="#reports" onClick={(e) => { e.preventDefault(); go("reports") }}>Phản ánh của tôi</a>
              <a href="#new-report" onClick={(e) => { e.preventDefault(); go("new-report") }}>Gửi phản ánh</a>
            </nav>
          )}
          <div className="role-context"><b>{role}</b><span>{roleTask[role]}</span></div>
          {activeScreen === "dashboard" && (
            <>
              <RoleWork actor={actor} reports={permittedReports} cases={permittedCases} onReport={(id) => openReport(id, "processing")} onCase={openCase} />
              <details className="role-statistics">
                <summary>Thống kê phản ánh và cụm liên kết trong đơn vị</summary>
                <Dashboard reports={permittedReports} cases={permittedCases} clusters={dynamicClusters} alerts={alerts} onReports={() => go("reports")} onCase={openCase} onReport={openReport} onGraph={openGraph} onAlert={openAlert} />
              </details>
            </>
          )}
          {activeScreen === "reports" && <Reports citizen={citizen} actor={actor} canCreate={permit(actor, "report.create")} reports={permittedReports} summary={<WorkSummary actor={actor} reports={permittedReports} cases={permittedCases} />} onNew={() => go("new-report")} onOpen={openReport} />}
          {activeScreen === "new-report" && (permit(actor, "report.create") ? (
            <Suspense fallback={<Card className="role-panel"><p className="muted">Đang tải biểu mẫu tiếp nhận...</p></Card>}>
              <ReportIntake key={`${accountId}:${viewVersion}`} citizen={citizen} storagePrefix={`scamgraph-intake:${accountId}`} reports={permittedReports} onSubmit={submitIntake} onOpen={openReport} onList={() => go("reports")} />
            </Suspense>
          ) : notFound)}
          {activeScreen === "report-detail" && (report ? (citizen ? <CitizenReportView report={report} initialTab={reportSection} onBack={() => go("reports")} processing={<ReceptionPanel report={report} actor={actor} accounts={accounts} cases={cases} onAction={run} showSupplements={false} />} /> : <ReportDetail key={report.id} report={report} initialTab={reportSection} logs={scopedLogs.filter((log) => log.target === report.id)} reports={permittedReports} clusters={dynamicClusters} canAnalyze={permit(actor, "report.analyze", report, cases)} canReveal={permit(actor, "sensitive.read", report, cases)} actor={actor} accounts={accounts} cases={cases} onAction={run} onBack={() => go("reports")} onGraph={() => report.cluster && openGraph(report.cluster)} onLog={(a, t, d) => { if (a === "Xem thông tin đã che" && permit(actor, "sensitive.read", report, cases)) addLog(a, t, d) }} onUpdate={updateReport} notify={notify} />) : notFound)}
          {activeScreen === "graph" && (activeCluster && graphReports.length ? (
            <Suspense fallback={<Card className="role-panel"><p className="muted">Đang tải đồ thị liên kết...</p></Card>}>
              <LinkGraph key={activeCluster.id} cluster={activeCluster} clusters={dynamicClusters} reports={graphReports} allReports={permittedReports} total={clusterTotal} hasNew={false} allowCreate={permit(actor, "case.create")} canLink={(r: Report) => actor.role === R.analyst && !!r.reviewed && permit(actor, "report.link", r, cases)} onLink={(id, confirm) => run({ type: confirm ? "link" : "unlink", id, clusterId: activeCluster.id })} onSelectCluster={setSelectedCluster} onCreateCluster={(name, reportIds) => run({ type: "cluster-create", name, reportIds })} onMergeCluster={(sourceId, targetId) => run({ type: "cluster-merge", sourceId, targetId })} onSplitCluster={(clusterId, reportIds, newName) => run({ type: "cluster-split", clusterId, reportIds, newName })} onReport={openReport} onAlert={() => { const a = alerts.find((a) => a.clusterId === activeCluster.id); if (a) openAlert(a.id) }} onCreateCase={openCreate} />
            </Suspense>
          ) : <EmptyState>Không có cụm liên kết trong phạm vi tài khoản.</EmptyState>)}
          {activeScreen === "alerts" && <Alerts alerts={alerts} reports={permittedReports} selectedId={selectedAlert} onOpen={openAlert} onSelectionChange={setSelectedAlert} onGraph={openGraph} allowCreate={permit(actor, "case.create")} onCreate={(id) => { if (id) setSelectedCluster(id); if (!permit(actor, "case.create")) return; setCaseModal(true) }} />}
          {activeScreen === "cases" && (<><WorkSummary actor={actor} reports={permittedReports} cases={permittedCases} /><Cases cases={permittedCases} reports={permittedReports} canCreate={permit(actor, "case.create")} onOpen={openCase} onCreate={() => openCreate()} /></>)}
          {activeScreen === "case-detail" && (item ? <CaseDetail key={item.id} item={item} initialTab={caseSection} reports={permittedReports} actor={actor} accounts={accounts} onAction={run} onReport={openReport} onBack={() => go("cases")} onLogs={permit(actor, "logs.read") ? () => go("logs") : undefined} onDraftChange={setDirty} /> : notFound)}
          {activeScreen === "accounts" && permit(actor, "account.manage") && <AccountManager accounts={accounts} onAction={run} />}
          {activeScreen === "logs" && permit(actor, "logs.read") && <Logs logs={scopedLogs} onOpen={(l) => { if (scopedLogs.includes(l)) setLogModal(l) }} />}
        </div>
      </AppChrome>
      {toast && <div className={`toast toast-${toastType}`} role="status">{toast}</div>}
      {caseModal && activeCluster && permit(actor, "case.create") && <CreateCaseModal key={selectedCluster} cluster={activeCluster} clusters={dynamicClusters} reportIds={clusterReports.map((r) => r.id)} reportCount={clusterReports.length} total={clusterTotal} relatedCases={relatedSourceCases(permittedCases, actor, activeCluster.id)} inheritedContext={caseDraftContext} onOpenRelated={(id) => { setCaseModal(false); setCaseDraftContext(null); openCase(id) }} onClusterChange={(id) => { setCaseDraftContext(null); setSelectedCluster(id) }} onClose={() => { setCaseModal(false); setCaseDraftContext(null) }} onCreate={(data) => run({ type: "create-case", name: data.name, clusterId: data.clusterId, note: data.note, duplicateConsent: data.duplicateConsent })} />}
      {alertModal && activeAlert && screenAllowed(actor, "alerts") && <AlertDetail alert={activeAlert} reports={permittedReports} allowCreate={permit(actor, "case.create")} onClose={() => setAlertModal(false)} onGraph={() => { setAlertModal(false); if (activeAlert.clusterId) openGraph(activeAlert.clusterId) }} onCreate={() => { if (!permit(actor, "case.create")) return; setAlertModal(false); if (activeAlert.clusterId) setSelectedCluster(activeAlert.clusterId); setCaseModal(true) }} />}
      {logModal && permit(actor, "logs.read") && scopedLogs.some((l) => l === logModal) && (
        <Modal title={`Chi tiết nhật ký — ${logModal.action}`} onClose={() => setLogModal(null)}>
          <DetailRows rows={[["Thời gian", formatDateTime(logModal.time)], ["Tài khoản", logModal.user], ["Vai trò tại thời điểm thao tác", logModal.role], ["Đối tượng", logModal.target], ["Kết quả", logModal.result], ["Chi tiết", logModal.detail || "Không có thay đổi dữ liệu."]]} />
        </Modal>
      )}
    </>
  )
}
