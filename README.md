# ScamGraph — Hệ thống phân tích và truy vết

ScamGraph là bản demo nghiệp vụ tiếp nhận phản ánh về lừa đảo công nghệ cao, phân tích liên kết giữa các thực thể, xử lý hồ sơ và trình báo cáo. Dữ liệu và tài khoản đều là dữ liệu mẫu.

## Hiện trạng

| Thành phần | Vai trò trong bản hiện tại |
| --- | --- |
| Frontend — React 19, TypeScript, Vite 8 | Giao diện demo lưu phản ánh, hồ sơ, tài khoản và nhật ký trong `localStorage`. Mỗi trình duyệt và địa chỉ truy cập có kho dữ liệu riêng. |
| Backend — Fastify 5, TypeScript, SQLite | Chạy riêng. Có API xác thực phiên, đọc và ghi dữ liệu nghiệp vụ, kiểm tra quyền và theo dõi xung đột phiên bản khi cập nhật. |
| Domain — TypeScript | Chứa kiểu dữ liệu và quy tắc dùng chung cho Frontend và Backend, gồm phân quyền, xử lý thao tác, gom cụm và chấm điểm rủi ro. |

Giao diện demo vẫn dùng `localStorage`. Việc kết nối giao diện với API là giai đoạn tiếp theo. Chi tiết nằm trong [bàn giao Backend giai đoạn 1–2](docs/backend/10-stage2-handover.md). Đăng nhập trên giao diện, VNeID, tài liệu đính kèm và OCR là các luồng mô phỏng.

## Chạy trên máy cá nhân

Dùng **Node.js 24.x từ 24.15.0** và **pnpm 11.25.0**. Chạy các lệnh sau từ thư mục gốc của kho mã nguồn.

```sh
pnpm install --frozen-lockfile
```

### Frontend demo

```sh
pnpm dev --host 127.0.0.1
```

Mở địa chỉ Vite in trong terminal, mặc định là `http://127.0.0.1:8443/`. Để xem bản build tĩnh, chạy `pnpm build` rồi `pnpm preview --host 127.0.0.1 --port 8444`.

### Backend riêng

```sh
pnpm --filter @scamgraph/server dev
```

Mở `http://127.0.0.1:3001/api/v1/health` để kiểm tra máy chủ. Khi chạy ở chế độ phát triển với cơ sở dữ liệu trống, máy chủ tự tạo dữ liệu mẫu. Xem [`server/.env.example`](server/.env.example) để biết các biến cấu hình. Nếu dùng `server/.env`, tạo tệp từ mẫu, đặt giá trị cục bộ phù hợp và nạp tệp bằng Node.js như sau.

```sh
cd server
node --env-file=.env --watch src/index.ts
```

## Tài khoản và luồng trình diễn

Trên màn hình đăng nhập, chọn tài khoản mẫu trong **Tài khoản Cán bộ** hoặc chọn luồng **Người dân / Tổ chức**. Mật khẩu của tài khoản mẫu trên giao diện là `demo1234`. Sau khi đăng nhập, có thể chuyển tài khoản qua **Tài khoản thử nghiệm → Chuyển tài khoản thử nghiệm**.

| Tài khoản | Vai trò |
| --- | --- |
| `cong.dan.demo` | Người dân / Tổ chức |
| `tiep.nhan.demo` | Cán bộ tiếp nhận |
| `phan.tich.demo` | Cán bộ phân tích |
| `xu.ly.demo`, `xu.ly.huy` | Cán bộ xử lý hồ sơ |
| `lanh.dao.demo` | Lãnh đạo theo dõi |
| `giam.sat.demo` | Kiểm tra, giám sát |
| `quan.tri.demo` | Quản trị hệ thống |

1. Người dân gửi tình huống mẫu PA-013. Cán bộ tiếp nhận xác nhận, yêu cầu bổ sung nếu cần rồi chuyển cán bộ phân tích.
2. Cán bộ phân tích kiểm tra dữ liệu, đối chiếu sơ đồ liên kết và xem xét đề xuất liên kết với CUM-001. Sau khi xác nhận có thể tạo hồ sơ từ cụm.
3. Lãnh đạo phân công hồ sơ. Người được giao nhận xử lý, cập nhật tiến độ và trình báo cáo. Lãnh đạo xem xét, yêu cầu sửa hoặc phê duyệt.
4. Cán bộ giám sát tra cứu nhật ký để đối chiếu lịch sử thao tác. Quản trị viên quản lý tài khoản nội bộ, vai trò và phạm vi đơn vị.

