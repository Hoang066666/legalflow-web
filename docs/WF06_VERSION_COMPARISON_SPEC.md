# WF06 – CONTRACT VERSION COMPARISON
## Đặc tả nghiệp vụ và kỹ thuật (14 Steps)

### 1. Mục tiêu
Tự động đối chiếu hai phiên bản hợp đồng (Phiên bản gốc V1 và Phiên bản sửa đổi V2) bằng thuật toán so sánh dòng kết hợp mô hình ngôn ngữ lớn (Ollama - Qwen2.5). Hệ thống bóc tách chi tiết các điều khoản được thêm mới, xóa bỏ, chỉnh sửa, đánh giá mức độ tác động rủi ro và lưu lịch sử đối chiếu vào PostgreSQL.

### 2. Kiến trúc luồng xử lý n8n (14 Steps)
1. **01 - Webhook tiếp nhận yêu cầu:** Lắng nghe POST request tại `/webhook/legalflow-wf06-compare`.
2. **02 - Chuẩn hóa & Trích xuất dữ liệu:** Bóc tách `contentV1`, `contentV2`, `contractIdV1`, `contractIdV2`, `createdBy`.
3. **03 - Kiểm tra dữ liệu đầu vào:** Đảm bảo có đủ thông tin cả 2 phiên bản; nếu thiếu trả lỗi **400**.
4. **04 - Cần truy vấn DB không?:** Kiểm tra nếu người dùng truyền mã `contractIdV1` hoặc `contractIdV2` thay vì nội dung text.
5. **05 - Truy vấn V1 & V2 từ PostgreSQL:** Lấy `preview_content` từ bảng `contract_drafts`.
6. **06 - Ghép nội dung V1 & V2 từ DB:** Khớp nội dung truy vấn vào hai biến phiên bản.
7. **07 - Kiểm tra kết quả truy vấn DB:** Báo lỗi **404** nếu không tìm thấy một trong hai phiên bản.
8. **08 - Tiền xử lý & Tính toán Diff sơ bộ:** Thống kê dòng thêm/xóa, kiểm tra độ dài tối thiểu (>= 20 ký tự) và phát hiện trùng lặp 100%, đồng thời đóng gói Prompt gửi Ollama.
9. **09 - Kiểm tra tiền xử lý:** Rẽ nhánh trả lỗi **422** nếu nội dung quá ngắn hoặc hai bản giống hệt nhau.
10. **10 - Gọi Ollama AI (So sánh & Phân tích):** Gửi request đến Ollama API (`/api/chat`, `qwen2.5:3b`, format JSON, temperature 0).
11. **11 - Chuẩn hóa & Parse kết quả AI:** Bóc tách JSON gồm `summary_changes`, `added_clauses`, `removed_clauses`, `modified_clauses`, `risk_impact`, `recommendation`.
12. **12 - Kiểm tra kết quả AI:** Xác thực dữ liệu trả về từ AI; lỗi trả **502**.
13. **13 - Lưu kết quả so sánh vào PostgreSQL:** Lưu bản ghi vào bảng `contract_comparisons` với mã định danh `COMP-XXXXXXXX`.
14. **14 & 15 - Chuẩn bị phản hồi & Respond to Webhook:** Trả về JSON kết quả đối chiếu chuẩn (HTTP 200).

### 3. Cấu trúc bảng PostgreSQL (`contract_comparisons`)
- `id`: Mã đối chiếu sinh tự động dạng `COMP-XXXXXXXX`.
- `contract_id_v1`, `contract_id_v2`: Mã tham chiếu hai phiên bản (nếu lấy từ DB).
- `summary_changes`: Tóm tắt tổng quan các thay đổi chính.
- `added_clauses`, `removed_clauses`, `modified_clauses`: Chi tiết các điều khoản thay đổi dưới dạng JSONB.
- `risk_impact`: Mức độ tác động rủi ro (`LOW` / `MEDIUM` / `HIGH`).
- `diff_stats`: Thống kê số dòng thay đổi cơ bản.
