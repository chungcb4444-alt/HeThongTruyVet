# 08. Các quyết định đã chốt & Chỗ lệch so với thiết kế ban đầu

Tài liệu này ghi nhận các quyết định kỹ thuật đã chốt để thống nhất giữa `docs/backend/01..07` và thực tế triển khai.

---

## 1. Workspace & Trình quản lý gói
- **Quyết định:** Giữ `pnpm` (`"packageManager": "pnpm@11.25.0"` trong `package.json` gốc); tạo `pnpm-workspace.yaml` khai báo `packages/*` và `server`; **không** thêm trường `"workspaces"` vào `package.json` gốc.
- **Cảnh báo phiên bản Node:** `package.json` gốc ghi `"engines": { "node": "24.x" }`, trong khi máy phát triển hiện tại chạy `Node v26.14.0`. Giữ nguyên `engines` trong `package.json` (khuyến nghị đồng bộ lên `>=24` khi lên CI/máy khác).

---

## 2. Cơ sở dữ liệu SQLite (`node:sqlite`) & Khóa lạc quan
- **Quyết định:** Dùng `node:sqlite` (`DatabaseSync` tích hợp sẵn trong Node 24/26) thay cho `better-sqlite3` để tránh lỗi biên dịch native C++ trên Windows và không thêm dependency ngoài.
- **Hạn chế & biện pháp giảm rủi ro:**
  - `node:sqlite` đang ở mức *release candidate*, nên mọi truy cập DB phải bọc sau lớp `server/src/db/connection.ts` gọn nhẹ để có thể đổi sang `better-sqlite3` hoặc PostgreSQL driver sau này mà không sửa logic route/service.
  - Bắt buộc đặt `PRAGMA busy_timeout = 5000;` (mặc định của SQLite là `0`, dễ gây lỗi `SQLITE_BUSY` khi nhiều request ghi nối tiếp).
  - Mọi số JavaScript (kể cả `amount`, `score`, `version`, `seq`) lưu thành `REAL` hoặc `INTEGER` nhất quán và có test kiểm tra so sánh cột `version` (khóa lạc quan) cùng các cột số.
  - **Hạn chế triển khai:** SQLite yêu cầu ổ đĩa bền (*persistent disk*), nên **không chạy được trên Vercel Serverless**. Khi triển khai thật cần VPS/Docker/VM hoặc chuyển sang PostgreSQL.
- **Bỏ bảng `attachments`:** Bỏ bảng `attachments` khỏi schema hiện tại (tài liệu đính kèm, OCR vẫn là phần để sau).

---

## 3. Xác thực, Phiên, Mật khẩu & Phòng chống CSRF
- **Quyết định:**
  - Chỉ dùng phiên bằng cookie `HttpOnly; SameSite=Lax`, lưu bảng `sessions` ở DB để kiểm soát hết hạn và thu hồi ngay khi đăng xuất hoặc khóa tài khoản. **Không dùng JWT.**
  - Nếu frontend (Vite) và backend (Fastify) chạy khác cổng trong môi trường dev, cấu hình **Vite dev proxy cùng nguồn** (`/api` → Fastify) để cookie `SameSite=Lax` hoạt động ổn định.
  - **Phòng chống CSRF:** Kiểm tra `Origin` (hoặc `Referer`) khớp `ALLOWED_ORIGINS` + bắt buộc `Content-Type: application/json` cho mọi request ghi là chính, kết hợp CSRF token bổ sung trong header/cookie.
  - **Mật khẩu tài khoản demo:** Dùng mật khẩu giả băm bằng `node:crypto` (`scrypt`) với salt ngẫu nhiên 16 byte, lưu kèm tham số cost (`N`, `r`, `p`) cùng chuỗi hash, và so sánh bằng `crypto.timingSafeEqual`. Hộp thoại VNeID vẫn là mô phỏng.

---

## 4. Tính tất định thời gian, Chấm điểm & Cảnh báo
- **Quyết định:**
  - **Không dùng `new Date()` ngầm định** trong `packages/domain` (`scoreClusterRisk`, `buildDynamicAlerts`, `deriveClusters`, `applyOperation`, `makeSampleData`, `getAlerts`). Mọi hàm nghiệp vụ phải nhận `now` / `time` tường minh từ caller (UI hoặc server).
  - Bổ sung kiểm tra khi `time` truyền vào `applyOperation` hoặc `now` truyền vào `scoreClusterRisk` không phải ngày hợp lệ (`!Number.isFinite(date.getTime())`) để tránh `Invalid Date` làm điểm rủi ro thành `NaN`.
  - **Phạm vi tính điểm rủi ro & cảnh báo ở backend:** Server tính cụm và cảnh báo trên **toàn bộ phản ánh cùng đơn vị**, sau đó mới lọc danh sách cảnh báo theo quyền xem của từng tài khoản (thay vì tính điểm lại theo phạm vi hẹp của từng người xem).
  - Dữ liệu mẫu và bộ test dùng thời điểm cố định truyền vào.

---

## 5. Bảo vệ dữ liệu nhạy cảm, Tìm kiếm & Giao dịch ghi
- **Danh sách & tìm kiếm:** Luôn trả giá trị đã che (`senderName`, `senderContact`, `people` nhạy cảm). Tìm theo số tài khoản hoặc số điện thoại **chỉ khớp chính xác sau khi chuẩn hóa** (`normalizeEntity`).
- **Mở khóa dữ liệu (`reveal`):** Chỉ endpoint `POST /api/v1/reports/:id/reveal` trả giá trị thật sau khi kiểm tra quyền `sensitive.read` và **server tự ghi nhật ký** `"Xem thông tin đã che"`.
- **Giao dịch & khóa lạc quan đa bản ghi:** Mỗi lệnh ghi chạy trong một giao dịch SQLite tuần tự hóa (`BEGIN IMMEDIATE`). Các lệnh chạm nhiều bản ghi (như `cluster-merge`, `cluster-split`) phải kiểm tra `version` của **tất cả** bản ghi liên quan trong cùng giao dịch; nếu lệch trả `409 Conflict`.
