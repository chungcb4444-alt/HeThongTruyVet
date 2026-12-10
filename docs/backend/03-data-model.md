# 03. Mô hình dữ liệu (SQLite / PostgreSQL)

> **Nguyên tắc:** Phản ánh trung thực toàn bộ cấu trúc của `src/types/*` (`Report`, `CaseFile`, `Cluster`, `StaffAccount`, `LogItem`) mà không thay đổi ý nghĩa nghiệp vụ. Bổ sung `version` cho khóa lạc quan và chỉ mục cho tra cứu thực thể.

---

## 1. Lược đồ các bảng chính

### 1.1. `accounts` (Tài khoản nội bộ & người dân mẫu)
| Cột | Kiểu | Ràng buộc / Ghi chú |
| :--- | :--- | :--- |
| `id` | `TEXT` | **PK** (ví dụ `phan.tich.demo`) |
| `name` | `TEXT NOT NULL` | Họ tên hiển thị |
| `role` | `TEXT NOT NULL` | Giá trị `RoleName` hoặc rỗng |
| `unit_id` | `TEXT NOT NULL` | Đơn vị nghiệp vụ (`Đơn vị nghiệp vụ A`) |
| `kind` | `TEXT NOT NULL` | `'citizen'` \| `'staff'` |
| `active` | `INTEGER NOT NULL` | `1` hoặc `0` |
| `password_hash` | `TEXT` | Mật khẩu demo băm (chỉ dùng cho bản demo đăng nhập) |
| `version` | `INTEGER NOT NULL DEFAULT 1` | Khóa lạc quan |
| `updated_at` | `TEXT NOT NULL` | ISO-8601 |

### 1.2. `clusters` (Cụm liên kết)
| Cột | Kiểu | Ràng buộc / Ghi chú |
| :--- | :--- | :--- |
| `id` | `TEXT` | **PK** (`CUM-001`, ...) |
| `name` | `TEXT NOT NULL` | Tên cụm |
| `risk` | `TEXT NOT NULL` | `'Cao'` \| `'Trung bình'` \| `'Thấp'` |
| `score` | `INTEGER NOT NULL` | Điểm rủi ro 0–100 |
| `version` | `INTEGER NOT NULL DEFAULT 1` | Khóa lạc quan |
| `updated_at` | `TEXT NOT NULL` | ISO-8601 |

### 1.3. `reports` (Phản ánh)
| Cột | Kiểu | Ràng buộc / Ghi chú |
| :--- | :--- | :--- |
| `id` | `TEXT` | **PK** (`PA-001`, ...) |
| `unit_id` | `TEXT NOT NULL` | Đơn vị tiếp nhận |
| `submitted_by` | `TEXT` | **FK** → `accounts(id)` (nullable cho dữ liệu cũ) |
| `title` | `TEXT NOT NULL` | Tiêu đề |
| `source` | `TEXT NOT NULL` | Nguồn tiếp nhận |
| `area` | `TEXT NOT NULL` | Địa bàn |
| `behavior` | `TEXT NOT NULL` | Nhóm hành vi |
| `content` | `TEXT NOT NULL` | Nội dung phản ánh gốc (bất biến sau tiếp nhận) |
| `amount` | `REAL NOT NULL` | Số tiền (triệu đồng) |
| `status` | `TEXT NOT NULL` | Trạng thái tổng |
| `intake_status` | `TEXT` | `IntakeStatus` |
| `analysis_status` | `TEXT` | `AnalysisStatus` |
| `analysis_assignee` | `TEXT` | **FK** → `accounts(id)` |
| `cluster_id` | `TEXT` | **FK** → `clusters(id)` (`ON DELETE SET NULL`) |
| `account_no` | `TEXT` | Thực thể số tài khoản (raw) |
| `account_norm` | `TEXT` | Thực thể số tài khoản đã chuẩn hóa (`normalizeEntity`) |
| `bank` | `TEXT` | Ngân hàng |
| `phone` | `TEXT` | Thực thể SĐT (raw) |
| `phone_norm` | `TEXT` | Thực thể SĐT đã chuẩn hóa |
| `website` | `TEXT` | Thực thể website (raw) |
| `website_norm` | `TEXT` | Thực thể website đã chuẩn hóa |
| `extracted` | `INTEGER NOT NULL DEFAULT 0` | `0`/`1` |
| `reviewed` | `INTEGER NOT NULL DEFAULT 0` | `0`/`1` |
| `received_at` | `TEXT` | ISO-8601 do server cấp |
| `occurred_at` | `TEXT` | Thời điểm xảy ra |
| `updated_at` | `TEXT` | ISO-8601 |
| `meta_json` | `TEXT NOT NULL` | JSON cho các trường phụ (`senderName`, `senderContact`, `people`, `intakeReceipt`, `intakeNote`, `supplementRequest`, `supplements`, `rejectedClusters`, `analysisNote`, `receiptWorkflow`...) |
| `version` | `INTEGER NOT NULL DEFAULT 1` | Khóa lạc quan |

