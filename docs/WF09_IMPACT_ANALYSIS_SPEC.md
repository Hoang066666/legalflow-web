# Đặc tả quy trình WF09: Phân tích tác động hợp đồng

- **Mã workflow**: WF09
- **Tên chức năng**: Phân tích tác động hợp đồng (Contract Impact Analysis & Risk Screening)
- **Thành viên phụ trách**: Sang (Thành viên 3 · Theo dõi pháp luật)
- **Thuộc nhóm**: Theo dõi & Đối chiếu pháp luật (WF07, WF08, WF09)
- **Nền tảng thực thi**: n8n, LegalFlow Backend và PostgreSQL

---

## 1. Mục tiêu và phạm vi

### 1.1. Mục tiêu
- Sàng lọc kho hợp đồng hiện hành theo một văn bản pháp luật đã lưu và các điểm đáng chú ý từ WF08.
- Đánh dấu các điều khoản có thể bị ảnh hưởng để chuyên viên pháp chế rà soát; kết quả không xác định vi phạm hoặc kết luận tuân thủ.
- Phân loại mức độ tác động theo 3 thang: **Cao (High)**, **Vừa (Medium)**, **Thấp (Low)**.
- Sàng lọc sơ bộ, lưu kết quả và khuyến nghị tham khảo để chuyên viên pháp chế rà soát. WF12 chưa có endpoint được kết nối.

### 1.2. Phạm vi
- Quét qua tất cả các trạng thái hợp đồng đang hoạt động: Bản nháp (`draft`), Đã ký đang thực thi (`signed`, `in_progress`).
- Liên kết trực tiếp giữa các điều khoản luật mới với danh sách hợp đồng thực tế trong kho dữ liệu của LegalFlow.

---

## 2. Dữ liệu Đầu vào (Input) và Đầu ra (Output)

### 2.1. Đầu vào webhook
```json
{
  "lawId": "law-id-đã-lưu-trong-database"
}
```

WF09 tự nạp metadata luật, `key_changes`, hợp đồng và điều khoản từ PostgreSQL; không tin dữ liệu luật/hợp đồng gửi từ browser.

### 2.2. Đầu ra webhook
```json
{
  "status": "SUCCESS",
  "lawId": "law-id-đã-lưu-trong-database",
  "lawCode": "48/2014/QH13",
  "scannedAt": "2026-11-05T06:15:30Z",
  "totalContracts": 3,
  "impactedContractsCount": 0,
  "highRiskCount": 0,
  "mediumRiskCount": 0,
  "overallImpactLevel": "LOW",
  "hasHighRisk": false,
  "wf12Dispatched": false,
  "impactDetails": [
    {
      "contractId": "demo-1",
      "contractTitle": "Hợp đồng thiết kế website",
      "partner": "Công ty Minh Họa A",
      "contractType": "Dịch vụ",
      "stage": "draft",
      "riskLevel": "LOW",
      "matchedClause": "Chưa xác định điều khoản liên quan",
      "impactAssessment": "Không phát hiện dấu hiệu liên quan theo tiêu chí sàng lọc tự động; không thay thế rà soát pháp lý thủ công.",
      "actionRequired": "Chưa phát hiện vấn đề theo sàng lọc tự động; vẫn cần chuyên viên rà soát trước khi kết luận tuân thủ.",
      "addendumSample": null
    }
  ],
  "completedAt": "2026-11-05T06:15:35Z"
}
```

---

## 3. Đặc tả chi tiết 12 bước quy trình trên n8n (12 Processing Steps)

Quy trình WF09 đọc và ghi dữ liệu qua backend/PostgreSQL; không dùng danh sách hợp đồng gắn cứng trong workflow.

```mermaid
flowchart TD
    S01["Bước 1: Webhook Trigger (Nhận lawId)"] --> S02["Bước 2: Kiểm tra lawId"]
    S02 --> S03["Bước 3: Backend nạp luật & hợp đồng PostgreSQL"]
    S03 --> S04["Bước 4: Lọc loại và chuẩn hóa điều khoản"]
    S04 --> S05["Bước 5: Sàng lọc nội dung theo lĩnh vực"]
    S05 --> S06["Bước 6: Code - Phân loại mức độ rủi ro (High / Medium / Low)"]
    S06 --> S07["Bước 7: Code - Trích xuất câu/khoản hợp đồng có xung đột"]
    S07 --> S08["Bước 8: Sinh khuyến nghị tham khảo"]
    S08 --> S09["Bước 9: Backend lưu kết quả & audit"]
    S09 --> S10["Bước 10: IF - Kiểm tra điều kiện cảnh báo mức độ rủi ro Cao (High)"]
    S10 --> S11["Bước 11: Chuẩn bị payload WF12 (chưa kết nối)"]
    S11 --> S12["Bước 12: Trả kết quả thống kê lên giao diện LegalPage.vue"]
```

