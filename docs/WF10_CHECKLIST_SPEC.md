# Đặc tả quy trình WF10: Kiểm tra checklist tuân thủ theo các tiêu chí đã xác định

- **Mã workflow**: WF10
- **Tên chức năng**: Kiểm tra checklist tuân thủ theo các tiêu chí đã xác định (Compliance Checklist Verification)
- **Thành viên phụ trách**: Hoàng (Thành viên 4 · Quản lý tuân thủ)
- **Thuộc nhóm**: Quản lý tuân thủ & Giám sát hợp đồng (WF10, WF11, WF12)

---

## 1. Mục tiêu và phạm vi
- **Mục tiêu**: Tự động hóa và chuẩn hóa quy trình rà soát, đối chiếu nội dung dự thảo hợp đồng với hệ thống tiêu chuẩn pháp lý (Bộ luật Dân sự 2015, Luật Thương mại 2005, Luật Sở hữu trí tuệ, Pháp lệnh ngoại hối...) và quy chế nội bộ doanh nghiệp trước khi ký kết.
- **Phạm vi**:
  - Áp dụng cho các loại hợp đồng kinh doanh, dịch vụ, mua bán, bảo mật (NDA).
  - Đánh giá theo 6 nhóm tiêu chuẩn: (1) Chủ thể & Thẩm quyền, (2) Đối tượng & Phạm vi, (3) Giá trị & Thanh toán, (4) Phạt vi phạm & Bồi thường, (5) Bảo mật & SHTT, (6) Bất khả kháng & Giải quyết tranh chấp.

---

## 2. Dữ liệu Đầu vào (Input) và Đầu ra (Output)

### 2.1. Đầu vào (Input)
1. **Dữ liệu hợp đồng (`contract`)**:
   - `id`, `title`: Định danh và tên hợp đồng.
   - `type`: Loại hợp đồng (Dịch vụ, Mua bán, Lao động, NDA...).
   - `partner`: Thông tin pháp nhân đối tác.
   - `content`: Toàn văn nội dung hoặc các điều khoản đã được trích xuất (từ WF01/WF02).
2. **Bộ tiêu chí checklist (`criteriaList`)**:
   - Danh sách tiêu chí mặc định (C01 đến C12) hoặc tiêu chí tùy biến theo loại hợp đồng.
   - Căn cứ pháp lý tham chiếu và mức độ ưu tiên (Bắt buộc / Quan trọng / Khuyến nghị).
   - Từ khóa nhận diện phục vụ rà soát tự động (Keywords).

### 2.2. Đầu ra (Output)
1. **Kết quả rà soát chi tiết (`evaluationResults`)**:
   - Trạng thái từng tiêu chí: `pass` (Đạt), `warning` (Cần lưu ý/bổ sung), `fail` (Không đạt/Vi phạm), `pending` (Chưa kiểm tra).
   - Trích dẫn điều khoản (evidence) & Ghi chú của chuyên viên pháp chế.
2. **Chỉ số tuân thủ (`complianceKPIs`)**:
   - `score`: Điểm tuân thủ tổng hợp (thang điểm 0 - 100%).
   - `statusText`: Kết luận tuân thủ (Tuân thủ tốt / Cần lưu ý / Rủi ro cao).
   - Số lượng tiêu chí Đạt, Cảnh báo, Vi phạm.
3. **Biên bản kiểm tra tuân thủ (Audit Report)**:
   - Tổng hợp khuyến nghị cho ban lãnh đạo / đội ngũ đàm phán hợp đồng.

---

## 3. Đặc tả chi tiết 12 bước quy trình (12 Processing Steps)

Quy trình xử lý của WF10 được chuẩn hóa thành 12 bước tuần tự:

```mermaid
flowchart TD
    S01["Bước 1: Tiếp nhận hợp đồng & loại hình"] --> S02["Bước 2: Nạp bộ tiêu chí checklist"]
    S02 --> S03["Bước 3: Trích xuất điều khoản & thực thể"]
    S03 --> S04["Bước 4: Kiểm tra chủ thể & thẩm quyền (C01-C02)"]
    S04 --> S05["Bước 5: Rà soát đối tượng & phạm vi (C03-C04)"]
    S05 --> S06["Bước 6: Kiểm tra tiền tệ & thanh toán (C05-C06)"]
    S06 --> S07["Bước 7: Đối chiếu trần phạt vi phạm 8% (C07)"]
    S07 --> S08["Bước 8: Kiểm tra điều khoản bồi thường (C08)"]
    S08 --> S09["Bước 9: Rà soát bảo mật & SHTT (C09-C10)"]
    S09 --> S10["Bước 10: Rà soát bất khả kháng & tranh chấp (C11-C12)"]
    S10 --> S11["Bước 11: Tổng hợp điểm số & phân loại rủi ro"]
    S11 --> S12["Bước 12: Xuất biên bản & lưu trữ kết quả"]
```

