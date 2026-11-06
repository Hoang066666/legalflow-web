# Đặc tả quy trình WF09: Phân tích tác động hợp đồng

- **Mã workflow**: WF09
- **Tên chức năng**: Phân tích tác động hợp đồng (Contract Impact Analysis & Risk Screening)
- **Thành viên phụ trách**: Sang (Thành viên 3 · Theo dõi pháp luật)
- **Thuộc nhóm**: Theo dõi & Đối chiếu pháp luật (WF07, WF08, WF09)
- **Nền tảng thực thi**: n8n Workflow Automation Platform kết hợp LLM Node & PostgreSQL

---

## 1. Mục tiêu và phạm vi

### 1.1. Mục tiêu
- Tự động sàng lọc, rà soát toàn bộ kho hợp đồng hiện hành của doanh nghiệp khi có một văn bản pháp luật mới có hiệu lực thi hành hoặc được tóm tắt từ WF08.
- Phát hiện các điều khoản hợp đồng có nguy cơ vi phạm quy định mới, xung đột pháp lý hoặc không còn phù hợp với khung pháp luật hiện hành.
- Phân loại mức độ tác động theo 3 thang: **Cao (High)**, **Vừa (Medium)**, **Thấp (Low)**.
- Sinh khuyến nghị hành động cụ thể (ký phụ lục hợp đồng, sửa đổi điều khoản thanh toán, bổ sung cam kết bảo vệ dữ liệu...) và bắn cảnh báo rủi ro cao sang WF12 (Tổng hợp cảnh báo & Báo cáo).

### 1.2. Phạm vi
- Quét qua tất cả các trạng thái hợp đồng đang hoạt động: Bản nháp (`draft`), Đã ký đang thực thi (`signed`, `in_progress`).
- Liên kết trực tiếp giữa các điều khoản luật mới với danh sách hợp đồng thực tế trong kho dữ liệu của LegalFlow.

---

## 2. Dữ liệu Đầu vào (Input) và Đầu ra (Output)

### 2.1. Đầu vào (Input)
```json
{
  "lawId": "law-vn-13-2023-nd-cp",
  "lawTitle": "Nghị định về Bảo vệ dữ liệu cá nhân",
  "field": "Công nghệ & Dữ liệu",
  "keyChanges": [
    {
      "clause": "Điều 9, 13",
      "newRule": "Bắt buộc phải có sự đồng ý rõ ràng của chủ thể dữ liệu trước khi thu thập, xử lý hoặc chia sẻ cho bên thứ ba.",
      "complianceNote": "Cần cập nhật điều khoản bảo mật thông tin trong hợp đồng dịch vụ công nghệ."
    }
  ],
  "triggerMode": "AUTOMATIC_AFTER_WF08" // "AUTOMATIC_AFTER_WF08" | "MANUAL_SCAN_ALL"
}
```

### 2.2. Đầu ra (Output)
```json
{
  "lawId": "law-vn-13-2023-nd-cp",
  "scanTimestamp": "2026-11-05T06:15:30Z",
  "totalContractsScanned": 3,
  "affectedContractsCount": 2,
  "overallImpactLevel": "HIGH", // "HIGH" | "MEDIUM" | "LOW"
  "impactedContracts": [
    {
      "contractId": "demo-1",
      "contractTitle": "Hợp đồng thiết kế website",
      "partner": "Công ty Minh Họa A",
      "contractType": "Dịch vụ",
      "riskLevel": "HIGH",
      "matchedClause": "Điều 1: Phạm vi công việc - Thiết kế giao diện và thu thập biểu mẫu người dùng",
      "impactAssessment": "Hợp đồng thiết kế web có xử lý thông tin biểu mẫu khách hàng nhưng chưa có điều khoản thỏa thuận bảo vệ dữ liệu cá nhân theo Nghị định 13.",
      "actionRequired": "Ký phụ lục hợp đồng bổ sung cam kết tuân thủ Nghị định 13/2023/NĐ-CP và phân định trách nhiệm bảo vệ dữ liệu."
    },
    {
      "contractId": "demo-3",
      "contractTitle": "Thỏa thuận bảo mật thông tin",
      "partner": "Đối tác Minh Họa C",
      "contractType": "Dân sự",
      "riskLevel": "HIGH",
      "matchedClause": "Điều 1: Phạm vi thông tin bảo mật",
      "impactAssessment": "Thỏa thuận bảo mật chỉ đề cập thông tin bí mật kinh doanh, chưa quy định về dữ liệu cá nhân nhạy cảm.",
      "actionRequired": "Rà soát lại danh mục thông tin bảo mật để bổ sung mục dữ liệu cá nhân."
    }
  ],
  "dispatchedAlertToWF12": true
}
```

