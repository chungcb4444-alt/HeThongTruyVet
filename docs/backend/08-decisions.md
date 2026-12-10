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

---

## 6. Bổ sung quyết định triển khai Giai đoạn 1b
- **Tìm kiếm STK/SĐT & làm sạch log:** Tách endpoint `POST /api/v1/reports/search` nhận `account`/`phone` trong JSON body (khớp chính xác sau `normalizeEntity`) để tránh lộ STK/SĐT lên URL; đồng thời cấu hình serializer log của Fastify loại bỏ query string và các trường nhạy cảm (không ghi STK, SĐT, tên người gửi, mật khẩu vào log).
- **Đăng nhập, rate-limit & phiên:**
  - Sai tên đăng nhập hoặc sai mật khẩu đều trả cùng thông báo chung (`401`); chỉ báo tài khoản bị khóa (`403`) sau khi mật khẩu khớp. Rate-limit riêng cho `/api/v1/auth/login` (10 req/phút/IP).
  - ID phiên sinh từ `crypto.randomBytes(32)`, bảng `sessions` chỉ lưu hash SHA-256; mỗi lần đăng nhập cấp phiên mới, tự dọn phiên hết hạn; cờ cookie `Secure` điều khiển qua `COOKIE_SECURE` trong `.env`.
  - Băm mật khẩu bằng `crypto.scrypt` bất đồng bộ kèm salt 16 byte, lưu tham số `N`, `r`, `p`, `maxmem` cùng chuỗi hash.
- **Seed an toàn:** Mật khẩu mẫu lấy từ `DEMO_DEFAULT_PASSWORD` (chỉ dùng dữ liệu giả); từ chối chạy seed khi `NODE_ENV=production`.
- **Header an toàn & lỗi:** Tự gắn `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store` (cho `/api/*`); error handler không trả `stack` hay chi tiết SQL.
- **Lưu trữ `data_json` + chỉ mục:** Bảng `reports`, `cases`, `clusters`, `accounts`, `logs` lưu đối tượng domain trong `data_json` kèm các cột chỉ mục (`unit_id`, `cluster_id`, `account_norm`, `phone_norm`, `website_norm`, `assigned_to`, `version`...).
- **Danh sách trường được che (khớp `SensitiveValue` ở client):** `senderContact`, `people.email`, `socialAccount`, `people.subjectSocial`, `phone`, `account` (và che nếu xuất hiện trong `content`/`people.followUp`). Mọi phản hồi đọc kèm `version`; `GET /api/v1/reports` có `limit` mặc định `50` (tối đa `200`).
- **Nhật ký đăng nhập/đăng xuất:** Ghi vào bảng `logs` theo đúng cấu trúc `LogItem` (`category: "Quản trị"`, `action: "Đăng nhập"` / `"Đăng xuất"` / `"Đăng nhập thất bại"`, không ghi mật khẩu hay thông tin nhạy cảm).
- **Chạy server dev:** Dùng `node --watch src/index.ts` trực tiếp trên Node `>=24.15.0` (không cài `tsx`).
