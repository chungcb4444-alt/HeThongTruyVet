import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react"
import type { Cluster, Report } from "../../types/types"
import type { GraphCaseInheritedContext } from "../cases/CreateCaseModal"
import { Button, Field, Modal, PageHeader } from "../../components/common"
import { buildConnectedComponents } from "../../core/clustering"
import { formatDateTime } from "../../utils/demoTime"
import { getEntities, sameEntity } from "../../utils/entity"
import GraphCanvas from "./GraphCanvas"
import GraphInspector from "./GraphInspector"
import GraphToolbar from "./GraphToolbar"
import {
  CANVAS_H,
  buildGraphLayout,
  stressData,
  type View,
} from "./graphModel"
import { GRAPH_LINK_KEYS, selectGraphData } from "./graphSelectors"
import "./linkGraph.css"

export { selectGraphData }

const GRAPH_LAYOUT_PREFIX = "scamgraph-graph-layout:"

type NodeOffsets = Record<string, { x: number; y: number }>

function readGraphLayout(clusterId: string): NodeOffsets {
  try {
    const raw = localStorage.getItem(`${GRAPH_LAYOUT_PREFIX}${clusterId}`)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {}
    const valid: NodeOffsets = {}
    for (const [key, val] of Object.entries(parsed)) {
      if (
        val &&
        typeof val === "object" &&
        typeof (val as { x?: unknown }).x === "number" &&
        Number.isFinite((val as { x: number }).x) &&
        typeof (val as { y?: unknown }).y === "number" &&
        Number.isFinite((val as { y: number }).y)
      ) {
        valid[key] = {
          x: (val as { x: number }).x,
          y: (val as { y: number }).y,
        }
      }
    }
    return valid
  } catch {
    return {}
  }
}

function writeGraphLayout(clusterId: string, offsets: NodeOffsets) {
  try {
    const key = `${GRAPH_LAYOUT_PREFIX}${clusterId}`
    if (!Object.keys(offsets).length) {
      localStorage.removeItem(key)
    } else {
      localStorage.setItem(key, JSON.stringify(offsets))
    }
  } catch {
    /* Ignore quota or storage restrictions. */
  }
}

