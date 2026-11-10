# WF04 – CONTRACT DRAFT GENERATION
## Đặc tả nghiệp vụ và kỹ thuật

### 1. Mục tiêu

Tự động tạo bản nháp hợp đồng từ thông tin do người dùng nhập và mẫu hợp đồng đã được quản trị viên phê duyệt.

Hệ thống kiểm tra dữ liệu đầu vào, xác định mẫu phù hợp, điền thông tin, kiểm tra nội dung bắt buộc, tạo tài liệu DOCX và PDF, lưu thông tin vào PostgreSQL và lưu hai tệp trên máy chủ.

Bản nháp sau khi tạo phải có trạng thái chờ người dùng xem xét, không được tự động xem là hợp đồng đã ký hoặc có hiệu lực.

### 2. Phạm vi

**Đầu vào:**
- Loại hợp đồng.
- Thông tin bên A và bên B.
- Người đại diện, chức vụ và thông tin liên hệ (nếu áp dụng).
- Ngày bắt đầu, ngày kết thúc hoặc thời hạn hợp đồng.
- Giá trị hợp đồng và đơn vị tiền tệ (nếu áp dụng).
- Các thông tin, điều khoản bổ sung được phép lựa chọn.
- Người dùng yêu cầu tạo bản nháp.

**Đầu ra:**
- Mã bản nháp duy nhất.
- Nội dung bản nháp.
- Tệp DOCX có thể chỉnh sửa.
- Tệp PDF để xem và chia sẻ.
- Trạng thái tạo tài liệu.
- Thông tin lịch sử tạo bản nháp.

### 3. Nguyên tắc nghiệp vụ

1. Chỉ sử dụng mẫu hợp đồng đã được phê duyệt.
2. Không tự tạo điều khoản pháp lý mới bằng AI.
3. Không tự suy đoán thông tin còn thiếu; phải báo lỗi hoặc đánh dấu trường cần bổ sung.
4. Không tạo tài liệu nếu dữ liệu đầu vào không hợp lệ.
5. Chỉ lưu bản nháp sau khi quá trình tạo tài liệu thành công theo quy tắc giao dịch đã thiết kế.
6. Lưu thông tin bản nháp và đường dẫn DOCX/PDF trong PostgreSQL.
7. Lưu tệp DOCX/PDF trên máy chủ.
8. Ghi nhận người tạo, thời gian tạo và mẫu đã sử dụng.
9. Bản nháp có trạng thái `DRAFT`, chờ người dùng kiểm tra.
10. Việc tạo bản nháp không đồng nghĩa với việc hợp đồng được phê duyệt hoặc ký kết.

### 4. Luồng xử lý n8n dự kiến

| STT | Node / công đoạn | Nhiệm vụ |
|---|---|---|
| 01 | Webhook – Receive Request | Nhận yêu cầu tạo bản nháp từ Backend. |
| 02 | Code – Validate Payload Structure | Kiểm tra cấu trúc JSON và kiểu dữ liệu đầu vào. |
| 03 | Code – Normalize Input | Chuẩn hóa khoảng trắng, chuỗi, ngày tháng và định dạng dữ liệu. |
| 04 | IF – Required Fields Check | Kiểm tra các trường bắt buộc theo loại hợp đồng. |
| 05 | IF – Input Format Check | Kiểm tra định dạng email, số điện thoại, ngày tháng và giá trị tiền. |
| 06 | IF – Business Rules Check | Kiểm tra ngày kết thúc không trước ngày bắt đầu, giá trị không âm và các quy tắc liên quan. |
| 07 | Postgres – Select Template | Truy vấn mẫu hợp đồng đang hoạt động, đã được phê duyệt và phù hợp với loại hợp đồng. |
| 08 | IF – Template Found | Kiểm tra có mẫu phù hợp hay không. |
| 09 | Postgres – Load Template Metadata | Lấy phiên bản mẫu, danh sách placeholder và các trường bắt buộc. |
| 10 | Code – Map Contract Data | Ánh xạ dữ liệu người dùng vào các placeholder của mẫu. |
| 11 | IF – Template Data Check | Kiểm tra placeholder bắt buộc đã được ánh xạ đầy đủ. |
| 12 | HTTP Request – Generate Documents | Gọi Backend tạo DOCX và chuyển đổi PDF. |
| 13 | IF – Document Generation Check | Kiểm tra Backend trả về trạng thái thành công và đủ hai tệp. |
| 14 | Postgres – Save Draft Metadata | Lưu mã bản nháp, người tạo, mẫu, trạng thái và đường dẫn hai tệp. |
| 15 | HTTP Request – Return Result | Trả kết quả tạo bản nháp về Backend gọi ban đầu. |