---

## 3. Đặc tả chi tiết 12 bước quy trình trên n8n (12 Processing Steps)

Quy trình xử lý của WF09 được chuẩn hóa thành 12 bước tuần tự:

```mermaid
flowchart TD
    S01["Bước 1: Webhook Trigger (Nhận tín hiệu từ WF08 hoặc UI)"] --> S02["Bước 2: Postgres - Truy vấn danh sách hợp đồng đang chạy"]
    S02 --> S03["Bước 3: Code - Lọc sơ bộ loại hợp đồng theo lĩnh vực luật (Pre-filter)"]
    S03 --> S04["Bước 4: Postgres - Nạp chi tiết các điều khoản hợp đồng ứng viên"]
    S04 --> S05["Bước 5: LLM Node - Đối chiếu ngữ nghĩa điều khoản với luật mới"]
    S05 --> S06["Bước 6: Code - Phân loại mức độ rủi ro (High / Medium / Low)"]
    S06 --> S07["Bước 7: Code - Trích xuất câu/khoản hợp đồng có xung đột"]
    S07 --> S08["Bước 8: LLM Node - Sinh khuyến nghị xử lý pháp lý & soạn phụ lục"]
    S08 --> S09["Bước 9: Postgres - Lưu kết quả phân tích vào contract_law_impacts"]
    S09 --> S10["Bước 10: IF - Kiểm tra điều kiện cảnh báo mức độ rủi ro Cao (High)"]
    S10 --> S11["Bước 11: HTTP Request - Bắn thông báo rủi ro sang WF12 (Cảnh báo & Báo cáo)"]
    S11 --> S12["Bước 12: Trả kết quả thống kê lên giao diện LegalPage.vue"]
```

### Bảng chi tiết 12 bước xử lý n8n:

