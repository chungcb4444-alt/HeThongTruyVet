# 02. Kiến trúc hệ thống đề xuất

## 1. Công nghệ & cấu trúc thư mục đề xuất

- **Backend stack:** Node.js 22/24 + TypeScript, **Fastify** (nhẹ, validate schema tốt, hỗ trợ plugin CORS/rate-limit/cookie gọn), **Zod** (kiểm tra payload đầu vào), **SQLite** (qua `better-sqlite3` hoặc Drizzle ORM với SQLite driver; dễ chuyển sang PostgreSQL khi cần mở rộng).
- **Lý do giữ lựa chọn mặc định:** Phù hợp quy mô bản demo nhiều máy (cài đặt 1 lệnh, không cần Docker/DB server rời khi chạy thử), chia sẻ trực tiếp kiểu TypeScript và hàm nghiệp vụ thuần với frontend React + Vite trong cùng repo.
- **Cấu trúc thư mục trong cùng repo:**
  - `src/` — Frontend React 19 + Vite (giữ nguyên cấu trúc module hiện tại).
  - `packages/domain/` (hoặc `src/domain/` không phụ thuộc DOM/React/localStorage) — Chứa types, logic thuần (`applyOperation`, `permit`, `riskScoring`, `clustering`, `receiptWorkflow`, `caseSources`, `reportSnapshot`, `entity`, `demoTime`).
  - `server/` — Ứng dụng Fastify:
    - `server/src/app.ts` — Khởi tạo Fastify, plugins (CORS, cookie/JWT, rate-limit).
    - `server/src/db/` — Kết nối SQLite, migrations SQL, seed dữ liệu mẫu.
    - `server/src/routes/` — REST endpoints (`auth`, `bootstrap`, `reports`, `cases`, `operations`, `logs`, `admin`).
    - `server/src/services/` — Transaction runner bọc quanh `applyOperation` dùng chung.

---

## 2. Giải quyết phụ thuộc ngược `core/` → `modules/`

### 2.1. Hiện trạng
Hiện tại `src/core/operations.ts` (dòng 14–26) đang import ngược từ lớp UI `modules/`:
- `../modules/authentication/access` (`R`, `UNIT`, `permit`, `canReadReport`, `canReadCase`)
- `../modules/cases/caseSources` (`relatedSourceCases`, `sameReportIds`, `duplicateConsentKey`)
- `../modules/cases/receiptWorkflow` (`caseReceiptAllowsWork`, `currentAssignment`, `requestKey`)
- `../modules/reports/reportSnapshot` (`reportSnapshotStale`)

Do `modules/` gắn với kiến trúc frontend, nếu server import trực tiếp `src/core/operations.ts` sẽ kéo theo phụ thuộc chéo với tầng UI/browser.

### 2.2. Đề xuất tách lớp `domain` độc lập
1. Di chuyển toàn bộ **hàm nghiệp vụ thuần** (không JSX, không React, không `localStorage`, không `window`) vào lớp `domain` (ví dụ `src/core/domain/` hoặc `packages/domain/`):
   - `types/` (`Report`, `CaseFile`, `Cluster`, `StaffAccount`, `LogItem`, `AlertItem`)
   - `permissions.ts` (`R`, `UNIT`, `permit`, `canReadReport`, `canReadCase`, `visibleLogs`, `screenAllowed`)
   - `workflow.ts` (`caseReceiptAllowsWork`, `currentAssignment`, `requestKey`, `relatedSourceCases`, `sameReportIds`, `duplicateConsentKey`, `reportSnapshotStale`)
   - `clustering.ts`, `riskScoring.ts`, `entity.ts`, `intakeModel.ts`
   - `operations.ts` (`Operation`, `applyOperation`) — chỉ import từ nội bộ `domain`.
2. Các file trong `src/modules/` giữ re-export tạm thời để không làm gãy bất kỳ đường dẫn import nào của UI và test hiện có.
3. Cả Frontend (chế độ ngoại tuyến `localStorage`) và Backend (`server/`) đều gọi **cùng một hàm `applyOperation`**, bảo đảm 100% luật nghiệp vụ giống hệt nhau, không viết lại hai lần.

---

## 3. Luồng xử lý một yêu cầu ghi (Multi-machine)

```
Client (React) ──POST /api/operations──▶ Fastify (Auth + Zod)
                                              │
                                    BEGIN IMMEDIATE TX (SQLite)
                                              │
                              Đọc state + kiểm tra version (khóa lạc quan)
                                              │
                              Chạy applyOperation(state, actorId, op, serverNow)
                                              │
                              Ghi DB (reports/cases/clusters/accounts/logs) + tăng version
                                              │
                              COMMIT ──▶ Trả { stateDelta / entity, log, serverTime }
```

- **Đồng bộ giữa nhiều máy:** Thay vì `window storage` event (chỉ chạy trong 1 trình duyệt), client dùng **polling nhẹ** (ví dụ mỗi 10–15 giây hoặc khi focus tab, kèm `ETag`/timestamp `updated_at`) hoặc **SSE (`GET /api/events`)** thông báo có thay đổi để các máy khác tự làm mới dữ liệu.
