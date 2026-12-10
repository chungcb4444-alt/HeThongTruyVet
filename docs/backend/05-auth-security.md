# 05. Xác thực & Bảo mật cho bản demo nhiều máy

## 1. Xác thực & Quản lý phiên
- **Cơ chế đề xuất:** Cookie `HttpOnly; SameSite=Lax; Path=/` chứa session token ngẫu nhiên (hoặc JWT ký HMAC-SHA256 bằng `SESSION_SECRET` trong `.env`), lưu danh sách phiên hoạt động (hoặc `session_version`) ở server để có thể thu hồi ngay khi đăng xuất hoặc khóa tài khoản.
- **Thời hạn phiên:**
  - Mặc định 8 giờ làm việc (demo nhiều máy), tự làm mới trượt (sliding) hoặc yêu cầu đăng nhập lại khi hết hạn.
  - Khi `accounts.active === false` (do Quản trị khóa qua `account-update`), mọi request dùng token của tài khoản đó lập tức bị từ chối với `401/403`.
- **Đăng nhập bản demo:**
  - Giữ trải nghiệm chọn vai trò/tài khoản thử nghiệm nhưng bắt buộc gửi `POST /api/v1/auth/login` kèm mã xác nhận demo cấu hình qua biến môi trường (`DEMO_PASSCODE` hoặc bảng `password_hash`), **không** cho phép đổi tài khoản chỉ bằng cách sửa `localStorage` ở trình duyệt.

---

## 2. Phân quyền phía server (`permit`, `canReadReport`, `canReadCase`, `visibleLogs`)
- Server luôn nạp `actor` từ phiên đã xác thực, **tuyệt đối không nhận `actorId` từ body/header**.
- Tái sử dụng 100% logic trong `src/modules/authentication/permissions.ts`:
  - **Đọc danh sách/chi tiết:** Lọc `reports` qua `canReadReport(actor, r, cases)`, lọc `cases` qua `canReadCase(actor, c)`, lọc `logs` qua `visibleLogs(actor, logs)`.
  - **Cổng ghi `/api/v1/operations`:** Chạy `applyOperation` — tự động gọi `requirePermission(...)` tương ứng cho cả 25 loại thao tác (kể cả ràng buộc `unitId`, `assignedTo`, `caseReceiptAllowsWork`, `reportSnapshotStale`, `duplicateConsent`).
  - **Nhật ký từ chối:** Khi `permit` trả `false` hoặc thao tác ném lỗi, server ghi `LogItem` với `result: "Bị từ chối"` vào bảng `logs`.

---

## 3. Che dữ liệu nhạy cảm & Nhật ký `"Xem thông tin đã che"`
- **Hiện trạng ở client:** `SensitiveValue.tsx` chỉ che trên giao diện; dữ liệu gốc vẫn nằm sẵn trong `localStorage` và bộ nhớ JS.
- **Thiết kế ở server:**
  - Khi trả `Report` từ `GET /api/v1/bootstrap`, `/reports`, `/reports/:id`, các trường nhạy cảm (`senderName`, `senderContact`, `people.email`, `people.residence`, `people.birthYear`, `people.subjectName`...) được **che trên server** trước khi gửi về (ví dụ trả cờ `maskedFields` hoặc chuỗi `"•••• ••••"`).
  - Khi người dùng bấm nút **Xem** trên `SensitiveValue`, client gọi `POST /api/v1/reports/:id/reveal` với `{ field, label }`:
    1. Server kiểm tra `permit(actor, "sensitive.read", report, cases)` (tức `canReadReport`).
    2. Server **tự ghi log** `"Xem thông tin đã che"` (kèm `user`, `role`, `target: report.id`, `detail: label`, `time: serverNow`).
    3. Trả giá trị gốc của đúng trường đó về để hiển thị tạm trên state React (không lưu ngược lại `localStorage`).

---

## 4. CORS, Rate Limit & Quản lý bí mật
- **CORS:** Chỉ cho phép origin frontend cấu hình trong `ALLOWED_ORIGINS` (ví dụ `http://localhost:5173,http://192.168.x.x:5173` khi demo LAN), bật `credentials: true` để gửi cookie `HttpOnly`. Không dùng `*` khi `credentials: true`.
- **Giới hạn tần suất (Rate Limiting):** Dùng `@fastify/rate-limit`:
  - Chung: ~120 request/phút/IP.
  - Endpoint nhạy cảm (`/auth/login`, `/reports/:id/reveal`, `/admin/reset`): siết chặt hơn (ví dụ 20 request/phút/IP) để chống spam log hoặc dò mã demo.
- **Quản lý bí mật (`.env`):**
  - Lưu `SESSION_SECRET`, `DEMO_PASSCODE`, `DATABASE_PATH`, `ALLOWED_ORIGINS`, `PORT` trong `server/.env` (đưa vào `.gitignore`, chỉ commit `server/.env.example` với giá trị giả).

---

## 5. Giới hạn của bản demo (cần nêu rõ với người dùng)
1. **Dữ liệu hoàn toàn giả lập:** Không kết nối ngân hàng, nhà mạng, VNeID hay OCR thật; không đưa dữ liệu công dân thật vào bản demo.
2. **Triển khai LAN / HTTPS:** Nếu chạy demo nhiều máy qua HTTP thuần trong mạng nội bộ, trình duyệt có thể hạn chế cookie `Secure`; chỉ bật `Secure` khi chạy sau HTTPS/reverse proxy.
3. **Không thay thế xác thực doanh nghiệp (SSO/LDAP):** Cơ chế đăng nhập bằng tài khoản mẫu + passcode chỉ phục vụ trình diễn phân quyền, chưa đủ chuẩn bảo mật vận hành chính thức.
