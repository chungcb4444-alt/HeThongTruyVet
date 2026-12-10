# 10. Tổng kết Backend Giai đoạn 1–2 & Việc cho giai đoạn nối Frontend

## 1. Những gì đã hoàn thành (Giai đoạn 1a, 1b, 2)
- **Gói nghiệp vụ dùng chung (`packages/domain/`):** Độc lập hoàn toàn với DOM/React/`localStorage`, mọi hàm nhận `now`/`time` tường minh và có `assertValidDate`.
- **Máy chủ Fastify (`server/`):**
  - SQLite (`node:sqlite` qua lớp bọc `server/src/db/connection.ts`, `busy_timeout = 5000`, `WAL`, 8 bảng không có `attachments`).
  - Xác thực cookie `HttpOnly; SameSite=Lax`, lưu SHA-256 của session ID, mật khẩu giả `scrypt` bất đồng bộ, phòng chống CSRF (`Origin`/`Referer` + `Content-Type: application/json` + `X-CSRF-Token`), rate-limit riêng cho `/auth/login` và `/reveal`.
  - Endpoint đọc (`/health`, `/bootstrap`, `/reports`, `POST /reports/search`, `/reports/:id`, `/cases`, `/cases/:id`, `/clusters`, `/alerts`, `/logs`, `/events/sync`) lọc theo `permit`/`canReadReport`/`canReadCase`/`visibleLogs` và che toàn bộ trường `SensitiveValue`.
  - Cổng ghi (`/operations` cho đủ 25 thao tác `applyOperation`, `POST /reports`, `POST /reports/:id/reveal`, `POST /admin/reset`) chạy trong giao dịch `BEGIN IMMEDIATE` với khóa lạc quan `version` (cả đơn bản ghi và đa bản ghi, lệch trả `409 Conflict`).

---

## 2. Rủi ro còn lại cần lưu ý
1. **Chưa có đồng bộ tức thì (WebSocket/SSE):** Hiện dùng `GET /api/v1/events/sync` cho polling; giữa hai lần poll (ví dụ 10–15 giây), hai máy có thể sửa cùng bản ghi và nhận `409 Conflict` khi lưu.
2. **Đính kèm & OCR vẫn là mô phỏng:** Chưa có bảng `attachments` hay upload tệp thật; không gửi tài liệu thật lên server.
3. **Chưa có reverse proxy / HTTPS trong cấu hình dev:** Khi nối frontend ở cổng `8443` với backend ở cổng `3001`, cần bật proxy `/api` trong `vite.config.ts` để cookie `SameSite=Lax` chạy cùng nguồn.
4. **SQLite cần ổ đĩa bền:** Không triển khai được lên Vercel Serverless; chỉ chạy trên máy local, VPS hoặc container có volume bền vững.

---

## 3. Danh sách việc cho giai đoạn nối Frontend (chưa bắt đầu)
1. Cấu hình `server.proxy["/api"]` trong `vite.config.ts` trỏ về `http://127.0.0.1:3001`.
2. Tạo `ScamGraphRepository` (`LocalStorageAdapter` + `HttpApiAdapter`) trong `src/storage/`.
3. Cập nhật màn hình `Login` gọi `POST /api/v1/auth/login` (giữ tài khoản mẫu, ẩn hoặc chuyển đổi luồng `Tài khoản thử nghiệm` trên `topbar` theo quyết định của bạn).
4. Cập nhật `App.tsx` đọc `/bootstrap`, gửi `POST /api/v1/operations` kèm `expectedVersions`, xử lý thông báo `409 Conflict` khi có xung đột từ máy khác, và thêm polling `/api/v1/events/sync`.
5. Cập nhật `SensitiveValue` gọi `POST /api/v1/reports/:id/reveal` khi bấm `Xem`.