| Bước | Node n8n tương ứng | Nội dung xử lý | Dữ liệu đầu ra |
|:---:|:---|:---|:---|
| **01** | `Webhook Trigger` | Nhận sự kiện văn bản luật đã tóm tắt xong từ WF08 hoặc người dùng bấm nút "Chạy quét tác động" trên giao diện. | `scanTriggerContext` |
| **02** | `Postgres (Query Contracts)` | Lấy tất cả hợp đồng có hiệu lực hoặc đang soạn thảo (`stage: draft`, `signed`, `in_progress`). | `allContracts[]` |
| **03** | `Code (Pre-filter Domain)` | Lọc nhanh các hợp đồng có loại hình (`type`) liên quan đến lĩnh vực luật (ví dụ: Luật Dữ liệu $\rightarrow$ Dịch vụ, NDA; Luật Đất đai $\rightarrow$ Thuê địa điểm, Mua bán). | `candidateContracts[]` |
| **04** | `Postgres (Fetch Clauses)` | Truy vấn danh sách các điều khoản chi tiết của từng hợp đồng ứng viên (dữ liệu do WF02 bóc tách). | `candidateClauses[]` |
| **05** | `LLM Node (Semantic Matching)` | Đưa từng điều khoản hợp đồng đối chiếu với các `keyChanges` của luật mới; phát hiện các điểm xung đột, thiếu sót hoặc tiềm ẩn rủi ro. | `rawMatchings[]` |
| **06** | `Code (Risk Scoring)` | Phân loại rủi ro: **HIGH** (vi phạm điều cấm, trần phạt), **MEDIUM** (thay đổi bảng giá/thủ tục), **LOW** (câu chữ, khuyến nghị). | `categorizedRisks[]` |
| **07** | `Code (Extract Evidence)` | Gắn trích dẫn điều khoản hợp đồng cụ thể với điều khoản luật tương ứng để tạo bằng chứng pháp lý rõ ràng. | `impactEvidences[]` |
| **08** | `LLM Node (Action Guidance)` | Tự động sinh giải pháp khắc phục thực tế: Soạn phụ lục hợp đồng, đàm phán sửa đổi điều khoản hay thông báo cho đối tác. | `actionGuidances[]` |
| **09** | `Postgres (Save Impacts)` | Lưu thông tin chi tiết vào bảng liên kết `contract_law_impacts` (bao gồm `contract_id`, `law_id`, `risk_level`, `action_required`). | `savedImpactRecords` |
| **10** | `IF (Check High Risk)` | Kiểm tra xem trong đợt quét có hợp đồng nào bị xếp loại `riskLevel === 'HIGH'` hay không. | `isHighRiskBranch` |
| **11** | `HTTP Request (Dispatch to WF12)` | Bắn Webhook POST thông báo khẩn cấp sang WF12 (Tổng hợp cảnh báo & Báo cáo của Hoàng) để đưa vào Dashboard rủi ro. | `wf12AlertResponse` |
| **12** | `Respond to Webhook` | Trả toàn bộ danh sách hợp đồng chịu ảnh hưởng về giao diện `LegalPage.vue` để cập nhật các huy hiệu cảnh báo (Badges). | `finalImpactSummary` |

---

## 4. Xử lý lỗi và ngoại lệ (Error Handling)
- **Không có hợp đồng nào chịu ảnh hưởng**: Ghi nhận kết quả `affectedContractsCount = 0`, ghi trạng thái an toàn cho văn bản luật và thông báo trên UI.
- **Hợp đồng không có nội dung văn bản đầy đủ**: Gắn cờ cảnh báo `CONTENT_MISSING` để chuyên viên pháp chế kiểm tra lại file hợp đồng gốc.
- **Lỗi kết nối khi gửi cảnh báo sang WF12**: Thử lại (retry) 2 lần; nếu không thành công vẫn lưu kết quả vào CSDL và đánh dấu cảnh báo cục bộ.

---

## 5. Phương án kiểm thử (Test Plan)
1. **Kiểm thử tác động Nghị định 13/2023/NĐ-CP**:
   - Quét qua danh sách demo (`demo-1`, `demo-2`, `demo-3`).
   - Kết quả mong đợi: `demo-1` (Website) và `demo-3` (NDA) bị đánh dấu **HIGH** rủi ro do có liên quan đến dữ liệu cá nhân. `demo-2` (Cung cấp thiết bị phần cứng) không bị ảnh hưởng.
2. **Kiểm thử tác động Luật Đất đai 2024**:
   - Quét qua danh sách demo -> Kết quả mong đợi: Tác động **MEDIUM** hoặc không có hợp đồng trực tiếp, khuyến nghị rà soát khi mở rộng kho bãi.
3. **Kiểm thử liên kết WF12**:
   - Xác nhận khi phát hiện rủi ro `HIGH`, Webhook gửi sang WF12 được gửi đi thành công với đầy đủ thông tin hợp đồng và hướng xử lý.
4. **Kiểm thử lưu trữ**:
   - Tải lại giao diện `LegalPage.vue` -> Xác nhận các badge cảnh báo (ví dụ `2 hợp đồng`) hiển thị đúng số lượng hợp đồng bị ảnh hưởng.

