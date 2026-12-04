# Ghi chú học hỏi kiến trúc & giao diện từ OpenCTI cho ScamGraph

> **Mục đích:** Ghi nhận ý tưởng tổ chức giao diện, bảng phân tích và luồng thao tác từ OpenCTI (`OpenCTI-Platform/opencti`, nhánh `HEAD`/`master`) để áp dụng phù hợp cho nghiệp vụ truy vết lừa đảo của ScamGraph. Không sao chép mã nguồn.
>
> **Quy ước giấy phép OpenCTI (theo tệp `LICENSE` ở gốc repo OpenCTI):**
> - Các tệp thuộc **Community Edition (CE)** không có header riêng mặc định thuộc **Apache License 2.0**.
> - Các tệp/tính năng thuộc **Enterprise Edition (EE)** (hoặc có kiểm tra `useEnterpriseEdition` / `isEnterpriseEdition`, như Ask AI, Playbooks, PIR, whitemark) thuộc **OpenCTI Enterprise Edition License** — được đánh dấu **"chỉ tham khảo ý tưởng"**.

---

## A. Bảng đối chiếu OpenCTI và ScamGraph

| Màn hình / Ý tưởng | OpenCTI làm thế nào (đường dẫn nguồn) | ScamGraph hiện có gì | Có nên áp dụng | Chi phí | Ghi chú giấy phép |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1. Trang chủ điều hành & lưới thẻ thống kê linh hoạt** | `HomeDashboard.jsx`, `HomeDashboardSettings.jsx`: chia lưới 12 cột (`Grid`), cho phép chọn bảng điều hành mặc định hoặc chuyển đổi ngữ cảnh thời gian (`created_at` vs `start_time`), có khối danh sách phản hồi/báo cáo mới nhất kết hợp biểu đồ phân bố theo chiều ngang và vùng thời gian. | `src/modules/dashboard/Dashboard.tsx`: bố cục cố định gồm `inline-alert`, 4 thẻ số (`stats-grid`), `work-queue`, 3 hồ sơ gần đây, biểu đồ cột 7 ngày (`lastSevenDays`), donut nhóm hành vi, bảng 5 phản ánh mới nhất và danh sách cụm rủi ro cao. | **Có** (chọn lọc: thêm bộ lọc khoảng thời gian dùng chung 7/30/90 ngày và thẻ "Chờ việc của tôi theo vai trò") | **S** | Apache 2.0 (CE) — không có header EE |
| **2. Bảng điều hành tùy biến & trình cấu hình widget** | `workspaces/dashboards/CustomDashboard.tsx`, `widgets/WidgetConfig.tsx`, `widgets/WidgetConfigStepper.tsx`: kéo-thả lưới widget, trình hướng dẫn 3–4 bước (Chọn góc nhìn → Kiểu hiển thị → Dữ liệu/Bộ lọc → Tham số), hỗ trợ xuất/nhập cấu hình JSON. | Chưa có. `Dashboard.tsx` là giao diện cố định theo mã nguồn. | **Không** (quá nặng cho cổng nghiệp vụ tối giản) | **L** | Apache 2.0 (CE) — không có header EE |
| **3. Đồ thị điều tra: lưu vị trí nút, mở rộng nhánh & đổi góc nhìn** | `workspaces/investigations/InvestigationGraph.tsx`, `InvestigationViewSwitcher.tsx`, `InvestigationExpandForm.tsx`: hỗ trợ mở rộng thêm thực thể/liên kết lân cận theo ngữ cảnh nút đang chọn, lưu tọa độ nút (`savePositions`), chuyển đổi giữa góc nhìn đồ thị và góc nhìn ma trận/bảng (`ViewSwitcher`). | `src/modules/graph/LinkGraph.tsx`, `GraphToolbar.tsx`, `GraphCanvas.tsx`, `GraphInspector.tsx`: có kéo thả nút (lưu `offsets` tạm trong state), cô lập nhánh (`isolate`), phân trang nhóm/phản ánh/thực thể, thử tải 1.000 phản ánh, gộp/tách cụm và bảng chi tiết bên phải. | **Có** (chọn lọc: lưu vị trí nút vào `localStorage` theo cụm + chuyển nhanh giữa chế độ Đồ thị và Bảng đối chiếu thực thể của cụm) | **M** | Apache 2.0 (CE) — không có header EE |
| **4. Chuyển kết quả đồ thị thành Hồ sơ vụ việc / Báo cáo** | `workspaces/WorkspaceTurnToContainerDialog.tsx`: từ không gian điều tra đang mở, mở hộp thoại chọn loại hồ sơ đích (Vụ việc / Báo cáo), tự động đóng gói các thực thể và phản ánh đang phân tích rồi điều hướng thẳng sang hồ sơ vừa tạo. | `LinkGraph.tsx` đã có nút `"Tạo hồ sơ từ cụm"` mở modal tạo hồ sơ, nhưng chưa giữ nguyên ngữ cảnh các nút/cạnh đang lọc hoặc đang chọn trên đồ thị để điền sẵn nhận định ban đầu. | **Có** (cải tiến nút `"Tạo hồ sơ từ cụm"` để mang theo tóm tắt thực thể trọng tâm & các phản ánh đã xác nhận) | **S** | Apache 2.0 (CE) — không có header EE |
| **5. Phân quyền cộng tác theo từng không gian điều tra** | `workspaces/WorkspaceManageAccessDialog.tsx`: hộp thoại gán quyền xem/sửa/quản trị (`view`/`edit`/`admin`) cho từng thành viên hoặc nhóm trên một không gian phân tích riêng lẻ. | `AppChrome.tsx` và `src/modules/authentication/access.ts` phân quyền theo vai trò cố định (`Tiếp nhận`, `Phân tích`, `Xử lý`, `Lãnh đạo`, `Quản trị`, `Người dân`) và theo `assignedTo` trên hồ sơ. | **Sau** (chỉ cần khi ScamGraph có nhiều cán bộ cùng làm trên một cụm/đồ thị) | **M** | Apache 2.0 (CE) — không có header EE |
| **6. Khung điều hướng & thanh trên (tìm nhanh toàn cục, thu gọn menu)** | `nav/NavBar.tsx`, `nav/TopBar.tsx`: thanh bên có thể thu gọn (`OPEN_BAR_WIDTH`/`SMALL_BAR_WIDTH`), nhóm menu con theo nghiệp vụ; thanh trên có ô tìm kiếm nhanh bằng phím tắt (`useFocusSearchShortcut`), chuông thông báo và menu người dùng. Có nhánh kiểm tra EE cho Ask AI và whitemark. | `src/components/common/AppChrome.tsx`: thanh bên cố định bên trái liệt kê màn hình theo vai trò; thanh trên hiển thị đơn vị, nhãn "Dữ liệu giả lập", nút đổi giao diện Sáng/Tối, bộ chuyển tài khoản thử nghiệm và nút thoát. | **Có** (chọn lọc: thêm ô tìm nhanh mã `PA-xxx` / `HS-xxx` / STK / SĐT ở thanh trên hoặc phím tắt `/`) | **S** | Apache 2.0 (CE) + có nhánh `useEnterpriseEdition` (Ask AI, whitemark) — **chỉ tham khảo ý tưởng** phần khung điều hướng & phím tắt tìm kiếm |
| **7. Bộ lọc danh sách dạng chip & lưu bộ lọc dùng lại** | `common/lists/ListFilters.tsx`, `FilterAutocomplete.tsx`, `FilterDate.tsx`: bộ lọc nhiều điều kiện hiển thị thành các thẻ chip có nút xóa nhanh, hỗ trợ lưu tổ hợp bộ lọc vào `localStorage` để dùng lại (`SavedFilters`). | `Cases.tsx` và `Reports.tsx` dùng thẻ `<Card className="filter-card">` với ô tìm kiếm + các `<select>` rời rạc (`FilterField.tsx`), chưa có chip tóm tắt điều kiện đang lọc hoặc nút "Xóa lọc" một chạm. | **Có** (chỉ làm thanh chip tóm tắt bộ lọc đang bật + nút `"Xóa bộ lọc"`) | **S** | Apache 2.0 (CE) — không có header EE |
| **8. Ngăn kéo chi tiết (Drawer) trượt phải giữ nguyên ngữ cảnh danh sách** | `common/drawer/Drawer.tsx`: dùng ngăn kéo trượt bên phải (`small`/`medium`/`large`) có tiêu đề cố định (`DrawerHeader`) để xem nhanh hoặc sửa bản ghi mà không rời khỏi trang danh sách/đồ thị. | `src/components/common/Modal.tsx` đã hỗ trợ prop `drawer?: boolean` với `drawer-backdrop` và `aria-modal`, nhưng `Alerts.tsx` dùng layout 2 cột cố định còn `Cases.tsx` / `Reports.tsx` chuyển hẳn sang trang chi tiết. | **Sau** (đã có nền `Modal drawer` sẵn; có thể dùng cho xem nhanh phản ánh từ đồ thị hoặc bảng) | **S** | Apache 2.0 (CE) — không có header EE |
| **9. Quản lý vụ việc: bảng dữ liệu tùy biến cột & tab kiến thức/dòng thời gian** | `cases/CaseIncidents.tsx`, `cases/case_incidents/CaseIncident.tsx`, `IncidentKnowledgeTimeLine.jsx`: trang danh sách lưu cấu hình cột/bộ lọc theo `LOCAL_STORAGE_KEY`; trang chi tiết vụ việc tách rõ Tổng quan, Thực thể liên quan, Đồ thị quan hệ, Dòng thời gian sự kiện (`TimeLine`) và Tác vụ cần làm (`Tasks`). | `Cases.tsx` có bảng 9 cột + 3 thẻ thống kê + 4 bộ lọc; `CaseDetail.tsx` có 6 tab (`Tổng quan`, `Ý kiến / Yêu cầu`, `Phản ánh liên quan`, `Thực thể`, `Tài liệu`, `Lịch sử xử lý`). Chưa có dòng thời gian trực quan gộp phản ánh + mốc xử lý theo trục ngày. | **Có** (nâng cấp tab `Lịch sử xử lý` hoặc thêm chế độ xem Dòng thời gian gộp ngày nhận phản ánh và mốc xử lý hồ sơ) | **M** | Apache 2.0 (CE) — không có header EE |

