# WF07: Thu thập văn bản pháp luật

- **Phụ trách:** Thành viên 3
- **Giao diện:** `frontend/src/pages/LegalPage.vue`
- **API và lưu trữ:** `backend/server.js` + PostgreSQL
- **Workflow tùy chọn:** `n8n/WF07_LEGAL_COLLECTION.json`

## Mục tiêu

WF07 tìm kiếm văn bản trên API `dulieuphapluat.vn`, cho người dùng chọn văn bản cần lưu, tải chi tiết nếu cần, rồi lưu văn bản đã chọn vào PostgreSQL. Không tạo dữ liệu luật mẫu, không tự chọn văn bản thay người dùng, và không dùng `localStorage` làm nguồn lưu trữ.

Tìm kiếm chỉ đọc dữ liệu từ nhà cung cấp. Bản ghi chỉ được tạo sau thao tác **Thu thập & Nạp vào kho**. Văn bản đã tồn tại được đánh dấu trong kết quả và không thể nạp lại từ giao diện.

## Luồng của giao diện

1. `GET /api/laws` tải danh sách bản ghi đang lưu trong PostgreSQL.
2. `GET /api/legal-documents?q=...&per_page=...` yêu cầu backend tìm kiếm trên API nhà cung cấp.
3. Backend giữ `LEGAL_API_TOKEN` ở phía máy chủ, chuẩn hóa kết quả và đánh dấu `isStored` bằng cách đối chiếu `code` với PostgreSQL.
4. Khi người dùng chọn một kết quả chưa lưu, giao diện gửi `POST /n8n-webhook/wf07-legal-collection` với `{ "apiDocId": "..." }`.
5. Vite chuyển tiếp same-origin request đến webhook n8n `/webhook/wf07-legal-collection`.
6. WF07 kiểm tra input, gọi backend lấy chi tiết API, kiểm tra trùng rồi dùng Tavily Extract lấy nội dung từ URL nguồn của văn bản (hoặc tìm nguồn khớp nếu API không cung cấp URL).
7. WF07 trả trạng thái `SUCCESS` hoặc `ALREADY_STORED`; giao diện tải lại danh sách từ PostgreSQL. Cập nhật/xóa bản ghi vẫn dùng `PUT /api/laws/:id` và `DELETE /api/laws/:id`.

Các endpoint API trả lỗi rõ ràng nếu thiếu token, nhà cung cấp từ chối xác thực, PostgreSQL lỗi hoặc văn bản đã tồn tại. Không có dữ liệu dự phòng giả lập.

## API nhà cung cấp

- Base URL mặc định: `https://api.dulieuphapluat.vn/v1`
- Tìm kiếm: `GET /legal-documents?q=<từ khóa>&per_page=<số lượng>`
- Chi tiết: `GET /legal-documents/:id`
- Xác thực: `Authorization: Bearer <LEGAL_API_TOKEN>`

Đặt token mới trong biến môi trường backend `LEGAL_API_TOKEN`. Không lưu token trong frontend, file workflow, tài liệu, hoặc Git. Token từng được chia sẻ cần được thu hồi/đổi; không tái sử dụng token đó.

Các thuộc tính được chuẩn hóa khi API cung cấp gồm `id`, `code`, `name/title`, `agency`, `field`, `status`, `issued_date`, `effective_date`, `source_url`, `summary` và nội dung chi tiết. Trường nội dung API có thể chỉ là `content_preview` ngắn; WF07 giữ nguyên payload để tham khảo và lưu nội dung Tavily vào `laws.content` để WF08 có thể đọc sau.

## Tavily research trong WF07

- Nếu API có URL văn bản cụ thể hợp lệ, backend gửi URL đó trực tiếp đến Tavily Extract; nếu không có URL phù hợp, Search tìm trang khớp số hiệu/tên văn bản.
- Extract lấy nội dung trang (không yêu cầu Tavily tóm tắt hoặc chọn đoạn theo query). Khi Extract không trả nội dung, WF07 dùng raw content Tavily Search nếu có; nội dung được làm sạch cơ bản và giới hạn tối đa khoảng 5.000 từ.
- Nội dung được lưu trong cả `laws.content` (nguồn đầu vào mà WF08 hiện đọc) và `laws.research_content`; `research_sources` giữ URL nguồn, `content_status` đánh dấu `TAVILY_EXTRACTED`. Preview ban đầu của API còn trong `api_payload`.
- Tab WF07 có nút **Lấy nội dung trang bằng Tavily** để cập nhật bản ghi đã lưu; thao tác này tạo request Tavily mới và thay nội dung nguồn hiện tại trong database.
- Bản ghi trùng được bỏ qua trước khi gọi Tavily. Nếu không có URL phù hợp hoặc Tavily không trích xuất được nội dung, WF07 báo lỗi và không giả thành công.
- Cấu hình `TAVILY_API_KEY` trong `.env` ở thư mục gốc; backend nhận key qua Docker Compose. Không đặt key trong giao diện, JSON workflow hoặc Git. Sau khi thêm/cập nhật key, chạy `docker compose up -d --force-recreate backend`.

## PostgreSQL

`laws` là nguồn dữ liệu bền vững cho giao diện. `content` giữ tối đa 5.000 từ trích xuất từ Tavily để dùng làm nguồn cho WF08; `research_content` và `research_sources` lưu kết quả/trang nguồn để hiển thị. Preview API vẫn nằm trong `api_payload`; các trường WF08/WF09 không bị thay đổi. `code` có ràng buộc duy nhất để ngăn lưu trùng.

## n8n

Webhook n8n là bước bắt buộc cho thao tác thu thập từ giao diện. WF07 chỉ nhận một `apiDocId` đã được người dùng chọn, tải chi tiết, bỏ qua trùng, gọi endpoint research của backend (Tavily) và ghi PostgreSQL qua backend `http://backend:3001` trong Docker Compose. Không có trigger schedule/bulk để tự nạp nhiều kết quả và không cấu hình credential nhà cung cấp trong n8n.

Gọi webhook bằng `POST /webhook/wf07-legal-collection` với JSON `{"apiDocId":"<ID văn bản đã chọn>"}`. Nếu không tìm thấy URL phù hợp hoặc Tavily không trích xuất được nội dung thì workflow báo lỗi. Các endpoint nội bộ `backend:3001` chỉ phù hợp với Docker Compose; cần cập nhật URL và kiểm tra lại khi triển khai ở môi trường khác. Hosting phải reverse-proxy `/n8n-webhook/*` tới n8n `/webhook/*`.

WF07 không gọi WF08; phần WF08/WF09 nằm ngoài phạm vi thay đổi này.

## Vận hành và triển khai

- Tạo `.env` từ `.env.example`, dùng PostgreSQL bền vững và thiết lập token đã xoay vòng.
- Chạy `docker compose up -d --build`; frontend dev server dùng Vite proxy, còn hosting cần reverse proxy `/api/*` về backend.
- Bảo vệ API ghi/xóa bằng xác thực và phân quyền trước khi mở ra Internet. Hiện backend chưa triển khai xác thực người dùng.
- Không xóa volume PostgreSQL trong quá trình cập nhật; `init.sql` chỉ chạy tự động lần đầu khởi tạo volume.
