# n8n — Workflow Automation

Thư mục lưu trữ các file cấu hình workflow n8n dạng JSON chuẩn hóa để import trực tiếp vào n8n editor.

## Danh sách Workflow đã thiết kế (12 bước chuẩn hóa):

### Nhóm Theo dõi & Phân tích pháp luật (Thành viên 3 · Sang):
1. **`WF07_LEGAL_COLLECTION.json`**: Tiếp nhận và thu thập thông tin văn bản pháp luật từ Cổng TTĐT Chính phủ / Thư viện pháp luật (Schedule Trigger 06:00 AM $\rightarrow$ Lọc trùng $\rightarrow$ Tải PDF/DOCX $\rightarrow$ Bóc tách text $\rightarrow$ LLM phân loại lĩnh vực $\rightarrow$ Lưu Postgres $\rightarrow$ Gọi WF08).
2. **`WF08_LAW_SUMMARY.json`**: Tóm tắt quản trị và đối chiếu điểm mới của văn bản luật (Regex tách điều khoản $\rightarrow$ Tìm luật tiền nhiệm $\rightarrow$ LLM Executive Summary $\rightarrow$ LLM phân tích điểm mới $\rightarrow$ Chống ảo giác $\rightarrow$ Cập nhật Postgres $\rightarrow$ Gọi WF09).
3. **`WF09_IMPACT_ANALYSIS.json`**: Quét và phân tích tác động vào kho hợp đồng hiện hành (Lọc hợp đồng theo lĩnh vực $\rightarrow$ Đối chiếu điều khoản $\rightarrow$ Chấm điểm rủi ro HIGH/MEDIUM/LOW $\rightarrow$ Sinh khuyến nghị sửa đổi $\rightarrow$ Lưu CSDL $\rightarrow$ Bắn cảnh báo sang WF12).

## Hướng dẫn import vào n8n:
1. Mở n8n UI (mặc định tại `http://localhost:5678`).
2. Vào menu **Workflows** $\rightarrow$ chọn **Import from File...**
3. Chọn một trong các file JSON trong thư mục này.
4. Cấu hình biến môi trường `LLM_API_KEY` và kết nối PostgreSQL tương ứng.
*Lưu ý:* Tuyệt đối không commit credential hoặc khóa API thật vào kho mã nguồn Git.