---

## B. Top 5 ý tưởng đáng làm nhất (xếp theo Giá trị / Chi phí)

### 1. Thanh chip tóm tắt bộ lọc đang bật + nút "Xóa lọc" một chạm (Giá trị cao / Chi phí S)
- **Hành vi người dùng thấy:** Trên màn hình danh sách Hồ sơ vụ việc và Phản ánh, khi cán bộ chọn nhiều điều kiện (trạng thái, nhận xử lý, xem xét báo cáo, từ khóa), bên dưới thanh lọc hiện các thẻ chip nhỏ gọn (ví dụ: `Trạng thái: Đang xác minh ×`, `Xem xét: Chờ xem xét ×`) kèm nút `Xóa tất cả bộ lọc` và số lượng kết quả khớp.
- **File ScamGraph sẽ bị ảnh hưởng:**
  - `src/components/common/FilterField.tsx` (hoặc thêm `src/components/common/FilterChips.tsx` và export qua `src/components/common/index.ts`)
  - `src/modules/cases/Cases.tsx`
  - `src/modules/reports/` (nếu áp dụng đồng bộ cho bảng Phản ánh)
  - `src/index.css` (CSS cho `.filter-chips` và nút xóa nhanh, hỗ trợ Sáng/Tối)
- **Rủi ro làm hỏng chức năng hiện có:** Thấp. Chỉ đọc state lọc hiện có (`query`, `status`, `receiptFilter`, `reviewFilter`) để render chip và reset state; không đụng tới `src/core/` hay logic lọc gốc. Cần đảm bảo giữ nguyên `aria-label` của các `<select>` để không gãy test tự động (nếu có).