### 5. Xử lý lỗi

- Dữ liệu sai cấu trúc: trả lỗi `400 BAD_REQUEST`.
- Thiếu trường bắt buộc: trả lỗi `422 VALIDATION_ERROR`.
- Không tìm thấy mẫu phù hợp: trả lỗi `404 TEMPLATE_NOT_FOUND`.
- Placeholder chưa được ánh xạ: dừng tạo tài liệu và trả lỗi chi tiết.
- Backend tạo DOCX/PDF thất bại: không ghi nhận bản nháp hoàn tất; ghi log lỗi và thực hiện dọn tệp tạm nếu cần.
- Lưu PostgreSQL thất bại: không trả trạng thái thành công; cần cơ chế xử lý tệp đã tạo nhưng chưa lưu metadata.
- Lỗi hệ thống: ghi log, trả mã lỗi phù hợp và không để lộ thông tin nội bộ.

### 6. Dữ liệu lưu trữ dự kiến

**Bảng `contract_drafts`:**
- `id`: ID bản nháp.
- `draft_code`: Mã bản nháp.
- `contract_type`: Loại hợp đồng.
- `template_id`: Mẫu đã sử dụng.
- `template_version`: Phiên bản mẫu.
- `created_by`: Người tạo.
- `status`: Trạng thái bản nháp.
- `docx_path`: Đường dẫn tệp DOCX.
- `pdf_path`: Đường dẫn tệp PDF.
- `created_at`: Thời gian tạo.
- `updated_at`: Thời gian cập nhật.

Thông tin bên A, bên B, thời hạn, giá trị và dữ liệu hợp đồng chi tiết có thể lưu ở các bảng liên quan hoặc trường JSON tùy thiết kế database chung của nhóm. Không tự tạo schema trùng lặp nếu nhóm đã có bảng hợp đồng.

### 7. Trách nhiệm của các thành phần

**Frontend**
- Cung cấp biểu mẫu nhập dữ liệu.
- Hiển thị lỗi kiểm tra.
- Hiển thị trạng thái tạo bản nháp.
- Cho phép xem hoặc tải DOCX/PDF theo quyền truy cập.

**Backend**
- Xác thực người dùng và quyền tạo bản nháp.
- Cung cấp API gọi WF04.
- Quản lý mẫu hợp đồng và phiên bản mẫu.
- Tạo DOCX, chuyển DOCX sang PDF.
- Lưu file và quản lý metadata.
- Kiểm soát quyền truy cập file.

**n8n**
- Điều phối các bước kiểm tra và xử lý.
- Truy vấn dữ liệu mẫu theo kết nối được cấp.
- Gọi dịch vụ Backend tạo tài liệu.
- Điều phối kết quả thành công hoặc thất bại.

**PostgreSQL**
- Lưu thông tin mẫu và bản nháp.
- Lưu metadata, trạng thái và lịch sử liên quan.

### 8. Điều kiện nghiệm thu

1. Tạo được bản nháp từ dữ liệu hợp lệ.
2. Từ chối dữ liệu thiếu hoặc sai định dạng.
3. Không tạo bản nháp khi không có mẫu phù hợp.
4. Không để placeholder bắt buộc bị bỏ trống trong tài liệu.
5. Tạo được cả DOCX và PDF.
6. Mở được hai tệp sau khi tải xuống.
7. Metadata và đường dẫn tệp được lưu trong PostgreSQL.
8. Có thể truy xuất bản nháp theo mã.
9. Ghi nhận đúng người tạo và thời gian tạo.
10. Lỗi tạo tài liệu không bị báo thành công giả.
11. Người dùng không có quyền không thể tải tài liệu.
12. Nội dung tạo ra phải dựa trên mẫu đã được phê duyệt.

### 9. Những điểm cần nhóm thống nhất trước khi triển khai

- Cấu trúc bảng hợp đồng, mẫu và bản nháp dùng chung.
- Cách quản lý phiên bản mẫu hợp đồng.
- Định dạng placeholder trong mẫu DOCX.
- Thư viện Backend dùng để tạo DOCX.
- Cách cài LibreOffice trong môi trường triển khai để chuyển PDF.
- Thư mục lưu file và quy tắc đặt tên.
- API giữa n8n và Backend.
- Cơ chế xử lý lỗi khi file đã tạo nhưng metadata chưa lưu được.

**Lưu ý:** Số thứ tự 15 là các công đoạn logic dự kiến, không phải cam kết rằng tất cả đều tương ứng với 15 node vật lý độc lập. Khi triển khai phải kiểm tra node và nhánh thực tế trong n8n.