### Bảng chi tiết 12 bước xử lý n8n:

| Bước | Node n8n tương ứng | Nội dung xử lý | Dữ liệu đầu ra |
|:---:|:---|:---|:---|
| **01** | `Webhook Trigger` | Nhận `lawId` từ LegalPage. WF08 hiện chưa tự gọi WF09; có thể chạy thủ công bằng Manual Trigger trong n8n. | `scanTriggerContext` |
| **02** | `Code (Validate lawId)` | Yêu cầu `lawId` đã lưu; không dùng luật/hợp đồng mẫu. | `lawId` |
| **03** | `HTTP Request (Backend scan context)` | Gọi `GET /api/wf09/scan-context?lawId=...`, đọc văn bản, điểm WF08, hợp đồng hoạt động và điều khoản từ PostgreSQL. | `lawContext`, `activeContracts[]` |
| **04** | `Code (Pre-filter & clauses)` | Chuẩn hóa điều khoản và lọc sơ bộ theo loại; nếu không khớp loại thì vẫn sàng lọc các hợp đồng hoạt động. | `candidateContracts[]` |
| **05** | `Code (Rule-based screening)` | Sàng lọc nội dung hợp đồng theo lĩnh vực và điểm WF08. Đây là heuristic, không phải LLM hoặc kết luận pháp lý. | `semanticMatches[]` |
| **06** | `Code (Risk Scoring)` | Gán **HIGH** khi heuristic phát hiện dấu hiệu xung đột, **MEDIUM** khi phát hiện nội dung có thể bị ảnh hưởng, nếu không thì **LOW**. Đây không phải đánh giá pháp lý. | `assessedImpacts[]` |
| **07** | `Code (Attach Evidence)` | Giữ điều khoản hợp đồng khớp heuristic và thêm metadata luật/điểm đáng chú ý để tạo ngữ cảnh rà soát. | `enrichedImpacts[]` |
| **08** | `Code (Action Guidance)` | Tạo khuyến nghị và câu chữ phụ lục mẫu tham khảo; pháp chế cần rà soát trước khi sử dụng. | `finalImpacts[]` |
| **09** | `HTTP Request (Backend save)` | Gọi `POST /api/wf09/impact-results`; backend lưu impacts, cập nhật `laws` và audit trong một transaction. | `summaryRecord` |
| **10** | `IF (Check High Risk)` | Kiểm tra xem trong đợt quét có hợp đồng nào bị xếp loại `riskLevel === 'HIGH'` hay không. | `isHighRiskBranch` |
| **11** | `Code (Prepare WF12 alert)` | Chuẩn bị payload rủi ro cao. Chưa gửi sang WF12; response báo `wf12Dispatched: false`. | `alertPayload` |
| **12** | `Respond to Webhook` | Trả thống kê và chi tiết về UI; lỗi backend được trả rõ ràng, không giả kết quả thành công. | `finalImpactSummary` |

---

## 4. Endpoint backend

- `GET /api/wf09/scan-context?lawId=<id>` trả văn bản luật, `key_changes`, hợp đồng đang ở trạng thái `draft`, `signed` hoặc `in_progress`, cùng các điều khoản đã lưu.
- `POST /api/wf09/impact-results` nhận `{ "lawId": "...", "details": [...] }`. Mỗi detail phải có `contractId`, `riskLevel` (`HIGH`/`MEDIUM`/`LOW`) và `impactAssessment`; contract ID phải tồn tại. Endpoint thay kết quả quét cũ của luật theo transaction, cập nhật trường tổng hợp trên `laws`, lưu `contract_law_impacts` và audit log.
- `GET /api/laws/:id/wf09-impacts` đọc các kết quả chi tiết.
- Thiếu `lawId`, luật không tồn tại, contract ID sai hoặc dữ liệu không hợp lệ sẽ trả lỗi 4xx.
- Mức rủi ro là sàng lọc sơ bộ, cần chuyên viên pháp chế xác minh.

---

## 5. Phương án kiểm thử (Test Plan)
1. Thiếu `lawId`, luật không tồn tại và contract ID không tồn tại phải trả lỗi 4xx.
2. Scan context chỉ trả hợp đồng đang hoạt động và điều khoản từ database.
3. Quét lặp cùng một luật phải cập nhật kết quả cũ, không tạo record trùng.
4. Kiểm tra thống kê, trường tổng hợp của luật và danh sách từ `GET /api/laws/:id/wf09-impacts` sau khi lưu.