### 2. Ô tìm nhanh toàn cục ở thanh trên (kèm phím tắt `/`) (Giá trị cao / Chi phí S)
- **Hành vi người dùng thấy:** Trên thanh `topbar`, cán bộ có thể gõ mã phản ánh (`PA-xxx`), mã hồ sơ (`HS-xxx`), số tài khoản hoặc số điện thoại (hoặc nhấn `/` để focus nhanh) để mở danh sách gợi ý nhảy thẳng tới phản ánh, hồ sơ hoặc cụm liên quan mà không phải chuyển từng mục ở thanh bên. Kết quả luôn bị giới hạn theo đúng quyền của `actor` hiện tại (`allowedScreens` và phạm vi dữ liệu vai trò được xem).
- **File ScamGraph sẽ bị ảnh hưởng:**
  - `src/components/common/AppChrome.tsx` (thêm ô tìm nhanh trên `topbar` và lắng nghe phím tắt `/` khi không ở trong input)
  - `src/App.tsx` (truyền dữ liệu/callback điều hướng tới `report-detail`, `case-detail`, `graph` theo quyền của `actor`)
  - `src/index.css` (style cho popover kết quả tìm nhanh)
- **Rủi ro làm hỏng chức năng hiện có:** Trung bình-thấp. Rủi ro lớn nhất là lộ thông tin ngoài phạm vi vai trò (ví dụ tài khoản `Người dân` chỉ được thấy phản ánh của mình) hoặc xung đột phím `/` khi đang gõ trong form. Khắc phục bằng cách lọc kết quả qua đúng hàm kiểm tra quyền trong `src/modules/authentication/access.ts` và bỏ qua phím tắt khi `activeElement` là `INPUT`/`TEXTAREA`/`SELECT`.

