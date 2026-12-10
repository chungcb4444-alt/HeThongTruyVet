# 04. Hợp đồng API (REST Contract)

> **Quy ước chung:**
> - Tiền tố: `/api/v1`
> - Định dạng: `application/json; charset=utf-8`
> - Mã lỗi chuẩn:
>   - `400 Bad Request`: Lỗi validate schema (Zod) hoặc thiếu trường bắt buộc.
>   - `401 Unauthorized`: Chưa đăng nhập hoặc phiên hết hạn.
>   - `403 Forbidden`: Tài khoản bị khóa hoặc không đủ quyền (`permit` / `canReadReport` / `canReadCase`).
>   - `404 Not Found`: Không tìm thấy đối tượng (hoặc ngoài phạm vi đơn vị/sở hữu).
>   - `409 Conflict`: Xung đột khóa lạc quan (`version` không khớp) hoặc trùng lặp (`duplicateConsent` chưa xác nhận).

---

## 1. Xác thực & Phiên

| Method & Path | Quyền | Yêu cầu (Request) | Phản hồi `200 OK` |
| :--- | :--- | :--- | :--- |
| `POST /api/v1/auth/login` | Công khai | `{ accountId, demoPasscode }` (bản demo hỗ trợ đăng nhập theo tài khoản mẫu) | `{ actor: StaffAccount, expiresAt }` + Set-Cookie `HttpOnly` |
| `POST /api/v1/auth/logout` | Đã đăng nhập | `{}` | `{ ok: true }` + xóa cookie, ghi log `"Đăng xuất"` |
| `GET /api/v1/auth/me` | Đã đăng nhập | — | `{ actor: StaffAccount }` |

---

## 2. Đọc dữ liệu theo phạm vi quyền

| Method & Path | Quyền cần có | Tham số / Query | Phản hồi `200 OK` |
| :--- | :--- | :--- | :--- |
| `GET /api/v1/bootstrap` | Đã đăng nhập | — | Trả `{ actor, reports, cases, clusters, alerts, accountsSummary, logs }` **đã lọc theo quyền** của `actor` (trường nhạy cảm đã che sẵn) |
| `GET /api/v1/reports` | `canReadReport` | `?q=&status=&clusterId=&account=&phone=` | `{ items: Report[], total }` (đã lọc quyền & che dữ liệu nhạy cảm) |
| `GET /api/v1/reports/:id` | `canReadReport` | — | `{ item: Report }` (đã che `senderContact`, `people` nhạy cảm) |
| `POST /api/v1/reports/:id/reveal` | `sensitive.read` | `{ field: string, label: string }` | `{ field, value }` — server kiểm tra `permit(actor, "sensitive.read", report, cases)` và **tự ghi log** `"Xem thông tin đã che"` |
| `GET /api/v1/cases` | `canReadCase` | `?status=&assignedTo=` | `{ items: CaseFile[] }` |
| `GET /api/v1/cases/:id` | `canReadCase` | — | `{ item: CaseFile }` |
| `GET /api/v1/logs` | `logs.read` | `?limit=100&beforeSeq=` | `{ items: LogItem[] }` (lọc qua `visibleLogs`) |
| `GET /api/v1/accounts` | `account.manage` | — | `{ items: StaffAccount[] }` |

---

## 3. Cổng thao tác ghi duy nhất (`/api/v1/operations`)

Thay vì tách 25 endpoint rời rạc dễ lệch luật nghiệp vụ, mọi thao tác nghiệp vụ hiện có trong `applyOperation` đi qua một cổng duy nhất:

- **Endpoint:** `POST /api/v1/operations`
- **Request Body:**
  ```json
  {
    "op": { "type": "link", "id": "PA-004", "clusterId": "CUM-001" },
    "expectedVersions": {
      "reportVersion": 3,
      "caseVersion": 2
    }
  }
  ```
- **Quy trình xử lý phía server (trong 1 SQLite `BEGIN IMMEDIATE` transaction):**
  1. Xác thực `actor` từ phiên (không tin `actorId` từ body) và kiểm tra `actor.active === true`.
  2. Validate `op` bằng Zod discriminated union (khớp 100% kiểu `Operation` trong `src/core/operations.ts`).
  3. Đọc các bản ghi liên quan từ DB; nếu `expectedVersions` không khớp `version` hiện tại → rollback & trả `409 Conflict`.
  4. Server cấp `serverNow = new Date().toISOString()` và chạy `applyOperation(state, actor.id, op, serverNow)`.
  5. Nếu `applyOperation` ném lỗi quyền/nghiệp vụ → ghi log `"Thao tác bị từ chối"` (ngoài transaction nghiệp vụ hoặc commit log từ chối) và trả `403` / `400` / `409`.
  6. Nếu thành công → cập nhật bảng liên quan, tăng `version = version + 1`, chèn `log` vào bảng `logs`, commit transaction.
- **Phản hồi `200 OK`:**
  ```json
  {
    "ok": true,
    "log": { "time": "...", "action": "...", "target": "...", "result": "Thành công" },
    "reports": [...],
    "cases": [...],
    "clusters": [...],
    "accounts": [...]
  }
  ```
  *(Giai đoạn tối ưu sau có thể chỉ trả phần delta các bản ghi thay đổi kèm `version` mới).*

---

## 4. Tiếp nhận phản ánh mới & Quản trị dữ liệu mẫu

| Method & Path | Quyền cần có | Yêu cầu | Phản hồi |
| :--- | :--- | :--- | :--- |
| `POST /api/v1/reports` | `report.create` | `IntakePayload` (không truyền `id` hay `receivedAt`) | `201 Created` `{ report: Report, log: LogItem }`. Server tự cấp mã `PA-xxx` nguyên tử và `receivedAt` |
| `POST /api/v1/admin/reset` | `account.manage` | `{ confirm: true }` | `200 OK` — Khôi phục dữ liệu mẫu từ `makeSampleData()`, giữ nguyên `accounts` và `logs` cũ, ghi log `"Đặt lại dữ liệu thử nghiệm"` |
| `GET /api/v1/events/sync` | Đã đăng nhập | `?since=<ISO>` | `200 OK` `{ hasChanges: boolean, latestTime: string }` (phục vụ polling nhẹ giữa nhiều máy) |