export default function LinkGraph({
  cluster,
  clusters = [],
  reports,
  allReports = reports,
  onReport,
  onAlert,
  onCreateCase,
  allowCreate = true,
  canLink,
  onLink,
  onSelectCluster,
  onCreateCluster,
  onMergeCluster,
  onSplitCluster,
}: {
  cluster: Cluster
  clusters?: Cluster[]
  reports: Report[]
  allReports?: Report[]
  total: number
  hasNew: boolean
  onReport: (id: string) => void
  onAlert: () => void
  allowCreate?: boolean
  onCreateCase: (context?: GraphCaseInheritedContext) => void
  canLink: (report: Report) => boolean
  onLink: (id: string, confirm: boolean) => boolean
  onSelectCluster?: (id: string) => void
  onCreateCluster?: (name: string, reportIds: string[]) => boolean
  onMergeCluster?: (sourceId: string, targetId: string) => boolean
  onSplitCluster?: (
    clusterId: string,
    reportIds: string[],
    newName: string,
  ) => boolean
}) {
  const [clusterAction, setClusterAction] = useState<
    "create" | "merge" | "split" | null
  >(null)
  const [newClusterName, setNewClusterName] = useState("")
  const [pickedIds, setPickedIds] = useState<string[]>([])
  const [mergeTargetId, setMergeTargetId] = useState("")
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [compact, setCompact] = useState(() => window.innerWidth <= 1500)
  useEffect(() => {
    const media = window.matchMedia("(max-width: 1500px)")
    const update = () => setCompact(media.matches)
    media.addEventListener("change", update)
    return () => media.removeEventListener("change", update)
  }, [])
  const [loadMode, setLoadMode] = useState(false)
  const stress = useMemo(() => (loadMode ? stressData() : []), [loadMode])
  const [previewReport, setPreviewReport] = useState<Report | null>(null)
  const [query, setQuery] = useState("")
  const [type, setType] = useState("all")
  const [grouping, setGrouping] = useState("behavior")
  const [groupPage, setGroupPage] = useState(0)
  const [entityPage, setEntityPage] = useState(0)
  const [reportPage, setReportPage] = useState(0)
  const [sourcePage, setSourcePage] = useState(0)
  const [sourceQuery, setSourceQuery] = useState("")
  const [selected, setSelected] = useState("")
  const [hover, setHover] = useState("")
  const [isolate, setIsolate] = useState(false)
  const [showLabels, setShowLabels] = useState(true)
  const [offsets, setOffsets] = useState<NodeOffsets>(() =>
    readGraphLayout(cluster.id),
  )
  useEffect(() => {
    setOffsets(loadMode ? {} : readGraphLayout(cluster.id))
  }, [cluster.id, loadMode])
  useEffect(() => {
    if (loadMode) return
    writeGraphLayout(cluster.id, offsets)
  }, [cluster.id, loadMode, offsets])
  const [view, setView] = useState<View>({ x: 0, y: 0, w: 1000, h: CANVAS_H })
  const [size, setSize] = useState({ w: 1000, h: CANVAS_H })
  const [panning, setPanning] = useState(false)
  const [dragging, setDragging] = useState(false)

  const svgRef = useRef<SVGSVGElement | null>(null)
  const sizeRef = useRef(size)
  sizeRef.current = size
  const userTransformedRef = useRef(false)
  const captureTargetRef = useRef<Element | null>(null)
  const dragRef = useRef<{
    id: string
    startX: number
    startY: number
    baseX: number
    baseY: number
  } | null>(null)
  const panRef = useRef<{
    clientX: number
    clientY: number
    scale: number
    baseX: number
    baseY: number
  } | null>(null)
  const movedRef = useRef(false)
  const rafRef = useRef<number | null>(null)
  const pendingDragRef = useRef<{ id: string; x: number; y: number } | null>(null)
  const pendingPanRef = useRef<{ x: number; y: number } | null>(null)

  const data = loadMode ? stress : reports
  const layout = useMemo(
    () =>
      buildGraphLayout({
        data,
        clusterId: cluster.id,
        query,
        type,
        grouping,
        groupPage,
        reportPage,
        entityPage,
        selected,
        hover,
        isolate,
        showLabels,
        offsets,
      }),
    [
      data,
      cluster.id,
      query,
      type,
      grouping,
      groupPage,
      reportPage,
      entityPage,
      selected,
      hover,
      isolate,
      showLabels,
      offsets,
    ],
  )

  const {
    matchingReports,
    total,
    confirmedReports,
    groups,
    shownGroups,
    groupReports,
    reportPages,
    reportPageSafe,
    drawnReports,
    filteredEntities,
    entityPages,
    entityPageSafe,
    shownEntities,
    nodes,
    edges,
    positions,
    chosenNode,
    chosenEdge,
    activeNodes,
    dimming,
    edgeViews,
  } = layout

  const sources = chosenEdge?.reports || chosenNode?.reports || matchingReports
  const hasBasis = (r: Report) =>
    data.some(
      (o) =>
        o.id !== r.id &&
        o.cluster === cluster.id &&
        GRAPH_LINK_KEYS.some((k) => sameEntity(k, r[k], o[k])),
    )

  const choose = (id: string) => {
    if (movedRef.current) {
      movedRef.current = false
      return
    }
    if (id) setDetailsOpen(true)
    setSelected(id)
    if (!id) setIsolate(false)
    setSourcePage(0)
    setSourceQuery("")
  }
  const resetView = () => {
    userTransformedRef.current = false
    setSelected("")
    setHover("")
    setIsolate(false)
    setGroupPage(0)
    setEntityPage(0)
    setReportPage(0)
    setSourcePage(0)
    setSourceQuery("")
    setOffsets({})
  }
  const toSvg = (clientX: number, clientY: number) => {
    const svg = svgRef.current
    const ctm = svg?.getScreenCTM()
    if (!svg || !ctm) return { x: 0, y: 0 }
    const pt = svg.createSVGPoint()
    pt.x = clientX
    pt.y = clientY
    const p = pt.matrixTransform(ctm.inverse())
    return { x: p.x, y: p.y }
  }

  const flushFrame = () => {
    rafRef.current = null
    const dragPatch = pendingDragRef.current
    if (dragPatch) {
      pendingDragRef.current = null
      setOffsets((prev) => ({
        ...prev,
        [dragPatch.id]: { x: dragPatch.x, y: dragPatch.y },
      }))
    }
    const panPatch = pendingPanRef.current
    if (panPatch) {
      pendingPanRef.current = null
      setView((v) => ({ ...v, x: panPatch.x, y: panPatch.y }))
    }
  }

  const onSurfaceMove = (e: ReactPointerEvent) => {
    if (dragRef.current) {
      const d = dragRef.current
      const p = toSvg(e.clientX, e.clientY)
      const dx = p.x - d.startX
      const dy = p.y - d.startY
      if (Math.abs(dx) + Math.abs(dy) > 3) movedRef.current = true
      pendingDragRef.current = { id: d.id, x: d.baseX + dx, y: d.baseY + dy }
      if (rafRef.current === null) rafRef.current = requestAnimationFrame(flushFrame)
    } else if (panRef.current) {
      const d = panRef.current
      const dx = (e.clientX - d.clientX) * d.scale
      const dy = (e.clientY - d.clientY) * d.scale
      if (Math.abs(dx) + Math.abs(dy) > 3) {
        movedRef.current = true
        userTransformedRef.current = true
      }
      pendingPanRef.current = { x: d.baseX - dx, y: d.baseY - dy }
      if (rafRef.current === null) rafRef.current = requestAnimationFrame(flushFrame)
    }
  }

  const endGesture = (e?: ReactPointerEvent<Element>) => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current)
      flushFrame()
    }
    const target = captureTargetRef.current || e?.currentTarget
    if (target && e) {
      try {
        if (target.hasPointerCapture?.(e.pointerId))
          target.releasePointerCapture(e.pointerId)
      } catch {
        /* Ignore synthetic events without an active capture. */
      }
    }
    captureTargetRef.current = null
    dragRef.current = null
    panRef.current = null
    setPanning(false)
    setDragging(false)
  }

  const zoomBy = (delta: number) => {
    userTransformedRef.current = true
    setView((v) => {
      const k = sizeRef.current.w / v.w
      const nextK = Math.min(2.5, Math.max(0.25, k + delta))
      const f = k / nextK
      const w = v.w * f
      const h = v.h * f
      return { x: v.x + (v.w - w) / 2, y: v.y + (v.h - h) / 2, w, h }
    })
  }
  const fit = () => {
    userTransformedRef.current = false
    const currentSize = sizeRef.current
    if (!nodes.length) {
      setView({ x: 0, y: 0, w: currentSize.w, h: currentSize.h })
      return
    }
    const xs = nodes.map((n) => positions.get(n.id)?.x ?? n.x)
    const ys = nodes.map((n) => positions.get(n.id)?.y ?? n.y)
    const minX = Math.min(...xs) - 32
    const minY = Math.min(...ys) - 32
    const maxX =
      Math.max(...nodes.map((n) => (positions.get(n.id)?.x ?? n.x) + n.w)) + 32
    const maxY =
      Math.max(...nodes.map((n) => (positions.get(n.id)?.y ?? n.y) + n.h)) + 32
    let w = Math.max(1, maxX - minX)
    let h = Math.max(1, maxY - minY)
    const aspect = currentSize.w / Math.max(1, currentSize.h)
    if (w / h < aspect) w = h * aspect
    else h = w / aspect
    setView({
      x: minX - (w - (maxX - minX)) / 2,
      y: minY - (h - (maxY - minY)) / 2,
      w,
      h,
    })
  }

  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    const observer = new ResizeObserver(() => {
      const rect = svg.getBoundingClientRect()
      if (rect.width <= 0) return
      const nextSize = { w: Math.round(rect.width), h: Math.round(rect.height) }
      setSize((prev) => {
        if (prev.w === nextSize.w && prev.h === nextSize.h) return prev
        if (userTransformedRef.current && prev.w > 0 && prev.h > 0) {
          const rx = nextSize.w / prev.w
          const ry = nextSize.h / prev.h
          setView((v) => {
            const cx = v.x + v.w / 2
            const cy = v.y + v.h / 2
            const w = v.w * rx
            const h = v.h * ry
            return { x: cx - w / 2, y: cy - h / 2, w, h }
          })
        }
        return nextSize
      })
    })
    observer.observe(svg)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    if (userTransformedRef.current) return
    const frame = requestAnimationFrame(fit)
    return () => cancelAnimationFrame(frame)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grouping, type, query, loadMode, groupPage, entityPage, reportPage, size])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return
      setSelected("")
      setHover("")
      setIsolate(false)
      setDetailsOpen(false)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])
  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      zoomBy(e.deltaY < 0 ? 0.12 : -0.12)
    }
    svg.addEventListener("wheel", onWheel, { passive: false })
    return () => svg.removeEventListener("wheel", onWheel)
  }, [size])

  const inspector = (
    <GraphInspector
      cluster={cluster}
      loadMode={loadMode}
      chosenNode={chosenNode}
      chosenEdge={chosenEdge}
      sources={sources}
      sourceQuery={sourceQuery}
      sourcePage={sourcePage}
      canLink={canLink}
      hasBasis={hasBasis}
      onSourceQueryChange={(v) => {
        setSourceQuery(v)
        setSourcePage(0)
      }}
      onSourcePageChange={setSourcePage}
      onPreviewReport={setPreviewReport}
      onReport={onReport}
      onLink={onLink}
    />
  )

  return (
    <div
      className={`link-explorer page-stack ${compact ? "compact-explorer" : ""}`}
    >
      <PageHeader
        title="Phân tích liên kết"
        description="Khám phá nhóm phản ánh, thực thể và căn cứ quan hệ."
        action={
          compact && (
            <button
              className="btn btn-secondary"
              onClick={() => setDetailsOpen(true)}
            >
              Chi tiết và nguồn liên kết
            </button>
          )
        }
      />
      <div className="cluster-summary">
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <span className="cluster-id">
              {loadMode ? "THỬ TẢI ĐỘC LẬP" : cluster.id}
            </span>
            {!loadMode && clusters.length > 1 && onSelectCluster && (
              <select
                aria-label="Chọn cụm liên kết"
                value={cluster.id}
                onChange={(e) => onSelectCluster(e.target.value)}
                style={{ width: "auto", minHeight: 32, padding: "4px 10px", fontSize: 13 }}
              >
                {clusters.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.id} · {c.name} ({c.score}đ)
                  </option>
                ))}
              </select>
            )}
          </div>
          <h1 className="cluster-name">
            {loadMode
              ? "1.000 phản ánh giả lập cùng một tài khoản"
              : cluster.name}
          </h1>
          <p>
            Kết quả hỗ trợ xác minh; không suy diễn danh tính, quyền sở hữu tài
            khoản hoặc dòng tiền.
          </p>
        </div>
        <div className="cluster-numbers">
          <div>
            <span>Phản ánh phù hợp</span>
            <b>
              {matchingReports.length}/{data.length}
            </b>
          </div>
          <div>
            <span>Đã xác nhận</span>
            <b>{confirmedReports.length}</b>
          </div>
          <div>
            <span>Tổng số tiền</span>
            <b>{total} triệu</b>
          </div>
        </div>
        <div className="cluster-actions">
          <button
            className="btn btn-secondary"
            disabled={loadMode}
            onClick={onAlert}
          >
            Xem lý do cảnh báo
          </button>
          {allowCreate && !loadMode && onCreateCluster && (
            <button
              className="btn btn-secondary"
              onClick={() => {
                setNewClusterName("")
                setPickedIds([])
                setClusterAction("create")
              }}
            >
              Tạo cụm mới
            </button>
          )}
          {allowCreate && !loadMode && onMergeCluster && clusters.length >= 2 && (
            <button
              className="btn btn-secondary"
              onClick={() => {
                const other = clusters.find((c) => c.id !== cluster.id)?.id || ""
                setMergeTargetId(other)
                setClusterAction("merge")
              }}
            >
              Gộp cụm
            </button>
          )}
          {allowCreate && !loadMode && onSplitCluster && confirmedReports.length >= 2 && (
            <button
              className="btn btn-secondary"
              onClick={() => {
                setNewClusterName("")
                setPickedIds([])
                setClusterAction("split")
              }}
            >
              Tách cụm
            </button>
          )}
          {allowCreate && (
            <button
              className="btn btn-primary"
              disabled={loadMode}
              onClick={() => {
                if (loadMode) return
                const allConfirmedInCluster = reports.filter(
                  (r) => r.cluster === cluster.id,
                )
                const confirmedIds = allConfirmedInCluster.map((r) => r.id)
                const confirmedEntities = getEntities(allConfirmedInCluster)
                const entityLabels = [
                  ...confirmedEntities.accounts.map((v) => `Tài khoản: ${v}`),
                  ...confirmedEntities.phones.map((v) => `SĐT: ${v}`),
                  ...confirmedEntities.websites.map((v) => `Website: ${v}`),
                ]
                const isConfirmedFocus = chosenEdge
                  ? chosenEdge.status === "confirmed"
                  : chosenNode
                    ? chosenNode.reports.some((r) => r.cluster === cluster.id)
                    : false
                const focusLabel = isConfirmedFocus
                  ? chosenEdge
                    ? `${chosenEdge.from.title} → ${chosenEdge.to.title}`
                    : chosenNode?.title
                  : undefined
                const noteParts = [
                  `Kế thừa từ đồ thị cụm ${cluster.id} (${confirmedIds.length} phản ánh đã xác nhận: ${confirmedIds.join(", ") || "Chưa có"}).`,
                  entityLabels.length
                    ? `Thực thể đã xác nhận liên quan: ${entityLabels.slice(0, 8).join("; ")}.`
                    : "",
                  focusLabel ? `Trọng tâm đang chọn: ${focusLabel}.` : "",
                ].filter(Boolean)
                onCreateCase({
                  confirmedReportIds: confirmedIds,
                  entities: entityLabels,
                  focusLabel,
                  suggestedNote: noteParts.join(" "),
                })
              }}
            >
              Tạo hồ sơ từ cụm
            </button>
          )}
        </div>
      </div>
      <label className="load-toggle">
        <input
          type="checkbox"
          checked={loadMode}
          onChange={(e) => {
            setLoadMode(e.target.checked)
            setQuery("")
            setType("all")
            resetView()
          }}
        />
        Thử tải riêng 1.000 phản ánh · không lưu vào dữ liệu demo, không lập hồ
        sơ từ thử tải
      </label>
      <GraphToolbar
        query={query}
        type={type}
        grouping={grouping}
        selected={selected}
        isolate={isolate}
        showLabels={showLabels}
        hasSavedLayout={Object.keys(offsets).length > 0}
        zoomPercent={Math.round((size.w / view.w) * 100)}
        onQueryChange={(v) => {
          setQuery(v)
          resetView()
        }}
        onTypeChange={(v) => {
          setType(v)
          resetView()
        }}
        onGroupingChange={(v) => {
          setGrouping(v)
          resetView()
        }}
        onToggleIsolate={() => setIsolate((v) => !v)}
        onToggleLabels={setShowLabels}
        onResetLayout={() => {
          setOffsets({})
          if (!loadMode) writeGraphLayout(cluster.id, {})
        }}
        onZoomBy={zoomBy}
        onFit={fit}
      />
      <div className="graph-counts">
        <span>
          {shownGroups.length}/{groups.length} nhóm · {drawnReports.length}/
          {groupReports.length} phản ánh · {shownEntities.length}/
          {filteredEntities.length} thực thể · {nodes.length} nút / {edges.length}{" "}
          cạnh
        </span>
        <span>
          Nét liền đậm: cán bộ đã xác nhận · Nét đứt: hệ thống gợi ý. Rê hoặc
          chọn một nút để hiện nhãn và làm nổi nhánh; kéo nút để sắp xếp, kéo
          nền để di chuyển, cuộn để thu phóng.
        </span>
      </div>
      <div className="explorer-layout">
        <GraphCanvas
          svgRef={svgRef}
          view={view}
          panning={panning}
          dragging={dragging}
          nodes={nodes}
          edges={edges}
          edgeViews={edgeViews}
          positions={positions}
          activeNodes={activeNodes}
          dimming={dimming}
          selected={selected}
          showLabels={showLabels}
          hasMatchingReports={matchingReports.length > 0}
          groupCount={groups.length}
          groupPage={groupPage}
          groupReportsCount={groupReports.length}
          reportPageSafe={reportPageSafe}
          reportPages={reportPages}
          filteredEntitiesCount={filteredEntities.length}
          entityPageSafe={entityPageSafe}
          entityPages={entityPages}
          onSurfaceMove={onSurfaceMove}
          onEndGesture={endGesture}
          onStartPan={(e) => {
            if (e.button !== 0) return
            try {
              e.currentTarget.setPointerCapture?.(e.pointerId)
              captureTargetRef.current = e.currentTarget
            } catch {
              /* Ignore synthetic events without an active pointerId. */
            }
            panRef.current = {
              clientX: e.clientX,
              clientY: e.clientY,
              scale: view.w / Math.max(1, size.w),
              baseX: view.x,
              baseY: view.y,
            }
            movedRef.current = false
            setPanning(true)
          }}
          onStartDrag={(e, nodeId) => {
            if (e.button !== 0) return
            e.stopPropagation()
            try {
              e.currentTarget.setPointerCapture?.(e.pointerId)
              captureTargetRef.current = e.currentTarget
            } catch {
              /* Ignore synthetic events without an active pointerId. */
            }
            const pt = toSvg(e.clientX, e.clientY)
            dragRef.current = {
              id: nodeId,
              startX: pt.x,
              startY: pt.y,
              baseX: offsets[nodeId]?.x || 0,
              baseY: offsets[nodeId]?.y || 0,
            }
            movedRef.current = false
            setDragging(true)
          }}
          onClearIfNotMoved={() => choose("")}
          onChoose={choose}
          onHover={setHover}
          onGroupPage={(d) => {
            setGroupPage((v) => v + d)
            setReportPage(0)
            setEntityPage(0)
            choose("")
          }}
          onReportPage={(d) => {
            setReportPage((v) => v + d)
            setEntityPage(0)
            choose("")
          }}
          onEntityPage={(d) => {
            setEntityPage((v) => Math.max(0, v + d))
            choose("")
          }}
        />
        {!compact && inspector}
        {compact && detailsOpen && !previewReport && (
          <Modal
            drawer
            title="Chi tiết liên kết và nguồn"
            onClose={() => setDetailsOpen(false)}
          >
            {inspector}
          </Modal>
        )}
      </div>
      {previewReport && (
        <Modal
          title="Phản ánh nguồn thử tải"
          closeLabel="Đóng nguồn thử tải"
          onClose={() => setPreviewReport(null)}
        >
          <b>{previewReport.id}</b>
          <p>{previewReport.content}</p>
          <p>Tiếp nhận: {formatDateTime(previewReport.receivedAt)}</p>
          <p>
            Số tiền: {previewReport.amount} triệu đồng · Chỉ dữ liệu thử tải,
            không lưu vào hồ sơ demo.
          </p>
        </Modal>
      )}
      {loadMode && (
        <p className="load-note">
          Thử tải chỉ kiểm tra 1.000 bản ghi giả lập trong trình duyệt. Không đo
          hoặc khẳng định khả năng của backend hay dữ liệu lớn hơn. Tắt thử tải
          để quay về cụm demo; dữ liệu và hồ sơ không thay đổi.
        </p>
      )}
      {clusterAction === "create" && onCreateCluster && (
        <Modal
          title="Tạo cụm liên kết mới"
          onClose={() => setClusterAction(null)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setClusterAction(null)}>
                Hủy
              </Button>
              <Button
                disabled={!newClusterName.trim() || !pickedIds.length}
                onClick={() => {
                  if (onCreateCluster(newClusterName.trim(), pickedIds))
                    setClusterAction(null)
                }}
              >
                Xác nhận tạo cụm
              </Button>
            </>
          }
        >
          <Field label="Tên cụm liên kết" required>
            <input
              placeholder="Ví dụ: Cụm giả danh sàn thương mại..."
              value={newClusterName}
              onChange={(e) => setNewClusterName(e.target.value)}
            />
          </Field>
          {(() => {
            const unlinkedReviewed = allReports.filter(
              (r) =>
                !r.cluster &&
                r.reviewed &&
                r.analysisStatus === "Đã kiểm tra",
            )
            const autoGroups = buildConnectedComponents(unlinkedReviewed)
            return (
              <>
                {autoGroups.length > 0 && (
                  <div style={{ margin: "12px 0" }}>
                    <strong style={{ fontSize: 13 }}>
                      Gợi ý thành phần liên thông ({autoGroups.length} nhóm)
                    </strong>
                    {autoGroups.map((g, idx) => (
                      <div
                        key={idx}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: 8,
                          padding: "8px 0",
                          borderBottom: "1px solid var(--color-border)",
                        }}
                      >
                        <span style={{ fontSize: 13 }}>
                          {g.reportIds.join(", ")} ·{" "}
                          {g.sharedEntities.map((e) => e.value).join(", ")}
                        </span>
                        <Button
                          variant="secondary"
                          onClick={() => setPickedIds(g.reportIds)}
                        >
                          Chọn nhóm
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
                <div style={{ display: "grid", gap: 6, marginTop: 10 }}>
                  <strong style={{ fontSize: 13 }}>
                    Phản ánh đã kiểm tra chưa thuộc cụm ({unlinkedReviewed.length})
                  </strong>
                  {unlinkedReviewed.map((r) => (
                    <label
                      key={r.id}
                      style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13 }}
                    >
                      <input
                        type="checkbox"
                        style={{ width: 16, height: 16, minHeight: 0 }}
                        checked={pickedIds.includes(r.id)}
                        onChange={(e) =>
                          setPickedIds((prev) =>
                            e.target.checked
                              ? [...prev, r.id]
                              : prev.filter((id) => id !== r.id),
                          )
                        }
                      />
                      <span>
                        <b>{r.id}</b> · {r.title} ({r.amount} triệu)
                      </span>
                    </label>
                  ))}
                  {!unlinkedReviewed.length && (
                    <p className="muted">
                      Chưa có phản ánh đã kiểm tra nào chưa liên kết cụm.
                    </p>
                  )}
                </div>
              </>
            )
          })()}
        </Modal>
      )}
      {clusterAction === "merge" && onMergeCluster && (
        <Modal
          title={`Gộp cụm ${cluster.id}`}
          onClose={() => setClusterAction(null)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setClusterAction(null)}>
                Hủy
              </Button>
              <Button
                disabled={!mergeTargetId || mergeTargetId === cluster.id}
                onClick={() => {
                  if (onMergeCluster(cluster.id, mergeTargetId))
                    setClusterAction(null)
                }}
              >
                Xác nhận gộp cụm
              </Button>
            </>
          }
        >
          <p className="muted">
            Toàn bộ phản ánh thuộc <b>{cluster.id}</b> sẽ được chuyển sang cụm
            đích và giữ nguyên thực thể đã xác minh.
          </p>
          <Field label="Chọn cụm đích">
            <select
              value={mergeTargetId}
              onChange={(e) => setMergeTargetId(e.target.value)}
            >
              {clusters
                .filter((c) => c.id !== cluster.id)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.id} · {c.name}
                  </option>
                ))}
            </select>
          </Field>
        </Modal>
      )}
      {clusterAction === "split" && onSplitCluster && (
        <Modal
          title={`Tách cụm ${cluster.id}`}
          onClose={() => setClusterAction(null)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setClusterAction(null)}>
                Hủy
              </Button>
              <Button
                disabled={
                  !newClusterName.trim() ||
                  !pickedIds.length ||
                  pickedIds.length >= confirmedReports.length
                }
                onClick={() => {
                  if (onSplitCluster(cluster.id, pickedIds, newClusterName.trim()))
                    setClusterAction(null)
                }}
              >
                Xác nhận tách cụm
              </Button>
            </>
          }
        >
          <Field label="Tên cụm mới sau khi tách" required>
            <input
              placeholder="Ví dụ: Nhánh tách riêng..."
              value={newClusterName}
              onChange={(e) => setNewClusterName(e.target.value)}
            />
          </Field>
          <p className="muted">
            Chọn các phản ánh muốn tách sang cụm mới (cần giữ lại ít nhất 1 phản
            ánh ở {cluster.id}).
          </p>
          <div style={{ display: "grid", gap: 6 }}>
            {confirmedReports.map((r) => (
              <label
                key={r.id}
                style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13 }}
              >
                <input
                  type="checkbox"
                  style={{ width: 16, height: 16, minHeight: 0 }}
                  checked={pickedIds.includes(r.id)}
                  onChange={(e) =>
                    setPickedIds((prev) =>
                      e.target.checked
                        ? [...prev, r.id]
                        : prev.filter((id) => id !== r.id),
                    )
                  }
                />
                <span>
                  <b>{r.id}</b> · {r.title} ({r.amount} triệu)
                </span>
              </label>
            ))}
          </div>
        </Modal>
      )}
    </div>
  )
}
