# Đặc tả quy trình WF07: Thu thập thông tin văn bản pháp luật

- **Mã workflow**: WF07
- **Tên chức năng**: Thu thập thông tin văn bản pháp luật (Legal Information Collection & Ingestion)
- **Thành viên phụ trách**: Sang (Thành viên 3 · Theo dõi pháp luật)
- **Thuộc nhóm**: Theo dõi & Đối chiếu pháp luật (WF07, WF08, WF09)
- **Nền tảng thực thi**: n8n Workflow Automation Platform kết hợp Backend (Node.js/PostgreSQL)

---

## 1. Mục tiêu và phạm vi

### 1.1. Mục tiêu
- Tự động hóa tiếp nhận và thu thập các văn bản quy phạm pháp luật mới (Luật, Nghị định, Thông tư, Nghị quyết) từ các nguồn chính thống tại Việt Nam (Cổng thông tin điện tử Chính phủ, Thư viện pháp luật, Cơ sở dữ liệu quốc gia về văn bản quy phạm pháp luật).
- Làm sạch dữ liệu, chuẩn hóa siêu dữ liệu (metadata), trích xuất tệp toàn văn (PDF/DOCX) và phân loại lĩnh vực pháp luật áp dụng cho các giao dịch doanh nghiệp.
- Cung cấp nguồn cấp dữ liệu chuẩn hóa làm đầu vào cho WF08 (Tóm tắt & đối chiếu luật).

### 1.2. Phạm vi
- **Nguồn tiếp nhận**:
  - API dữ liệu pháp luật Việt Nam trực tuyến: `https://api.dulieuphapluat.vn/v1/legal-documents` (xác thực Bearer token).
  - Tự động qua Schedule (Cron Job) định kỳ từ API hoặc RSS Cổng công báo.
  - Kích hoạt chủ động qua Webhook / REST API từ giao diện người dùng (`POST /webhook/wf07-legal-collection`).
- **Phân loại văn bản**: Tập trung vào các lĩnh vực tác động trực tiếp đến hợp đồng: Thương mại, Dịch vụ công nghệ, Lao động - Tiền lương, Đất đai - Bất động sản, Bảo vệ dữ liệu cá nhân, Sở hữu trí tuệ.

---

## 2. Dữ liệu Đầu vào (Input) và Đầu ra (Output)

### 2.1. Cấu hình Gọi API dulieuphapluat.vn (HTTP Request Bước 02)
- **Endpoint**: `https://api.dulieuphapluat.vn/v1/legal-documents`
- **Method**: `GET`
- **Headers**:
  - `Authorization`: `Bearer dlpl_live_32NOjJHuYfO7YqnDHlUuKSpbWGLRMftrP9Qd83`
  - `Accept`: `application/json`
- **Query Parameters**:
  - `q`: `hợp đồng lao động` (hoặc từ khóa truy vấn tùy chỉnh)
  - `per_page`: `3`

### 2.2. Cấu trúc phản hồi thực tế từ API (Bước 02 $\rightarrow$ Bước 03)
```json
{
  "success": true,
  "data": [
    {
      "id": "vb_3rnogjCrnRW8YCAgoblScQ",
      "code": "45/2019/QH14",
      "name": "Bộ luật Lao động 2019",
      "database": "vbqppl",
      "type": { "id": 10, "name": "Luật" },
      "field": { "id": 10, "name": "Lao động" },
      "agency": { "id": 246, "name": "Quốc hội" },
      "status": { "id": 1, "name": "Còn hiệu lực" },
      "issued_date": "2019-11-20",
      "effective_date": "2021-01-01",
      "expired_date": null,
      "source_url": "https://dulieuphapluat.vn/van-ban/lao-dong-van-ban/bo-luat-lao-dong-2019-45716.html"
    }
  ]
}
```

### 2.3. Đầu ra (Output) sau khi chuẩn hóa (Bước 12)
```json
{
  "status": "SUCCESS",
  "lawId": "law-vn-13-2023-nd-cp",
  "metadata": {
    "code": "13/2023/NĐ-CP",
    "title": "Nghị định về Bảo vệ dữ liệu cá nhân",
    "issuer": "Chính phủ",
    "issueDate": "2023-04-17",
    "effectiveDate": "2023-07-01",
    "field": "Công nghệ & Dữ liệu",
    "validityStatus": "Đang có hiệu lực",
    "fulltextUrl": "/storage/laws/13-2023-ND-CP.pdf",
    "textLength": 45200
  },
  "ingestedAt": "2026-11-05T06:00:15Z",
  "nextWorkflowTriggered": "WF08"
}
```

---

## 3. Đặc tả chi tiết 12 bước quy trình trên n8n (12 Processing Steps)

Quy trình xử lý của WF07 được chuẩn hóa thành 12 bước tuần tự:

```mermaid
flowchart TD
    S01["Bước 1: Cron / Webhook Trigger (Tiếp nhận nguồn)"] --> S02["Bước 2: HTTP Request - Quét & lấy danh sách văn bản mới"]
    S02 --> S03["Bước 3: Code - Chuẩn hóa cấu trúc bản tin thô (Parse RSS/JSON)"]
    S03 --> S04["Bước 4: Postgres - Kiểm tra số hiệu trùng lặp (Deduplication)"]
    S04 --> S05["Bước 5: IF - Lọc văn bản mới & còn hiệu lực"]
    S05 --> S06["Bước 6: HTTP Request - Tải tệp toàn văn (PDF/DOCX)"]
    S06 --> S07["Bước 7: Code / PDF Parse - Trích xuất văn bản thuần (Text Extraction)"]
    S07 --> S08["Bước 8: LLM Node - Nhận diện cơ quan & phân loại lĩnh vực pháp lý"]
    S08 --> S09["Bước 9: Code - Trích xuất mốc hiệu lực & chuẩn hóa ngày VN"]
    S09 --> S10["Bước 10: Postgres - Lưu siêu dữ liệu & văn bản vào bảng laws"]
    S10 --> S11["Bước 11: HTTP Request - Bắn Webhook chuyển tiếp sang WF08"]
    S11 --> S12["Bước 12: Audit Log & Trả kết quả tiếp nhận"]
```