| Bước | Tên bước | Nội dung xử lý | Đầu ra bước |
|:---:|:---|:---|:---|
| **01** | Tiếp nhận văn bản | Nhận dữ liệu hợp đồng từ giao diện người dùng hoặc luồng điều phối MAIN. Xác định loại hợp đồng và giai đoạn (nháp / chuẩn bị ký). | `contractContext` |
| **02** | Nạp bộ tiêu chí | Nạp danh mục tiêu chí kiểm tra tương ứng với loại hợp đồng từ cấu hình `complianceCategories` & `defaultCriteria`. | `activeCriteriaList` |
| **03** | Chuẩn hóa dữ liệu | Bóc tách phân đoạn văn bản hợp đồng thành các câu, từ khóa pháp lý (tokenization) và lọc bỏ ký tự thừa. | `normalizedTextTokens` |
| **04** | Kiểm tra chủ thể & thẩm quyền | Đối chiếu thông tin pháp nhân (MST, địa chỉ) theo Điều 74, 92 BLDS và thẩm quyền người ký (Đại diện pháp luật hoặc Giấy ủy quyền) theo Điều 137, 138 BLDS. | Trạng thái `C01`, `C02` |
| **05** | Rà soát đối tượng & phạm vi | Kiểm tra tính rõ ràng của đối tượng hợp đồng, phạm vi công việc và điều kiện nghiệm thu theo Điều 513, 517 BLDS. | Trạng thái `C03`, `C04` |
| **06** | Kiểm tra tiền tệ & thanh toán | Xác minh đồng tiền ghi giá là VNĐ (tuân thủ Pháp lệnh ngoại hối) và lịch trình thanh toán gắn với nghiệm thu / hóa đơn GTGT. | Trạng thái `C05`, `C06` |
| **07** | Đối chiếu trần phạt vi phạm | Kiểm tra mức phạt vi phạm hợp đồng; cảnh báo ngay nếu tỷ lệ vượt quá trần **8%** giá trị vi phạm theo Điều 301 Luật Thương mại 2005. | Trạng thái `C07` |
| **08** | Rà soát bồi thường thiệt hại | Kiểm tra căn cứ xác định bồi thường dựa trên thiệt hại thực tế phát sinh theo Điều 302, 303 Luật Thương mại 2005. | Trạng thái `C08` |
| **09** | Rà soát bảo mật & SHTT | Kiểm tra cam kết bảo mật bí mật kinh doanh (NDA) và thỏa thuận phân định quyền sở hữu trí tuệ đối với kết quả công việc. | Trạng thái `C09`, `C10` |
| **10** | Rà soát bất khả kháng & tài phán | Đánh giá điều khoản bất khả kháng (thời hạn thông báo 48h) và cơ chế giải quyết tranh chấp (Trọng tài VIAC hoặc Tòa án). | Trạng thái `C11`, `C12` |
| **11** | Tính toán điểm tuân thủ (Score) | Tổng hợp trọng số: `(Số tiêu chí Đạt * 1.0 + Số tiêu chí Lưu ý * 0.5) / Tổng số * 100%`. Phân loại mức rủi ro (Tốt / Khá / Nguy cơ cao). | `complianceScore`, `kpiReport` |
| **12** | Xuất biên bản & lưu trữ | Lưu kết quả vào `localStorage` (hoặc CSDL sau này), sinh biên bản tóm tắt checklist phục vụ ký duyệt hoặc đàm phán lại. | `auditReportData` |

---

## 4. Phương án kiểm thử (Test Plan)
1. **Kiểm thử dữ liệu mẫu (Demo Contracts)**:
   - Chọn `HD-2026-001` (Hợp đồng phát triển phần mềm): Kiểm tra xem hệ thống có hiển thị điểm 92%, cảnh báo mức phạt 10% vượt trần 8% hay không.
   - Chọn `HD-2026-002` (Hợp đồng bảo trì hệ thống): Kiểm tra tỷ lệ tuân thủ cao, đầy đủ giấy ủy quyền.
2. **Kiểm thử tính năng Auto-Scan**:
   - Dán một đoạn văn bản hợp đồng tùy ý vào nội dung -> Bấm nút "Tự động rà soát (Auto-Scan)".
   - Xác nhận hệ thống quét đúng từ khóa và trích xuất đúng đoạn dẫn chứng xung quanh từ khóa.
3. **Kiểm thử tính năng tương tác chuyên viên**:
   - Bấm đổi trạng thái tiêu chí (Đạt / Cần lưu ý / Không đạt / Chưa duyệt).
   - Kiểm tra điểm số % và thanh tiến trình tự động nhảy tương ứng theo thời gian thực.
   - Thêm tiêu chí tùy chỉnh mới -> xác nhận tiêu chí xuất hiện ngay trong checklist.
4. **Kiểm thử lưu trữ**:
   - Sửa ghi chú hoặc trạng thái, tải lại trang (`F5`), xác nhận dữ liệu đã lưu vẫn được giữ nguyên qua `localStorage`.
