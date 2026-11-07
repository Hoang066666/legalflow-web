# n8n — Workflow Automation

Thư mục lưu trữ các file cấu hình workflow n8n dạng JSON chuẩn hóa để import trực tiếp vào n8n editor.

## Danh sách Workflow đã thiết kế (12 bước chuẩn hóa):

### Nhóm Theo dõi & Phân tích pháp luật (Thành viên 3 · Sang):
1. **`WF07_LEGAL_COLLECTION.json`**: Tiếp nhận và thu thập thông tin văn bản pháp luật từ Cổng TTĐT Chính phủ / Thư viện pháp luật (Schedule Trigger 06:00 AM $\rightarrow$ Lọc trùng $\rightarrow$ Tải PDF/DOCX $\rightarrow$ Bóc tách text $\rightarrow$ LLM phân loại lĩnh vực $\rightarrow$ Lưu Postgres $\rightarrow$ Gọi WF08).
2. **`WF08_LAW_SUMMARY.json`**: Tóm tắt quản trị và đối chiếu điểm mới của văn bản luật (Regex tách điều khoản $\rightarrow$ Tìm luật tiền nhiệm $\rightarrow$ LLM Executive Summary $\rightarrow$ LLM phân tích điểm mới $\rightarrow$ Chống ảo giác $\rightarrow$ Cập nhật Postgres $\rightarrow$ Gọi WF09).
3. **`WF09_IMPACT_ANALYSIS.json`**: Quét và phân tích tác động vào kho hợp đồng hiện hành (Lọc hợp đồng theo lĩnh vực $\rightarrow$ Đối chiếu điều khoản $\rightarrow$ Chấm điểm rủi ro HIGH/MEDIUM/LOW $\rightarrow$ Sinh khuyến nghị sửa đổi $\rightarrow$ Lưu CSDL $\rightarrow$ Bắn cảnh báo sang WF12).

### Nhóm Quản lý tuân thủ & Thời hạn hợp đồng (Thành viên 4 · Hoàng):
1. **`WF11_DEADLINES_TRACKING.json`**: Theo dõi thời hạn hợp đồng và nghĩa vụ (Schedule Trigger 07:00 AM $\rightarrow$ Lấy hợp đồng đang chạy $\rightarrow$ RegEx bóc tách mốc hạn $\rightarrow$ LLM phân loại 5 nhóm nghĩa vụ $\rightarrow$ Chuẩn hóa ngày ISO $\rightarrow$ LLM xác định bên chịu trách nhiệm $\rightarrow$ Bóc tách số tiền & căn cứ điều khoản $\rightarrow$ Tính đếm ngược ngày giờ VN UTC+7 $\rightarrow$ Đánh giá rủi ro phạt vi phạm 8% theo WF10 $\rightarrow$ Lưu Postgres $\rightarrow$ IF lọc mốc khẩn $\rightarrow$ Bắn cảnh báo sang WF12).
2. **`WF12_ALERTS_REPORTING.json`**: Tổng hợp cảnh báo rủi ro và xuất báo cáo điều hành (Webhook Trigger $\rightarrow$ Postgres truy vấn sự kiện vi phạm WF10 & quá hạn WF11 $\rightarrow$ Chuẩn hóa Alert Entity $\rightarrow$ Phân loại 3 cấp độ Critical/Warning/Info $\rightarrow$ Định lượng rủi ro tài chính $\rightarrow$ LLM đối chiếu căn cứ pháp lý $\rightarrow$ LLM sinh giải pháp khắc phục $\rightarrow$ Phân công phòng ban $\rightarrow$ Tính điểm sức khỏe danh mục Portfolio Health Score $\rightarrow$ Lưu Postgres $\rightarrow$ LLM biên soạn Executive Dossier $\rightarrow$ Xuất bản lên UI).

## Hướng dẫn import vào n8n:
1. Mở n8n UI (mặc định tại `http://localhost:5678`).
2. Vào menu **Workflows** $\rightarrow$ chọn **Import from File...**
3. Chọn một trong các file JSON trong thư mục này.
4. Cấu hình biến môi trường `LLM_API_KEY` và kết nối PostgreSQL tương ứng.
*Lưu ý:* Tuyệt đối không commit credential hoặc khóa API thật vào kho mã nguồn Git.
