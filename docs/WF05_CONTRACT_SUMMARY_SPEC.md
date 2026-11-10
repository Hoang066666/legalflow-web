# WF05 – CONTRACT SUMMARY, CLASSIFICATION & TAGGING
## Đặc tả nghiệp vụ và kỹ thuật (14 Steps)

### 1. Mục tiêu
Hệ thống tự động phân tích nội dung hợp đồng bằng mô hình ngôn ngữ lớn (Ollama - Qwen2.5), trích xuất tóm tắt ngắn gọn, phân loại lĩnh vực hợp đồng, gắn nhãn nghiệp vụ (tags), đánh giá sơ bộ mức độ rủi ro và phát hiện các thông tin còn thiếu. Kết quả được chuẩn hóa và lưu trữ vào cơ sở dữ liệu PostgreSQL.

### 2. Kiến trúc luồng xử lý n8n (14 Steps)
1. **01 - Webhook tiếp nhận yêu cầu:** Lắng nghe POST request tại `/webhook/legalflow-wf05-summary-v2`.
2. **02 - Chuẩn hóa & Trích xuất dữ liệu:** Bóc tách payload (`content`, `contractId`, `contractType`, `createdBy`).
3. **03 - Kiểm tra dữ liệu đầu vào:** Kiểm tra sự tồn tại của `content` hoặc `contractId`.
   - *Nhánh lỗi:* **03b - Báo lỗi đầu vào (400)*.
4. **04 - Cần truy vấn DB không?:** Nếu không có `content` trực tiếp mà có `contractId`, kích hoạt luồng fallback lấy dữ liệu.
5. **05 - Truy vấn hợp đồng từ PostgreSQL:** Đọc `preview_content` từ bảng `contract_drafts`.
6. **06 - Ghép nội dung từ DB:** Bóc tách kết quả truy vấn.
7. **07 - Kiểm tra kết quả truy vấn DB:** Nếu không tìm thấy, rẽ nhánh báo lỗi 404.
8. **08 - Tiền xử lý & Xây dựng Prompt:** Kiểm tra độ dài tối thiểu, cắt gọn context an toàn, chuẩn bị System Prompt và User Prompt dạng JSON.
9. **09 - Kiểm tra tiền xử lý:** Đảm bảo nội dung đạt độ dài tối thiểu (>= 30 ký tự); nếu không, rẽ nhánh lỗi 422.
10. **10 - Gọi Ollama AI:** Gửi request đến Ollama API (`/api/chat`, format JSON, temperature 0).
11. **11 - Chuẩn hóa & Parse kết quả AI:** Parse phản hồi JSON từ AI, bóc tách các trường: classification, tags, risk_level, summary, obligations, notable_points, missing_information.
12. **12 - Kiểm tra kết quả AI:** Đảm bảo AI phản hồi thành công và hợp lệ; nếu lỗi, trả về 502.
13. **13 - Lưu kết quả vào PostgreSQL:** Thực thi câu lệnh INSERT vào bảng `contract_summaries`.
14. **14 & 15 - Định dạng & Respond to Webhook:** Trả về kết quả JSON thống nhất (200 OK kèm mã `summaryId`).

### 3. Cấu trúc bảng PostgreSQL (`contract_summaries`)
- `id`: Mã tóm tắt sinh tự động dạng `SUMM-XXXXXXXX`.
- `contract_id`: Mã hợp đồng liên kết (nếu có).
- `contract_type`: Loại hợp đồng.
- `summary`: Tóm tắt nội dung chính.
- `key_points`: JSONB chứa quyền/nghĩa vụ, lưu ý, thông tin thiếu.
- `classification`: Phân loại lĩnh vực.
- `tags`: Mảng JSON nhãn nghiệp vụ.
- `risk_level`: Mức độ rủi ro (`LOW` / `MEDIUM` / `HIGH`).
- `model_name`: Tên model xử lý (`qwen2.5:3b`).
