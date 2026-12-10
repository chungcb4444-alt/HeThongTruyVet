# 07. Rủi ro & Câu hỏi mở cần quyết định

## 1. Rủi ro kỹ thuật & nghiệp vụ

1. **Xung đột đồng thời khi nhiều máy thao tác trên cùng một `PA-xxx` hoặc `HS-xxx`:**
   - Hiện `App.tsx` gửi toàn bộ trạng thái local; nếu hai cán bộ cùng sửa 1 hồ sơ trên 2 máy mà không kiểm tra `version`, người sau sẽ ghi đè người trước. Khóa lạc quan (`409 Conflict`) bắt buộc người dùng tải lại bản mới nhất trước khi lưu tiếp.
2. **Phụ thuộc chéo `core/` → `modules/` làm gãy import phía server:**
   - Nếu không tách `domain` thuần trước khi dựng `server/`, Node sẽ kéo nhầm các file UI/browser từ `modules/`.
3. **Kích thước snapshot trong `reportVersions`:**
   - Mỗi `ReportVersion.snapshot` lưu nguyên mảng `Report[]` liên quan (`src/types/report.ts`). Nếu một hồ sơ có nhiều phản ánh và nhiều phiên bản (`MAX_REPORT_VERSIONS = 10`), JSON có thể phình to nhanh. Bảng `versions` tách riêng giúp tránh làm chậm `GET /cases` (danh sách chỉ lấy metadata phiên bản mới nhất, chi tiết mới tải snapshot).
4. **Lộ dữ liệu nhạy cảm nếu quên che ở `GET /bootstrap` hoặc `GlobalSearch`:**
   - Nếu API trả `Report` nguyên bản cho `GlobalSearch` rồi mới che ở UI, người dùng mở DevTools vẫn thấy toàn bộ thông tin gốc. Bắt buộc che trên server ngay từ tầng serializer.
5. **Khác biệt múi giờ giữa máy khách và server (`demoTime.ts`):**
   - `makeSampleData()` và `lastSevenDays()` tính theo múi giờ Việt Nam (`Asia/Ho_Chi_Minh`). Server phải dùng cùng chuẩn ISO/UTC và hàm `demoTime` để không lệch ngày khi đặt ở máy chủ khác múi giờ.

---

## 2. Câu hỏi mở cần bạn quyết định (tối đa 10)

1. **Cơ chế đăng nhập cho bản demo nhiều máy:** Bạn muốn giữ màn hình chọn nhanh 8 vai trò kèm 1 mã passcode chung (`DEMO_PASSCODE`), hay tách form nhập `tài khoản + mật khẩu` riêng cho từng tài khoản?
2. **Chế độ chuyển tài khoản nhanh (`Tài khoản thử nghiệm` trên `topbar`):** Khi chạy với backend nhiều máy, có giữ lại nút chuyển nhanh tài khoản thử nghiệm trên `topbar` (bằng cách gọi lại `/auth/login` ở chế độ demo) hay ẩn đi để mỗi máy đăng nhập đúng 1 vai trò?
3. **Đồng bộ dữ liệu giữa nhiều máy:** Chọn **polling mỗi 10–15 giây** (đơn giản, ít rủi ro qua proxy) hay **SSE (`EventSource`)** để cập nhật gần như tức thì?
4. **Phạm vi dữ liệu khi `Admin` bấm `Đặt lại dữ liệu thử nghiệm`:** Có giữ nguyên hành vi hiện tại (khôi phục `reports`, `cases`, `clusters` về mẫu nhưng **giữ lại** `accounts` và `logs`) hay cho phép tùy chọn xóa sạch cả `logs`?
5. **Cơ sở dữ liệu mặc định:** Bắt đầu với **SQLite** (1 file `.db`, chạy ngay không cần cài thêm dịch vụ) hay cài luôn **PostgreSQL** ngay từ đầu?
6. **Phạm vi triển khai:** Backend này chỉ chạy nội bộ LAN / 1 máy chủ demo cho nhóm (1–10 người dùng đồng thời) hay dự kiến public lên cloud (Railway/Render/VPS)?
7. **Tệp đính kèm (`attachments`):** Trong giai đoạn backend đầu tiên, vẫn giữ đính kèm là **mô phỏng metadata** như hiện nay hay cần upload ảnh thật (lưu đĩa/S3)?
8. **Giới hạn `MAX_LOG_ENTRIES = 300`:** Trên DB server, bạn muốn lưu **toàn bộ lịch sử không giới hạn** (chỉ phân trang 100–300 dòng mới nhất khi hiển thị) hay vẫn cắt ở mức 300 dòng như `localStorage`?
