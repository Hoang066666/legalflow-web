# Đặc tả quy trình WF12: Tổng hợp cảnh báo và báo cáo

- **Mã workflow**: WF12
- **Tên chức năng**: Tổng hợp cảnh báo và báo cáo (Alerts Consolidation & Executive Risk Reporting)
- **Thành viên phụ trách**: Hoàng (Thành viên 4 · Quản lý tuân thủ, Thời hạn & Cảnh báo)
- **Thuộc nhóm**: Quản lý tuân thủ & Giám sát hợp đồng (WF10, WF11, WF12)

---

## 1. Mục tiêu và phạm vi
- **Mục tiêu**: Đóng vai trò là đầu mối tổng hợp (synthesis engine) toàn diện các cảnh báo rủi ro từ các mô-đun rà soát thành phần:
  1. Rủi ro vi phạm checklist và điều khoản pháp luật từ **WF10 (Kiểm tra checklist tuân thủ)**.
  2. Rủi ro quá hạn thanh toán, trễ bàn giao và kỳ gia hạn tự động từ **WF11 (Theo dõi thời hạn & nghĩa vụ)**.
  3. Cảnh báo biến động văn bản quy phạm pháp luật tác động từ **WF09 (Phân tích tác động luật)**.
  4. Rủi ro điều khoản bất lợi từ **WF03 (Rà soát rủi ro hợp đồng)**.
- **Phạm vi**:
  - Quản trị Trung tâm Cảnh báo tập trung (Central Alert Hub) theo 3 cấp độ nghiêm trọng: Khẩn cấp (Critical), Cảnh báo (Warning), Nhắc nhở (Info).
  - Tự động sinh Báo cáo điều hành pháp chế (Executive Dossier) phục vụ Ban Giám đốc và Hội đồng Quản trị với điểm số sức khỏe danh mục (Portfolio Health Scorecard) và Kế hoạch hành động 30 ngày.

---

## 2. Dữ liệu Đầu vào (Input) và Đầu ra (Output)

### 2.1. Đầu vào (Input)
1. **Dữ liệu vi phạm checklist từ WF10 (`complianceResults`)**:
   - Các tiêu chí có trạng thái `fail` (vi phạm luật định) hoặc `warning` (chưa tối ưu).
   - Đoạn trích dẫn điều khoản và ghi chú của chuyên viên pháp chế.
2. **Dữ liệu mốc nghĩa vụ từ WF11 (`obligations`)**:
   - Các mốc quá hạn (`daysRemaining < 0`) hoặc sắp đến hạn trong vòng 7 ngày.
   - Giá trị thanh toán, bên chịu trách nhiệm (`internal` / `partner`).
3. **Danh mục hợp đồng hiện hành (`contracts`)**:
   - Thông tin hợp đồng, giá trị, đối tác và giai đoạn.
4. **Ngày tham chiếu hiện tại (`todayVN`)**:
   - Thời gian thực theo múi giờ Việt Nam (UTC+7).

### 2.2. Đầu ra (Output)
1. **Danh sách cảnh báo tổng hợp (`aggregatedAlerts`)**:
   - `id`, `contractId`, `title`, `source` (`compliance`, `deadline`, `law_change`, `contract_risk`).
   - `severity` (`critical`, `warning`, `info`).
   - `financialRisk`: Giá trị rủi ro tài chính ước tính (tiền phạt hợp đồng, tiền lãi chậm trả).
   - `recommendation`: Đề xuất biện pháp xử lý cụ thể.
   - `status`: `new` (Mới), `in_progress` (Đang xử lý), `resolved` (Đã khắc phục).
2. **Chỉ số sức khỏe danh mục (`healthScorecard`)**:
   - `healthScore`: Điểm số an toàn pháp lý danh mục (0 - 100 điểm).
   - `healthStatus`: Đánh giá mức độ rủi ro chung (An toàn cao / Cần lưu ý / Rủi ro cao).
3. **Báo cáo điều hành pháp chế (Executive Dossier)**:
   - Văn bản báo cáo tổng hợp chuẩn hành chính doanh nghiệp phục vụ in ấn hoặc xuất bản (PDF / Print View / CSV).

---

## 3. Đặc tả chi tiết 12 bước quy trình (12 Processing Steps)

Quy trình xử lý của WF12 được chuẩn hóa thành 12 bước tuần tự:

```mermaid
flowchart TD
    S01["Bước 1: Tiếp nhận dữ liệu nguồn từ WF10 & WF11"] --> S02["Bước 2: Lọc các sự kiện vi phạm & quá hạn"]
    S02 --> S03["Bước 3: Chuẩn hóa cấu trúc bản ghi cảnh báo"]
    S03 --> S04["Bước 4: Phân loại cấp độ nghiêm trọng (Critical/Warning/Info)"]
    S04 --> S05["Bước 5: Định lượng rủi ro tài chính & pháp lý"]
    S05 --> S06["Bước 6: Gán căn cứ pháp lý & đối chiếu tiền lệ"]
    S06 --> S07["Bước 7: Tự động đề xuất giải pháp khắc phục"]
    S07 --> S08["Bước 8: Phân công trách nhiệm xử lý theo phòng ban"]
    S08 --> S09["Bước 9: Tính toán điểm số an toàn danh mục (Health Score)"]
    S09 --> S10["Bước 10: Xử lý vòng đời cảnh báo (Mới -> Đang xử lý -> Đã xong)"]
    S10 --> S11["Bước 11: Tổng hợp văn bản Báo cáo điều hành"]
    S11 --> S12["Bước 12: Xuất báo cáo, in ấn & lưu trữ lịch sử"]
```

