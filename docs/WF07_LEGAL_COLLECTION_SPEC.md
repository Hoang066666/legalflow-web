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
  - Tự động qua Schedule (Cron Job) định kỳ từ RSS Feed / API của cổng công báo hoặc cơ sở dữ liệu pháp luật.
  - Kích hoạt chủ động qua Webhook / REST API từ giao diện người dùng (khi chuyên viên pháp chế nạp văn bản thủ công hoặc nhập số hiệu).
- **Phân loại văn bản**: Tập trung vào các lĩnh vực tác động trực tiếp đến hợp đồng: Thương mại, Dịch vụ công nghệ, Lao động - Tiền lương, Đất đai - Bất động sản, Bảo vệ dữ liệu cá nhân, Sở hữu trí tuệ.

---

## 2. Dữ liệu Đầu vào (Input) và Đầu ra (Output)

### 2.1. Đầu vào (Input)
```json
{
  "sourceType": "RSS_FEED", // "RSS_FEED" | "WEBHOOK_TRIGGER" | "MANUAL_UPLOAD"
  "feedUrl": "https://chinhphu.vn/van-ban-moi.rss",
  "manualInput": {
    "code": "13/2023/NĐ-CP",
    "title": "Nghị định về Bảo vệ dữ liệu cá nhân",
    "issuer": "Chính phủ",
    "issueDate": "2023-04-17",
    "effectiveDate": "2023-07-01",
    "sourceUrl": "https://data.chinhphu.vn/nd-13-2023.pdf"
  }
}
```

### 2.2. Đầu ra (Output)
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
| **01** | `Schedule / Webhook Trigger` | Kích hoạt tự động định kỳ (06:00 AM mỗi ngày) hoặc nhận Webhook kích hoạt thu thập từ giao diện người dùng. | `triggerContext` |
| **02** | `HTTP Request (Fetch Sources)` | Gửi yêu cầu HTTP GET đến nguồn dữ liệu đã cấu hình (Cổng TTĐT Chính phủ, Thư viện pháp luật, Cơ sở dữ liệu quốc gia). | `rawFeedData` (XML/JSON/HTML) |
| **03** | `Code (Normalize Feed)` | Bóc tách XML/HTML thành danh sách các văn bản thô: số hiệu, trích yếu tiêu đề, ngày ban hành, liên kết tải tệp toàn văn. | `lawCandidates[]` |
| **04** | `Postgres (Check Exists)` | Truy vấn CSDL theo `code` (ví dụ `13/2023/NĐ-CP`) để kiểm tra văn bản đã được nạp trước đó chưa. | `existingCheckResults` |
| **05** | `IF (New Document Filter)` | Loại bỏ các văn bản đã tồn tại trong CSDL hoặc không có nội dung đính kèm hợp lệ. | `filteredLaws[]` |
| **06** | `HTTP Request (Download Binary)` | Tải tệp toàn văn (PDF, Word DOCX) của văn bản pháp luật về máy chủ lưu trữ tạm thời. | `fileBinary` |
| **07** | `Code / PDF-Extract` | Chuyển đổi tệp nhị phân thành chuỗi văn bản thuần (plain text), loại bỏ các ký tự rác, số trang và tiêu đề đầu trang. | `fulltextCleaned` |
| **08** | `LLM Node (Gemini / OpenAI)` | Phân tích trích yếu và nội dung để gán lĩnh vực pháp lý: *Lao động, Dữ liệu, Bất động sản, Thương mại, Sở hữu trí tuệ...* | `classifiedField` |
| **09** | `Code (Normalize Dates)` | Trích xuất và chuẩn hóa ngày ban hành (`issueDate`) và ngày bắt đầu có hiệu lực thi hành (`effectiveDate`) theo định dạng `YYYY-MM-DD`. | `normalizedMetadata` |
| **10** | `Postgres (Insert Document)` | Ghi nhận văn bản mới vào bảng `laws` với trạng thái `PENDING_SUMMARY`. | `insertedLawRecord` |
| **11** | `HTTP Request (Call WF08)` | Gửi Webhook POST sang WF08 mang theo `lawId`, tiêu đề và văn bản thuần để kích hoạt quy trình Tóm tắt & Đối chiếu. | `wf08Response` |
| **12** | `Respond to Webhook / Log` | Ghi log thực thi vào bảng `system_audit_logs`, cập nhật số lượng văn bản mới thu thập lên Dashboard. | `summaryReport` |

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

