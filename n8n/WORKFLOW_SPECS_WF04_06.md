# Đặc tả kỹ thuật nhóm Workflow Soạn thảo & Phân tích Hợp đồng (WF04 - WF06)

## 1. WF04 - Soạn thảo bản nháp hợp đồng tự động
- **Endpoint:** `POST /webhook/wf04-contract-draft-v2`
- **Chức năng:** Chuẩn hóa dữ liệu đầu vào, đối chiếu biểu mẫu từ PostgreSQL (`legalflow.contract_templates`) và lắp ráp văn bản hợp đồng hoàn chỉnh theo thể thức hành chính.
- **Hỗ trợ:** Hợp đồng Dịch vụ (`SERVICE`), Thỏa thuận Bảo mật (`NDA`), Hợp đồng Lao động (`LABOR`).

## 2. WF05 - Tóm tắt, phân loại & gắn nhãn rủi ro AI
- **Endpoint:** `POST /webhook/wf05-contract-summary`
- **Chức năng:** Tiền xử lý văn bản hợp đồng, trích xuất các bên tham gia, điều khoản trọng yếu và phân loại mức độ rủi ro (`LOW`, `MEDIUM`, `HIGH`) thông qua Groq LLM API.

## 3. WF06 - So sánh & đối chiếu phiên bản hợp đồng (V1 vs V2)
- **Endpoint:** `POST /webhook/wf06-version-comparison`
- **Chức năng:** Tính toán thống kê chênh lệch dòng, phân tích ngữ nghĩa các điều khoản thêm mới, lược bỏ hoặc sửa đổi giữa hai phiên bản và đưa ra khuyến nghị pháp lý.

## 4. Ghi chú cấu hình môi trường & vận hành
- Cấu hình `GROQ_API_KEY` và `GROQ_MODEL` trong biến môi trường của service n8n trước khi chạy WF05/WF06.
- Sau khi import hoặc cập nhật workflow trên n8n, cần bật trạng thái hoạt động (Published/Active) để webhook nhận yêu cầu từ giao diện.

## 5. Xử lý sự cố thường gặp (Troubleshooting)
- **HTTP 404 khi gọi Webhook:** Kiểm tra workflow tương ứng trên n8n đã được bật trạng thái **Published / Active** và khớp đường dẫn webhook.
- **HTTP 401 / Invalid API Key ở WF05–WF06:** Kiểm tra biến `GROQ_API_KEY` trong cấu hình môi trường n8n hoặc Credential `Header Auth` gắn vào node gọi Groq API.
- **HTTP 422 ở WF04:** Dữ liệu đầu vào thiếu các trường bắt buộc (`contractType`, `partyA`, `partyB`, `startDate`).

## 6. Checklist kiểm tra trước khi demo
- [ ] Các workflow `WF04`, `WF05`, `WF06` đang ở trạng thái **Published / Active** trên n8n.
- [ ] Kết nối PostgreSQL và khóa gọi Groq AI hoạt động ổn định, không báo lỗi xác thực.
- [ ] Kiểm thử luồng tạo bản nháp (`WF04`), chuyển sang tóm tắt (`WF05`) và đối chiếu phiên bản (`WF06`) trên giao diện.