### 3. Nâng cấp "Tạo hồ sơ từ cụm" mang theo ngữ cảnh đồ thị đang chọn (Giá trị cao / Chi phí S)
- **Hành vi người dùng thấy:** Khi cán bộ đang lọc hoặc chọn một cụm/nhánh thực thể trên `LinkGraph` và bấm `Tạo hồ sơ từ cụm`, hộp thoại tạo hồ sơ tự động điền sẵn tóm tắt các thực thể trọng tâm (STK, SĐT, website) và danh sách phản ánh đã xác nhận liên kết của cụm đó, giúp cán bộ không phải nhập tay lại nhận định ban đầu.
- **File ScamGraph sẽ bị ảnh hưởng:**
  - `src/modules/graph/LinkGraph.tsx` (truyền ngữ cảnh cụm/thực thể nổi bật sang callback `onCreateCase`)
  - `src/modules/cases/CreateCaseModal.tsx` (nhận giá trị gợi ý ban đầu cho tiêu đề/ghi chú/danh sách phản ánh)
- **Rủi ro làm hỏng chức năng hiện có:** Thấp. Cần giữ nguyên cơ chế chặn tạo hồ sơ khi đang bật `loadMode` ("Thử tải riêng 1.000 phản ánh") và không tự động lưu khi chưa bấm xác nhận tạo hồ sơ.

### 4. Lưu vị trí nút đồ thị theo cụm vào `localStorage` & nút "Đặt lại bố cục" (Giá trị trung bình-cao / Chi phí S–M)
- **Hành vi người dùng thấy:** Khi cán bộ kéo sắp xếp các nút trên `LinkGraph` để dễ quan sát một cụm phức tạp, lần sau quay lại đúng cụm đó vị trí các nút vẫn được giữ nguyên; có thêm nút `Đặt lại bố cục` trên `GraphToolbar` để đưa về vị trí tự động ban đầu.
- **File ScamGraph sẽ bị ảnh hưởng:**
  - `src/modules/graph/LinkGraph.tsx` (đọc/ghi `offsets` theo `cluster.id`, bỏ qua khi `loadMode === true`)
  - `src/modules/graph/GraphToolbar.tsx` (thêm nút `Đặt lại bố cục` khi có `offsets`)
