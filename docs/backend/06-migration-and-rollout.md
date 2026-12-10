# 06. Kế hoạch chuyển đổi Frontend & Kiểm thử từng bước

## 1. Tách lớp `Repository` cho Frontend (không phá vỡ UI hiện tại)

Hiện tại `src/App.tsx` đọc/ghi trực tiếp qua `useStoredState` và `commitStoredEntries` (`src/storage/useStoredState.ts`). Để chuyển sang backend mà vẫn giữ được chế độ ngoại tuyến (`localStorage`), đề xuất tạo giao diện `ScamGraphRepository`:

```
App.tsx ──▶ ScamGraphRepository (interface)
               ├── LocalStorageAdapter  (giữ nguyên logic hiện có, chạy offline / fallback)
               └── HttpApiAdapter       (gọi Fastify REST API /api/v1/*)
```

### Các phương thức tối thiểu của `ScamGraphRepository`
- `login(accountId, passcode)` / `logout()` / `getSession()`
- `loadBootstrap()` → `{ actor, reports, cases, clusters, accounts, logs }`
- `runOperation(op, expectedVersions)` → gọi `POST /api/v1/operations` (HttpAdapter) hoặc `applyOperation` + `commitStoredEntries` (LocalStorageAdapter)
- `createReport(payload)` → gọi `POST /api/v1/reports` (HttpAdapter) hoặc `buildSubmittedReport` (LocalStorageAdapter)
- `revealSensitive(reportId, field, label)` → gọi `POST /api/v1/reports/:id/reveal`
- `resetDemoData()` → gọi `POST /api/v1/admin/reset`
- `pollSync(since)` → kiểm tra cập nhật từ máy khác (chỉ bật ở `HttpApiAdapter`)

### Dữ liệu vẫn giữ ở `localStorage` (thuần UI cá nhân)
- Trạng thái giao diện Sáng/Tối (`AppearanceToggle`).
- Bố cục tọa độ đồ thị cá nhân (`scamgraph-graph-layout:<clusterId>`).
- Bản nháp biểu mẫu tiếp nhận chưa gửi (`scamgraph-intake:<accountId>:*`).

---

## 2. Quy trình chuyển đổi & Nhập dữ liệu mẫu (5 bước)

1. **Bước 1 — Tách `domain` thuần (chưa bật backend):**
   - Di chuyển `operations.ts`, `permissions.ts`, `clustering.ts`, `riskScoring.ts`, `receiptWorkflow.ts`, `caseSources.ts`, `reportSnapshot.ts` sang lớp `domain` dùng chung; giữ re-export ở vị trí cũ.
   - *Kiểm tra:* `npx tsc --noEmit`, `npm run build` và toàn bộ 5 bộ test `.mjs` phải **PASS 100%**.
2. **Bước 2 — Dựng `server/` + SQLite + Seed:**
   - Tạo schema từ `03-data-model.md`, script seed từ `makeSampleData()` + `accountSeeds` + `clusterSeeds`.
   - Viết integration test phía server kiểm tra đủ 25 thao tác `applyOperation`, kiểm tra quyền `403`, xung đột `409`, cấp mã `PA-`/`HS-`/`CUM-`.
3. **Bước 3 — Bọc `LocalStorageAdapter` vào `App.tsx`:**
   - Thay `commit` / `run` trong `App.tsx` gọi qua `ScamGraphRepository`, mặc định vẫn dùng `LocalStorageAdapter`.
   - *Kiểm tra:* Mọi luồng UI và test cũ hoạt động y hệt trước khi bật HTTP.
4. **Bước 4 — Bật `HttpApiAdapter` qua cờ môi trường (`VITE_DATA_MODE=api`):**
   - Kết nối `App.tsx` với API thật, cập nhật `SensitiveValue` gọi `revealSensitive` khi bấm "Xem", bật polling đồng bộ nhẹ giữa các máy.
   - *Kiểm tra:* Mở 2 trình duyệt trên 2 máy (ví dụ Tiếp nhận và Phân tích), xác nhận tạo `PA-013` ở máy 1 thì máy 2 thấy và xử lý được, không trùng mã, log ghi đúng tài khoản.
5. **Bước 5 — Kiểm thử hồi quy 5 tính năng mới & phân quyền:**
   - Filter Chips, Global Search (đúng phạm vi quyền), Graph to Case (chỉ kế thừa phản ánh đã xác nhận), Save Graph Layout, Case Timeline.
   - Kiểm tra lỗi mạng (mất kết nối server phải báo lỗi rõ ràng bằng tiếng Việt, không ghi đè mất dữ liệu).
