# WF08: Tóm tắt văn bản bằng GroqCloud

## Mục tiêu

WF08 tạo tóm tắt quản trị và các điểm đáng chú ý từ `research_content` do WF07 trích xuất bằng Tavily và lưu trong PostgreSQL. Chỉ tiếp tục khi `content_status` là `TAVILY_EXTRACTED` hoặc `EXTRACTED_EXCERPTS` và nội dung có ít nhất 300 ký tự; tuyệt đối không dùng preview/trích yếu API làm nguồn thay thế. Người dùng chủ động chạy WF08 tại màn hình chi tiết văn bản. WF08 không tự tìm hoặc bịa quy định tiền nhiệm, không gọi WF09, và không thay thế việc rà soát của chuyên viên pháp chế.

## Luồng 12 bước n8n

| Bước | Node | Trách nhiệm |
|---|---|---|
| 01 | Webhook Trigger | Nhận `POST /webhook/wf08-law-summary` với `{ "lawId": "..." }`. |
| 02 | Code – Validate | Chuẩn hóa `lawId`, kiểm tra `GROQ_API_KEY`, tạo lỗi rõ ràng nếu thiếu. |
| 03 | IF – Input/Groq hợp lệ | Chặn yêu cầu sai hoặc chưa cấu hình Groq; trả lỗi về giao diện. |
| 04 | HTTP Request – Lấy văn bản | Đọc bản ghi qua `GET http://backend:3001/api/laws/:id`; không nhận nội dung tùy ý từ browser. |
| 05 | IF – Kiểm tra nội dung WF07 | Chỉ tiếp tục nếu có `research_content` từ Tavily (`TAVILY_EXTRACTED`/`EXTRACTED_EXCERPTS`) dài ít nhất 300 ký tự; không lấy API preview thay thế. |
| 06 | Code – Chuẩn hóa/chia đoạn | Dùng `research_content` của WF07, chuẩn hóa xuống dòng, chia thành các đoạn tối đa khoảng 8.000 ký tự. |
| 07 | HTTP Request – Groq theo đoạn | Gọi Groq Chat Completions cho từng đoạn, yêu cầu tóm tắt và trích dẫn nguyên văn. |
| 08 | Code – Gom kết quả | Tổng hợp tóm tắt đoạn; chỉ giữ dẫn chứng có trích dẫn khớp với chính đoạn nguồn. |
| 08b | Wait – Giãn request | Chờ 6 giây sau các request theo đoạn trước khi gọi Groq tổng hợp. |
| 09 | HTTP Request – Groq tổng hợp | Tạo JSON cuối gồm tóm tắt 2–4 câu và tối đa 12 điểm đáng chú ý, không so sánh luật cũ. |
| 10 | Code – Kiểm tra đầu ra | Kiểm tra JSON, độ dài, cấu trúc và trích dẫn có trong toàn văn; lỗi thì không lưu. |
| 11 | HTTP Request – Lưu và audit | Gọi backend cập nhật summary/key changes/trạng thái và audit log trong cùng transaction. |
| 12 | Respond to Webhook | Trả `SUCCESS` hoặc lỗi có mã cho trang Theo dõi luật. |

## Hợp đồng dữ liệu

Yêu cầu:

```json
{ "lawId": "id-cua-van-ban-da-luu" }
```

Kết quả thành công:

```json
{
  "status": "SUCCESS",
  "lawId": "id-cua-van-ban-da-luu",
  "lawCode": "Số hiệu văn bản",
  "summary": "Bản tóm tắt quản trị...",
  "summaryStatus": "SUMMARIZED"
}
```

Mỗi phần tử trong `keyChanges` có dạng:

```json
{
  "clause": "Điều 12",
  "change": "Điểm đáng chú ý được diễn đạt ngắn gọn.",
  "note": "Ghi chú tham khảo cho người đọc.",
  "citation": "Trích dẫn nguyên văn trong nội dung nguồn."
}
```

Không có trường `oldRule`: WF08 bản đầu không tạo so sánh quy định cũ khi chưa có nguồn luật tiền nhiệm được xác minh. Citation check chỉ chứng minh trích dẫn khớp chuỗi trong văn bản đã lưu, không chứng minh tính đúng đắn pháp lý của mọi diễn giải.

## Cấu hình GroqCloud

Thêm secret vào `.env` tại thư mục gốc:

```dotenv
GROQ_API_KEY=<GroqCloud API key>
GROQ_MODEL=openai/gpt-oss-20b
```

Sau đó chạy `docker compose up -d --force-recreate n8n`. `GROQ_API_KEY` được truyền riêng vào container n8n, không nằm trong JSON workflow hoặc frontend. Model mặc định `openai/gpt-oss-20b` đã được xác nhận hoạt động trong GroqCloud.

Workflow dùng một request AI cho mỗi đoạn và một request tổng hợp. Node 07 gửi lần lượt từng request, cách nhau 6 giây; node 08b chờ thêm 6 giây trước request tổng hợp. Cả hai node Groq retry tối đa 3 lần, cách nhau 5 giây khi request lỗi. Retry có thể phát sinh thêm lượt gọi và tiêu thụ quota; theo dõi quota/rate limit và execution trong n8n.

## Lưu trữ và trạng thái

Backend cung cấp:

- `GET /api/laws/:id`: trả metadata và nội dung văn bản đã lưu.
- `PUT /api/laws/:id/wf08-summary`: kiểm tra summary, schema điểm đáng chú ý và từng citation trên server trước khi lưu.

Kết quả được lưu trong `laws.summary`, `laws.key_changes`, `laws.summary_status`, `laws.summary_updated_at`. Backend đồng thời ghi `SUMMARY_GENERATED` vào `system_audit_logs` trong cùng transaction. Nếu kiểm tra hoặc lưu thất bại, kết quả không được trả thành công; bản tóm tắt cũ không bị ghi đè khi bước kiểm chứng thất bại.

Các lỗi dự kiến gồm `LAW_ID_REQUIRED`, `GROQ_API_NOT_CONFIGURED`, `LAW_NOT_FOUND`, `INSUFFICIENT_SOURCE_CONTENT`, lỗi Groq/API và `CITATION_NOT_FOUND`.

## Kiểm thử/tiêu chí nghiệm thu

1. Thiếu `lawId` trả lỗi 400 và không gọi backend/Groq.
2. Thiếu Groq key trả `GROQ_API_NOT_CONFIGURED`; không gọi Groq.
3. Không tìm thấy văn bản hoặc nội dung dưới 300 ký tự trả lỗi; không ghi database.
4. Văn bản hợp lệ chạy phân tích theo đoạn, nhận JSON hợp lệ và lưu kết quả/audit.
5. Citation không có trong nguồn bị từ chối và không làm mất summary hiện có.
6. Giao diện tải lại bản ghi từ PostgreSQL và hiển thị summary, điểm đáng chú ý, citation, thời điểm phân tích.
7. Không có node nào gửi WF08 sang WF09.