### 1.4. `cases` (Hồ sơ vụ việc)
| Cột | Kiểu | Ràng buộc / Ghi chú |
| :--- | :--- | :--- |
| `id` | `TEXT` | **PK** (`HS-001`, ...) |
| `unit_id` | `TEXT NOT NULL` | Đơn vị nghiệp vụ |
| `name` | `TEXT NOT NULL` | Tên hồ sơ |
| `priority` | `TEXT NOT NULL` | `RiskLevel` |
| `assigned_to` | `TEXT` | **FK** → `accounts(id)` |
| `officer` | `TEXT NOT NULL` | Tên cán bộ phụ trách hiển thị |
| `status` | `TEXT NOT NULL` | `CaseStatus` |
| `cluster_id` | `TEXT` | **FK** → `clusters(id)` |
| `note` | `TEXT NOT NULL DEFAULT ''` | Nhận định hiện tại |
| `meta_json` | `TEXT NOT NULL` | JSON cho `receiptWorkflow`, `assignments`, `messages`, `directives`, `workItems`, `history` |
| `version` | `INTEGER NOT NULL DEFAULT 1` | Khóa lạc quan |
| `updated_at` | `TEXT NOT NULL` | ISO-8601 |

### 1.5. `case_reports` (Bảng nối N-N `cases` ↔ `reports`)
| Cột | Kiểu | Ràng buộc / Ghi chú |
| :--- | :--- | :--- |
| `case_id` | `TEXT NOT NULL` | **PK(1), FK** → `cases(id)` (`ON DELETE CASCADE`) |
| `report_id` | `TEXT NOT NULL` | **PK(2), FK** → `reports(id)` (`ON DELETE RESTRICT`) |

### 1.6. `versions` (Phiên bản báo cáo `ReportVersion`)
| Cột | Kiểu | Ràng buộc / Ghi chú |
| :--- | :--- | :--- |
| `id` | `TEXT` | **PK** (ví dụ `HS-001-v1`) |
| `case_id` | `TEXT NOT NULL` | **FK** → `cases(id)` (`ON DELETE CASCADE`) |
| `version_no` | `INTEGER NOT NULL` | Số thứ tự phiên bản (`1, 2, ...`) |
| `state` | `TEXT NOT NULL` | `'Bản nháp'` \| `'Chờ xem xét'` \| `'Yêu cầu chỉnh sửa'` \| `'Đã phê duyệt'` |
| `author` | `TEXT NOT NULL` | Người lập |
| `content` | `TEXT NOT NULL` | Nội dung báo cáo |
| `snapshot_json` | `TEXT NOT NULL` | Ảnh chụp bất biến (`ReportVersion.snapshot`) |
| `previous_submissions_json` | `TEXT` | Lịch sử các lần trình trước đó |
| `submitted_at` | `TEXT` | ISO-8601 |
| `reviewed_at` | `TEXT` | ISO-8601 |
| `reviewer` | `TEXT` | Lãnh đạo xem xét |
| `review_note` | `TEXT` | Ý kiến xem xét |
| `updated_at` | `TEXT NOT NULL` | ISO-8601 |