- **Rủi ro làm hỏng chức năng hiện có:** Trung bình-thấp. Phải tuân thủ luật bảo toàn `localStorage`: dùng prefix key mới riêng cho UI bố cục đồ thị (không sửa các key dữ liệu nghiệp vụ hiện có), và tuyệt đối không lưu tọa độ của dữ liệu `loadMode` (1.000 phản ánh giả lập).

### 5. Chế độ xem "Dòng thời gian vụ việc" gộp phản ánh và mốc xử lý (Giá trị trung bình-cao / Chi phí M)
- **Hành vi người dùng thấy:** Trong `CaseDetail.tsx` (tại tab `Lịch sử xử lý` hoặc nút chuyển chế độ trong tab), cán bộ xem được trục thời gian thống nhất theo ngày: từ ngày tiếp nhận các phản ánh nguồn (`receivedAt`), thời điểm liên kết cụm, đến các mốc phân công, nhận việc, yêu cầu nguồn và trình/duyệt báo cáo — giúp đối chiếu nhanh trình tự diễn biến vụ lừa đảo.
- **File ScamGraph sẽ bị ảnh hưởng:**
  - `src/modules/cases/CaseTab.tsx` (bổ sung khối hiển thị trục thời gian gộp sự kiện từ `related` và lịch sử hồ sơ)
  - `src/index.css` (CSS cho danh sách mốc thời gian tối giản)
- **Rủi ro làm hỏng chức năng hiện có:** Thấp. Chỉ tổng hợp dữ liệu đọc từ `CaseFile` và `Report[]` hiện có, không thay đổi cấu trúc dữ liệu lưu trữ hay luồng thao tác trong `CaseWorkPanel.tsx`.

---

## C. Danh sách việc KHÔNG nên làm và lý do

1. **Không làm trình tạo Dashboard kéo-thả & Widget Config Stepper giống OpenCTI (`CustomDashboard.tsx`, `WidgetConfigStepper.tsx`)**
   - **Lý do:** OpenCTI phục vụ phân tích tình báo dài hạn cho nhiều đội ngũ nên cần tùy biến widget tự do. ScamGraph là cổng nghiệp vụ chuẩn hóa theo quy trình tiếp nhận → phân tích liên kết → cảnh báo → hồ sơ; giao diện cố định, rõ ràng giúp cán bộ thao tác nhanh và tránh rối mắt.
2. **Không đưa chế độ Ma trận kỹ thuật tấn công (MITRE ATT&CK Matrix trong `InvestigationViewSwitcher.tsx`) vào đồ thị**
   - **Lý do:** ScamGraph truy vết lừa đảo tài chính/mạng dân sự (tài khoản ngân hàng, SĐT, website giả mạo, hành vi lừa đảo), không sử dụng khung chiến thuật/kỹ thuật tấn công mạng doanh nghiệp. Bê nguyên ma trận sẽ sai lệch nghiệp vụ.
3. **Không cài đặt MUI, `@filigran/design-system`, Relay/GraphQL hay thư viện biểu đồ nặng của OpenCTI**
   - **Lý do:** Vi phạm ràng buộc công nghệ của ScamGraph (React 19, TypeScript, Vite, CSS thuần, dữ liệu local). CSS thuần hiện tại trong `src/index.css` đã đáp ứng tốt hiệu năng và chế độ Sáng/Tối.
4. **Không sao chép các tính năng Enterprise Edition của OpenCTI (Ask AI, Playbooks tự động hóa, PIR, whitemark)**
   - **Lý do:** Thuộc giấy phép OpenCTI Enterprise Edition; đồng thời ScamGraph chưa có backend AI/tự động hóa thật và mọi yếu tố mô phỏng phải giữ minh bạch, có kiểm soát của cán bộ.
5. **Không thêm phân quyền cộng tác phức tạp theo từng không gian đồ thị (`WorkspaceManageAccessDialog.tsx`) ở giai đoạn này**
   - **Lý do:** ScamGraph đã có ma trận phân quyền rõ ràng theo vai trò và cán bộ phụ trách hồ sơ (`src/modules/authentication/access.ts`). Thêm lớp phân quyền thứ hai lên cụm/đồ thị dễ gây chồng chéo và phá vỡ luồng phân quyền hiện tại.