Xem [bảng quyền theo vai trò](docs/ROLE-WORKSPACES.md) và [quy trình tiếp nhận, nhận việc và xử lý ý kiến](docs/RECEIPT-OPINION-WORKFLOW.md) để biết các trạng thái và điều kiện chuyển bước.

## Cấu trúc kho mã nguồn

| Thư mục / Tệp | Mục đích |
| --- | --- |
| [`src/`](src/) | Giao diện React. `App.tsx` điều phối phiên demo, trạng thái và màn hình. |
| [`src/modules/`](src/modules/) | Màn hình và thành phần nghiệp vụ. Tìm danh sách phản ánh trong `reports/`, hồ sơ trong `cases/` và sơ đồ trong `graph/`. |
| [`src/storage/useStoredState.ts`](src/storage/useStoredState.ts) | Đọc, ghi và nâng cấp dữ liệu demo lưu trong trình duyệt. |
| [`packages/domain/`](packages/domain/) | Logic dùng chung. `src/operations.ts` xử lý thao tác, `src/permissions.ts` kiểm tra quyền. |
| [`server/`](server/) | Fastify và SQLite. `src/routes/` khai báo API, `src/services/` xử lý truy vấn và cập nhật, `src/db/` quản lý lược đồ và dữ liệu mẫu. |
| [`server/tests/`](server/tests/) | Kiểm thử Backend, gồm xác thực phiên, quyền, API và xung đột phiên bản. |
| [`tests/`](tests/) | Kiểm thử quy trình, logic domain và giao diện. `tests/fixtures/` chứa dữ liệu đối chiếu cho kiểm thử. |
| [`docs/backend/`](docs/backend/) | Tài liệu thiết kế, hợp đồng API, quyết định kỹ thuật và bàn giao Backend. |
| [`pnpm-workspace.yaml`](pnpm-workspace.yaml), [`vercel.json`](vercel.json) | Khai báo các package trong workspace và cấu hình build Frontend trên Vercel. |

## Kiểm thử

```sh
pnpm typecheck
pnpm build
node tests/intake-model.mjs
TZ=America/New_York node tests/time.mjs
node tests/domain-parity.mjs
pnpm --filter @scamgraph/server typecheck
pnpm --filter @scamgraph/server test
```

`tests/domain-parity.mjs` đối chiếu kết quả của gói domain với dữ liệu chuẩn trước khi tách logic dùng chung. Hai script `tests/receipt-workflow.mjs` và `tests/access.mjs` vẫn nằm trong kho. Trên Node.js 24.24.0, chạy trực tiếp hai script này báo `ERR_MODULE_NOT_FOUND` vì câu lệnh import trong `src/operations.ts` thiếu phần mở rộng. Các script kiểm thử trình duyệt dùng Playwright và bản preview Vite. Ví dụ, trong Bash, sau khi chạy bản preview ở cổng 8444:

```sh
npm install --prefix .test-tools playwright@1.56.1 --no-audit --no-fund
.test-tools/node_modules/.bin/playwright install chromium
DEMO_URL=http://127.0.0.1:8444/ PLAYWRIGHT_MODULE="$PWD/.test-tools/node_modules/playwright" node tests/receipt-workflow.cjs
```

Ảnh và kết quả của các đợt kiểm tra trước nằm trong [`docs/role-review/`](docs/role-review/) và [`docs/receipt-workflow-review/`](docs/receipt-workflow-review/).

## Triển khai

[`vercel.json`](vercel.json) cấu hình Vercel build Frontend bằng Vite và phát hành thư mục `dist`. Khi kiểm tra bản preview, đối chiếu nhánh và commit trong thông tin deployment. Nhánh mặc định của kho là `refactor/src-structure`.

Backend Fastify cần được triển khai riêng. SQLite cần ổ đĩa lưu trữ bền vững để giữ dữ liệu qua các lần khởi động lại. Xem [các quyết định triển khai Backend](docs/backend/08-decisions.md).