### 1.7. `attachments` (Metadata tệp đính kèm mô phỏng / tương lai)
| Cột | Kiểu | Ràng buộc / Ghi chú |
| :--- | :--- | :--- |
| `id` | `TEXT` | **PK** |
| `target_type` | `TEXT NOT NULL` | `'report'` \| `'supplement'` \| `'work_item'` |
| `target_id` | `TEXT NOT NULL` | Mã `PA-xxx` hoặc `HS-xxx` |
| `filename` | `TEXT NOT NULL` | Tên tệp hiển thị |
| `is_simulated` | `INTEGER NOT NULL DEFAULT 1` | Đánh dấu tài liệu mô phỏng (`1`) |
| `created_by` | `TEXT` | **FK** → `accounts(id)` |
| `created_at` | `TEXT NOT NULL` | ISO-8601 |

### 1.8. `logs` (Nhật ký kiểm toán — chỉ chèn `INSERT ONLY`)
| Cột | Kiểu | Ràng buộc / Ghi chú |
| :--- | :--- | :--- |
| `seq` | `INTEGER` | **PK AUTOINCREMENT** (giữ đúng thứ tự chèn) |
| `unit_id` | `TEXT` | Đơn vị |
| `category` | `TEXT NOT NULL` | `'Nghiệp vụ'` \| `'Quản trị'` |
| `time` | `TEXT NOT NULL` | ISO-8601 do server cấp |
| `user_id` | `TEXT NOT NULL` | ID tài khoản thao tác |
| `role` | `TEXT NOT NULL` | Vai trò tại thời điểm thao tác (lịch sử bất biến) |
| `action` | `TEXT NOT NULL` | Tên thao tác |
| `target` | `TEXT NOT NULL` | Mã đối tượng |
| `result` | `TEXT NOT NULL` | `'Thành công'` \| `'Bị từ chối'` |
| `detail` | `TEXT` | Chi tiết thay đổi |

---

## 2. Chỉ mục (Indexes)

- Tra cứu thực thể trên `reports`:
  - `idx_reports_account_norm ON reports(account_norm)`
  - `idx_reports_phone_norm ON reports(phone_norm)`
  - `idx_reports_website_norm ON reports(website_norm)`
  - `idx_reports_cluster_id ON reports(cluster_id)`
  - `idx_reports_unit_received ON reports(unit_id, received_at DESC)`
- Tra cứu hồ sơ & nhật ký:
  - `idx_cases_unit_assigned ON cases(unit_id, assigned_to)`
  - `idx_versions_case_ver ON versions(case_id, version_no)`
  - `idx_logs_unit_seq ON logs(unit_id, seq DESC)`

---

## 3. Chuyển đổi từ cấu trúc hiện tại (`localStorage` → DB)

1. Các hàm `migrateReport`, `migrateCase`, `renameStaffAccount` chạy một lần khi import dữ liệu từ `makeSampleData()` hoặc file JSON xuất từ `localStorage`.
2. Khi lưu `reports`, server tính sẵn `account_norm`, `phone_norm`, `website_norm` bằng `normalizeEntity` để truy vấn/index nhanh nhưng vẫn giữ nguyên chuỗi hiển thị gốc ở `account_no`, `phone`, `website`.
3. `case.reportIds` chuyển thành các dòng trong `case_reports`; `case.reportVersions` chuyển thành các dòng trong `versions` để giữ snapshot bất biến tách khỏi bản ghi `cases`.
4. Dữ liệu `meta_json` giữ nguyên cấu trúc lồng nhau (`people`, `supplements`, `assignments`, `messages`, `workItems`, `directives`) giúp tái sử dụng trực tiếp hàm `applyOperation` ở giai đoạn đầu mà không phải viết lại toàn bộ logic phân rã bảng con ngay lập tức.