### Bảng chi tiết 12 bước xử lý n8n:

| Bước | Node n8n tương ứng | Nội dung xử lý | Dữ liệu đầu ra |
|:---:|:---|:---|:---|
| **01** | `Schedule / Manual / Webhook Trigger` | Kích hoạt tự động định kỳ (06:00 AM mỗi ngày), bấm Manual Test trên n8n UI, hoặc nhận Webhook kích hoạt từ LegalPage. | `triggerContext` |
| **02** | `HTTP Request (api.dulieuphapluat.vn)` | Gửi yêu cầu HTTP GET đến `https://api.dulieuphapluat.vn/v1/legal-documents` với token xác thực Bearer và từ khóa tìm kiếm. | `legalDocumentsPayload` (JSON) |
| **03** | `Code (Chuẩn hóa bản tin thô)` | Bóc tách mảng `data` từ API thành danh sách các văn bản quy chuẩn LegalFlow: số hiệu, tên, cơ quan, ngày ban hành, hiệu lực. | `lawCandidates[]` |
| **04** | `Code (Khử trùng lặp số hiệu)` | Đối chiếu số hiệu văn bản (`code`) với các văn bản đã lưu trữ trước đó trong CSDL, gắn cờ `isNew` / `isDuplicate`. | `dedupCheckResults` |
| **05** | `IF (Lọc văn bản mới)` | Lọc chỉ cho phép văn bản mới (`isNew: true`) tiếp tục đi tiếp trong chuỗi xử lý thu thập. | `filteredLaws[]` |
| **06** | `HTTP Request (Tải chi tiết & toàn văn)` | Gọi endpoint chi tiết `https://api.dulieuphapluat.vn/v1/legal-documents/{id}` lấy trích yếu và nội dung văn bản. | `fullDocumentDetail` (JSON) |
| **07** | `Code (Trích xuất text sạch)` | Trích xuất trường `content_preview`, làm sạch tiêu đề hành chính, số trang và ký tự thừa. | `cleanedFullText` |
| **08** | `Code (Regulatory Classifier)` | Phân tích tiêu đề và nội dung để tự động phân loại lĩnh vực: *Lao động & Tiền lương, Công nghệ & Dữ liệu, Bất động sản...* | `classifiedField` |
| **09** | `Code (Chuẩn hóa siêu dữ liệu)` | Chuẩn hóa mốc ngày ban hành (`issueDate`) và hiệu lực thi hành (`effectiveDate`) theo định dạng quốc tế `YYYY-MM-DD`. | `normalizedMetadata` |
| **10** | `Code (Postgres Adapter)` | Tạo câu lệnh SQL và lưu siêu dữ liệu cùng nội dung văn bản vào bảng `laws` trong CSDL PostgreSQL. | `persistedLawRecord` |
| **11** | `HTTP Request (Kích hoạt WF08)` | Gửi Webhook POST sang `http://localhost:5678/webhook/wf08-law-summary` mang theo `lawId`, tiêu đề và lĩnh vực. | `wf08Response` |
| **12** | `Code (Audit Log & Hoàn tất)` | Ghi nhận nhật ký thu thập thành công vào hệ thống, tổng kết 12/12 bước mà không phụ thuộc Webhook. | `summaryReport` |

---

## 4. Xử lý lỗi và ngoại lệ (Error Handling)
- **Nguồn cấp RSS/API bị gián đoạn**: Thực hiện thử lại tối đa 3 lần với cơ chế giãn cách thời gian (Exponential Backoff). Nếu vẫn lỗi, gửi cảnh báo qua hệ thống log.
- **Tệp đính kèm không trích xuất được chữ (PDF scan dạng ảnh)**: Đánh dấu cờ `OCR_REQUIRED`, chuyển tệp sang hàng đợi OCR hoặc thông báo chuyên viên tải bản text.
- **Trùng lặp số hiệu**: Không tạo bản ghi mới; chỉ cập nhật ngày quét mới nhất vào bản ghi cũ.

---

## 5. Phương án kiểm thử (Test Plan)
1. **Kiểm thử nguồn tự động**: Cấu hình URL RSS mẫu -> Kích hoạt WF07 -> Kiểm tra các văn bản mới được thêm vào danh sách.
2. **Kiểm thử tệp toàn văn**: Thử nghiệm tải tệp PDF Nghị định 13/2023/NĐ-CP -> Kiểm tra văn bản trích xuất được không bị mất dấu tiếng Việt UTF-8.
3. **Kiểm thử chống trùng**: Gửi lại cùng số hiệu văn bản 2 lần -> Kiểm tra CSDL chỉ lưu 1 bản ghi duy nhất.
4. **Kiểm thử liên kết luồng**: Sau khi bước 10 hoàn tất, xác nhận webhook gọi sang WF08 được kích hoạt tự động với đúng mã `lawId`.

