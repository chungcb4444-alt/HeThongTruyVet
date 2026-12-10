# 09. Báo cáo đối chiếu di chuyển `packages/domain` (Giai đoạn 1a)

> **Mục đích:** Ghi nhận đầy đủ đối chiếu giữa mã nguồn gốc tại commit `b6fdb33` (`HEAD` trên nhánh `refactor/src-structure`) và các tệp đã tách vào `packages/domain/src/`, cùng bằng chứng nguồn gốc của `tests/fixtures/*.json`.

---

## 1. Đối chiếu từng tệp đã chuyển vào `packages/domain/src/`

| Tệp gốc (`HEAD:b6fdb33`) | Tệp đích (`packages/domain/src/`) | Thay đổi so với bản gốc |
| :--- | :--- | :--- |
| `src/types/account.ts` | `types/account.ts` | **Giống nguyên văn** (0 dòng đổi). |
| `src/types/cluster.ts` | `types/cluster.ts` | **Giống nguyên văn** (0 dòng đổi). |
| `src/types/log.ts` | `types/log.ts` | **Giống nguyên văn** (0 dòng đổi). |
| `src/types/case.ts` | `types/case.ts` | Dòng 1–3: thêm đuôi `.ts` vào import (`./account.ts`, `./cluster.ts`, `./report.ts`). |
| `src/types/report.ts` | `types/report.ts` | Dòng 1–2: thêm đuôi `.ts` vào import; dòng 41: bỏ comment cuối dòng ở `time?: string`. |
| `src/types/index.ts` | `types/index.ts` | Thêm đuôi `.ts` cho 5 dòng `export *`. |
| `src/utils/entity.ts` | `entity.ts` | Dòng 1: đổi `../types/types` → `./types/index.ts`. |
| `src/utils/demoTime.ts` | `demoTime.ts` | Dòng 2: tách `nowISO` về `src/utils/demoTime.ts`; dòng 53, 74–77, 93: bỏ giá trị mặc định `= new Date()`, `= 9`, `= 0` để bắt buộc truyền `now: Date` tường minh. |
| `src/modules/authentication/accountSeeds.ts` | `accountSeeds.ts` | Dòng 1: đổi `../../types/types` → `./types/index.ts`; dòng 102–143 gốc (`initialAccount`, `migrateAccounts` dùng `localStorage`) giữ lại ở `src/modules/authentication/accountSeeds.ts`. |
| `src/modules/authentication/migrations.ts` | `migrations.ts` | Dòng 1–2: đổi `../../types/types` → `./types/index.ts`, `./accountSeeds` → `./accountSeeds.ts`. |
| `src/modules/cases/receiptWorkflow.ts` | `receiptWorkflow.ts` | Dòng 1: đổi `../../types/types` → `./types/index.ts`. |
| `src/modules/authentication/permissions.ts` | `permissions.ts` | Dòng 1–3: đổi `../../types/types` → `./types/index.ts`, `../cases/receiptWorkflow` → `./receiptWorkflow.ts`, `./accountSeeds` → `./accountSeeds.ts`. |
| `src/modules/cases/caseSources.ts` | `caseSources.ts` | Dòng 1–2: đổi `../../types/types` → `./types/index.ts`, `../authentication/access` → `./permissions.ts`. |
| `src/modules/reports/reportSnapshot.ts` | `reportSnapshot.ts` | Dòng 1: đổi `../../types/types` → `./types/index.ts`. |
| `src/modules/reports/intakeModel.ts` | `intakeModel.ts` | Dòng 1: đổi `../../types/types` → `./types/index.ts`. |
| `src/modules/reports/reportPeopleSamples.json` | `reportPeopleSamples.ts` | Chuyển JSON thành `export const reportPeopleSamples` kèm kiểu `SamplePersonEntry` để Node ESM thuần nạp trực tiếp không cần import attribute. Dữ liệu 13 mẫu `PA-001`..`PA-013` giữ nguyên 100%. |
| `src/modules/reports/reportPeople.ts` | `reportPeople.ts` | Dòng 1–2: đổi sang `./types/index.ts` và `./reportPeopleSamples.ts`; dòng 21–30: trả trực tiếp `reportPeopleSamples[id]`. |
| `src/core/riskScoring.ts` | `riskScoring.ts` | Dòng 1–2: đổi sang `./types/index.ts` và `./entity.ts`; thêm `assertValidDate` (dòng 15–20); bỏ `= new Date()` ở `scoreClusterRisk` (dòng 24) và `buildDynamicAlerts` (dòng 127); kiểm tra `Number.isFinite(latestMs)` (dòng 56–59) để không bao giờ ra `NaN`. |
| `src/core/clustering.ts` | `clustering.ts` | Dòng 1–3: đổi sang `./types/index.ts`, `./entity.ts`, `./riskScoring.ts`; bỏ `= new Date()` ở `deriveClusters` (dòng 97) và thêm `assertValidDate(now, ...)` (dòng 99). |
| `src/core/operations.ts` | `operations.ts` | Dòng 12–29: đổi import từ `../modules/*` và `../utils/*` sang `./*.ts` nội bộ domain; dòng 124: thêm `parsedTime = assertValidDate(new Date(time), "Thời gian thao tác")`; dòng 647, 920, 984: truyền `parsedTime` vào `scoreClusterRisk(..., parsedTime)`. Toàn bộ 25 nhánh thao tác giữ nguyên logic. |
| `src/data/seed.ts` | `seed.ts` | Dòng 1–4: đổi sang `./types/index.ts`, `./demoTime.ts`, `./reportPeople.ts`, `./riskScoring.ts`; dòng 228–232: bỏ mặc định `= clusters` và thêm tham số `now: Date` cho `getAlerts`; dòng 234–236: bỏ `= new Date()` ở `makeSampleData(now: Date)` và kiểm tra `assertValidDate`. |
| *(Mới)* | `index.ts` | Re-export toàn bộ module nội bộ của `packages/domain/src/`. |