| Bước | Tên bước | Nội dung xử lý | Đầu ra bước |
|:---:|:---|:---|:---|
| **01** | Thu nhận dữ liệu nguồn | Tiếp nhận dữ liệu tự động từ kết quả kiểm tra WF10 (`complianceResults`) và danh sách mốc hạn WF11 (`obligations`). | `rawEventStream` |
| **02** | Sàng lọc sự kiện rủi ro | Lọc bỏ các mục đạt chuẩn hoặc đã hoàn tất; chỉ giữ lại các vi phạm điều khoản (`fail`), cảnh báo (`warning`) và nghĩa vụ quá hạn (`overdue`). | `filteredRiskEvents` |
| **03** | Chuẩn hóa bản ghi cảnh báo | Định hình dữ liệu về cấu trúc Alert Entity chuẩn: định danh duy nhất (`ALT-xxx`), gán nguồn phát hiện (`source`), thông tin hợp đồng liên quan. | `standardAlertEntities` |
| **04** | Phân loại cấp độ nghiêm trọng | Gán mức độ: **Khẩn cấp (Critical)** nếu vi phạm luật định hoặc quá hạn nghĩa vụ có phạt; **Cảnh báo (Warning)** nếu sắp đến hạn $\le 7$ ngày; **Nhắc nhở (Info)** nếu là mốc định kỳ. | `severityLevel` |
| **05** | Định lượng rủi ro tài chính | Tính toán số tiền rủi ro cụ thể: ví dụ phần phạt vi phạm vượt trần 8% (Điều 301 LTM) hoặc khoản nợ quá hạn phát sinh lãi chậm trả (Điều 306 LTM). | `financialRiskValue` |
| **06** | Đối chiếu căn cứ pháp lý | Gắn các điều khoản luật tham chiếu (Bộ luật Dân sự, Luật Thương mại, Luật SHTT...) và số điều khoản hợp đồng liên quan để làm căn cứ xử lý. | `legalBasisText` |
| **07** | Đề xuất giải pháp khắc phục | Đưa ra khuyến nghị hành động cụ thể: Ký phụ lục sửa đổi, Gửi công văn thông báo, Thanh toán ngay, Thu hồi tài khoản dữ liệu. | `actionableRecommendation` |
| **08** | Phân công phòng ban xử lý | Xác định đơn vị nội bộ chịu trách nhiệm phối hợp: Phòng Pháp chế, Phòng Kế toán, Ban Mua sắm hoặc Khối Công nghệ. | `assignedDepartment` |
| **09** | Tính toán chỉ số sức khỏe | Tính điểm số an toàn danh mục: `HealthScore = 100 - (Critical * 15 + Warning * 5)`. Xếp hạng trạng thái rủi ro của toàn doanh nghiệp. | `portfolioHealthScore` |
| **10** | Quản lý vòng đời cảnh báo | Cung cấp cơ chế tương tác: Chuyển đổi trạng thái từ *Mới phát hiện* $\rightarrow$ *Đang xử lý* $\rightarrow$ *Đã giải quyết*, ghi vết thời gian xử lý. | `alertLifecycleState` |
| **11** | Tổng hợp Báo cáo điều hành | Biên soạn nội dung Báo cáo điều hành pháp chế (Executive Dossier) theo chuẩn văn bản hành chính gồm 3 phần: Hiện trạng, Điểm nóng và Kế hoạch 30 ngày. | `dossierDocument` |
| **12** | Xuất bản & Lưu trữ | Hỗ trợ in ấn văn bản (Print View), xuất file dữ liệu (.CSV / JSON) và lưu trữ bền vững vào `localStorage` phục vụ tra cứu sau này. | `exportedReportFiles` |

---

## 4. Phương án kiểm thử (Test Plan)
1. **Kiểm thử tính năng tự động tổng hợp (Auto-Aggregate Engine)**:
   - Bấm nút "Tự động tổng hợp cảnh báo" $\rightarrow$ Hệ thống tự động quét các mốc quá hạn từ WF11 và các vi phạm checklist từ WF10 để nạp thêm vào bảng cảnh báo với độ khẩn tương ứng.
2. **Kiểm thử vòng đời cảnh báo**:
   - Bấm nút "Đang xử lý" hoặc "Đã khắc phục" $\rightarrow$ Thẻ cảnh báo chuyển màu xanh, tỷ lệ giải quyết và điểm số sức khỏe cập nhật tức thì.
3. **Kiểm thử xem Báo cáo điều hành**:
   - Chuyển sang tab "Báo cáo điều hành pháp chế" $\rightarrow$ Kiểm tra bố cục văn bản hành chính đầy đủ quốc hiệu, bảng sự vụ rủi ro và 4 đề xuất kế hoạch hành động 30 ngày.
4. **Kiểm thử In ấn & Xuất file**:
   - Bấm nút "In báo cáo" $\rightarrow$ Trình duyệt hiển thị giao diện Print Preview sạch sẽ (đã tự động ẩn thanh menu sidebar và các nút điều khiển qua CSS `@media print`).
