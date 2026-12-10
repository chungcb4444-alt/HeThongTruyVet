# 01. Hiện trạng lưu trữ & logic nghiệp vụ phía client

## 1. Dữ liệu đang lưu trong `localStorage`

### 1.1. Các khóa chính trong `STORAGE_KEYS` (`src/storage/useStoredState.ts`)
| Khóa `localStorage` | Kiểu dữ liệu | Nguồn gốc / Phạm vi | Kích thước ước tính (dữ liệu mẫu) |
| :--- | :--- | :--- | :--- |
| `scamgraph-demo-session` | `boolean` | Trạng thái đã đăng nhập | ~5 B |
| `scamgraph-demo-account` | `string` | ID tài khoản đang chọn | ~20 B |
| `scamgraph-demo-screen` | `Screen` | Màn hình hiện tại | ~20 B |
| `scamgraph-demo-selected-report` | `string` | Mã `PA-xxx` đang mở | ~10 B |
| `scamgraph-demo-selected-case` | `string` | Mã `HS-xxx` đang mở | ~10 B |
| `scamgraph-demo-selected-cluster` | `string` | Mã `CUM-xxx` đang mở | ~10 B |
| `scamgraph-demo-accounts` | `StaffAccount[]` | 8 tài khoản mẫu (`accountSeeds`) | ~1.2 KB |
| `scamgraph-demo-reports` | `Report[]` | 12+ phản ánh (`reportTemplates`, gồm `people`, `supplements`) | ~12–25 KB |
| `scamgraph-demo-cases` | `CaseFile[]` | 2+ hồ sơ (`caseTemplates`, `assignments`, `messages`, `workItems`, `reportVersions` kèm snapshot) | ~10–60 KB |
| `scamgraph-demo-clusters` | `Cluster[]` | 2+ cụm (`CUM-001`, `CUM-002`...) | ~0.5 KB |
| `scamgraph-demo-logs` | `LogItem[]` | Tối đa `MAX_LOG_ENTRIES = 300` bản ghi | ~5–45 KB |

### 1.2. Các khóa phụ / động
- `scamgraph-intake:<accountId>:form`, `scamgraph-intake:<accountId>:step`: Bản nháp tiếp nhận phản ánh theo từng tài khoản (~2–5 KB).
- `scamgraph-graph-layout:<clusterId>`: Tọa độ kéo thả các nút đồ thị theo cụm (~0.2–2 KB).
- `<key>:migration-backup-v1`: Bản sao lưu tự động khi `migrateStoredData` chuyển đổi dữ liệu cũ.
- Trạng thái giao diện Sáng/Tối (`AppearanceToggle`): Chỉ mang tính hiển thị cục bộ trên trình duyệt.

> **Tổng dung lượng ước tính:** ~40–150 KB cho bộ dữ liệu mẫu, dễ tăng nhanh nếu `reportVersions` lưu nhiều snapshot đầy đủ (`MAX_REPORT_VERSIONS = 10` mỗi hồ sơ, mỗi snapshot chứa mảng `Report[]`).

---

## 2. Các thao tác ghi hiện có (`src/App.tsx` & `src/core/operations.ts`)

1. **Qua `run(op)` → `applyOperation(...)` (25 loại lệnh):**
   - Tiếp nhận & phản ánh: `report-accept`, `receive` (`note` | `request` | `reject` | `transfer`), `supplement`, `extract-start`, `extract-save`.
   - Liên kết & cụm: `link`, `unlink`, `proposal`, `cluster-create`, `cluster-merge`, `cluster-split`.
   - Hồ sơ vụ việc & báo cáo: `create-case`, `assign`, `case-accept`, `work`, `source-request`, `source-receive`, `source-complete`, `message-save`, `message-submit`, `message-receive`, `message-review`, `report-draft`, `report-submit`, `report-review`.
   - Quản trị: `account-update`.
2. **Ngoài `applyOperation` trong `src/App.tsx`:**
   - `submitIntake(payload)`: Tạo phản ánh mới (`PA-xxx`), kiểm tra quyền `report.create`, chặn tạo trùng `PA-013` mẫu, ghi `reports` + `logs`.
   - `addLog(...)`: Ghi nhật ký cục bộ cho các sự kiện như `"Đăng nhập mô phỏng"`, `"Đăng xuất"`, `"Chuyển tài khoản thử nghiệm"`, `"Xem thông tin đã che"`, `"Thao tác bị từ chối"`.
   - `reset()`: Quản trị khôi phục dữ liệu mẫu từ `makeSampleData()`, giữ nguyên `accounts` và `logs` cũ, xóa bản nháp và layout đồ thị.
   - Đồng bộ nhiều tab: Lắng nghe `window.addEventListener("storage", ...)` trên cùng một trình duyệt.

---

## 3. Logic đang chạy ở client mà server BẮT BUỘC phải thực thi lại

| Nhóm logic | Hiện trạng ở client | Yêu cầu bắt buộc ở server |
| :--- | :--- | :--- |
| **Xác thực & phiên** | `loggedIn` + `accountId` lưu ở `localStorage`; chuyển tài khoản tự do qua dropdown | Xác thực phiên/token ở server; tài khoản bị khóa (`active: false`) phải bị từ chối mọi API |
| **Kiểm tra quyền (`permit`, `canReadReport`, `canReadCase`)** | Chạy trong `App.tsx` và `applyOperation` bằng JS phía trình duyệt | Server phải tự nạp `actor` từ phiên và kiểm tra lại toàn bộ điều kiện `permit` trước khi đọc/ghi |
| **Che dữ liệu nhạy cảm & nhật ký xem** | `SensitiveValue` ẩn trên DOM; `addLog("Xem thông tin đã che")` chỉ gọi khi bấm nút | API danh sách/chi tiết trả dữ liệu đã che mặc định; chỉ trả giá trị gốc qua endpoint mở khóa có kiểm tra `sensitive.read` và **server tự ghi log** |
| **Nhật ký kiểm toán (`LogItem`)** | `capLogs` giữ 300 dòng trong `localStorage`, client có thể sửa hoặc bỏ qua | Server ghi log bất biến trong cùng transaction với thao tác; không giới hạn cứng 300 dòng ở DB (phân trang khi đọc) |
| **Cấp mã định danh (`PA-xxx`, `HS-xxx`, `CUM-xxx`)** | `buildSubmittedReport`, `applyOperation`, `nextClusterId` tự tăng dựa trên mảng local | Hai máy tạo đồng thời sẽ trùng mã; server phải cấp mã nguyên tử trong transaction/sequence |
| **Thời gian (`nowISO()`)** | Lấy đồng hồ máy khách | Server cấp thời gian chuẩn UTC/ISO làm `ActionStamp.at`, `receivedAt`, `updatedAt`, `log.time` |
| **Tính điểm rủi ro & cụm (`deriveClusters`, `scoreClusterRisk`, `getAlerts`)** | Tính động trên `permittedReports` ở client | Server tính và trả về nhất quán (hoặc dùng chung module thuần không phụ thuộc `now` máy khách) |
| **Khóa lạc quan & chống trùng lặp** | `operationLocks` trong `useRef` chỉ chặn click đúp trên 1 tab | Server phải kiểm tra `version` bản ghi và ràng buộc `duplicateConsentKey` trong transaction |