---

## 2. Nguồn gốc & Chứng minh `tests/fixtures/*.json` sinh từ mã gốc (`b6fdb33`)

1. **Thời điểm thực hiện:** Hai tệp fixture (`tests/fixtures/scoring-clustering.json` và `tests/fixtures/operations.json`) được sinh **trước** khi tạo thư mục `packages/domain/` và trước khi sửa bất kỳ tệp nào trong `src/`.
2. **Cách sinh:** Chạy trực tiếp trên mã gốc tại `HEAD` (`b6fdb33`) qua `vite.createServer().ssrLoadModule(...)` nạp các module gốc:
   - `/src/data/seed.ts`
   - `/src/core/riskScoring.ts`
   - `/src/core/clustering.ts`
   - `/src/core/operations.ts`
   - `/src/modules/authentication/migrations.ts`
   - `/src/modules/authentication/accountSeeds.ts`
   - `/src/modules/cases/caseSources.ts`
   - `/src/modules/cases/receiptWorkflow.ts`
3. **Tham số cố định:** Truyền thời điểm cố định `FIXED_ISO = "2026-12-10T03:00:00.000Z"` (`FIXED_NOW = new Date(FIXED_ISO)`) cho `makeSampleData`, `deriveClusters`, `buildDynamicAlerts`, `scoreClusterRisk` và toàn bộ 30 tình huống đại diện cho đủ 25 loại lệnh `Operation` của `applyOperation`.
4. **Kiểm chứng chéo:** Sau khi tách `packages/domain/`, tệp [domain-parity.mjs](file:///d:/Study/OJT/ProjectScamgraph/scamgraph-demo-refactor-src-structure/tests/domain-parity.mjs) chỉ import từ `../packages/domain/src/index.ts` và so sánh `assert.deepEqual` với các tệp JSON đã chụp sẵn ở `tests/fixtures/*.json`.

---

## 3. Kết quả kiểm tra tính độc lập sau di chuyển

- **Tìm mọi `import`/`from` trong `packages/domain/src/` trỏ ra ngoài thư mục này (kể cả `..` hoặc tên gói ngoài):** **0** kết quả.
- **Số file trong `src/` còn định nghĩa trùng hàm nghiệp vụ của `domain` (`applyOperation`, `scoreClusterRisk`, `buildDynamicAlerts`, `deriveClusters`, `buildConnectedComponents`, `permit`, `canReadReport`, `canReadCase`, `makeSampleData`, `getAlerts`):** **0** file (tất cả chỉ còn `export * from` đường dẫn tương đối tới `packages/domain/src/...`).
