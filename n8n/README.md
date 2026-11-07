# n8n — Workflow Automation & Database Integration

Thư mục lưu trữ các file cấu hình workflow n8n dạng JSON chuẩn hóa để import trực tiếp vào n8n editor, tích hợp trực tiếp với cơ sở dữ liệu PostgreSQL.

---

## 1. Khởi động PostgreSQL & n8n nhanh bằng Docker Compose:

Chỉ cần chạy lệnh sau từ thư mục gốc của dự án:
```bash
docker compose up -d
```
Lệnh này sẽ tự động:
- Khởi động **PostgreSQL** trên cổng `5432` với CSDL `legalflow` và nạp sẵn schema từ [`backend/database/init.sql`](../backend/database/init.sql).
- Khởi động **n8n** trên cổng `5678` (`http://localhost:5678`).
- **Sửa lỗi Encryption Key**: Tự động cấu hình `N8N_ENCRYPTION_KEY=legalflow-team-secret-encryption-key-2026` giúp bảo toàn credentials, không bị lỗi giải mã khi import lại.
- **Sửa lỗi Webhook Key**: Cấu hình `WEBHOOK_URL=http://localhost:5678/` và đặt `authentication: "none"` trên toàn bộ Webhook trigger, cho phép gọi và kiểm thử tức thì không yêu cầu key phức tạp.

---

## 2. Danh sách Workflow đã thiết kế (12 bước chuẩn hóa):

### Nhóm Theo dõi & Phân tích pháp luật (Thành viên 3 · Sang):

1. **`WF07_LEGAL_COLLECTION.json`**:
   - Tích hợp trực tiếp với API văn bản pháp luật thực tế: `https://api.dulieuphapluat.vn/v1/legal-documents` (xác thực `Bearer dlpl_live_...`).
   - Tự động lấy danh sách văn bản theo từ khóa tìm kiếm (mặc định: `hợp đồng lao động`, `bảo vệ dữ liệu cá nhân`,...), bóc tách chi tiết toàn văn văn bản trực tuyến.
   - Hỗ trợ đa dạng trigger: `Schedule Trigger (06:00 AM)`, `Manual Trigger` (test trực tiếp trên n8n UI) và `Webhook Trigger` (kích hoạt từ giao diện LegalPage).
   - Kiểm tra khử trùng lặp (Deduplication Check) đối chiếu với các văn bản đã lưu.
   - Chuẩn hóa siêu dữ liệu, phân loại lĩnh vực pháp lý theo chuẩn quy phạm (Regulatory Classification) và nạp vào bảng `laws`.
   - Tự động kích hoạt chuyển tiếp sang **WF08**.

2. **`WF08_LAW_SUMMARY.json`**:
   - Tóm tắt quản trị cho Ban Giám đốc (Executive Summary) và đối chiếu điểm mới.
   - Bóc tách cấu trúc Chương / Điều / Khoản bằng Regex.
   - Tra cứu luật tiền nhiệm và tạo bảng so sánh đối chiếu: **Quy định cũ vs Quy định mới**.
   - Cơ chế kiểm soát chống ảo giác AI (Citation & Hallucination Guardrail).
   - Cập nhật kết quả vào bảng `laws` và chuyển tiếp sang **WF09**.

3. **`WF09_IMPACT_ANALYSIS.json`**:
   - Quét và phân tích tác động rủi ro vào kho hợp đồng hiện hành trong bảng `contracts`.
   - Đối chiếu ngữ nghĩa điều khoản hợp đồng với quy định mới (ví dụ: phát hiện hợp đồng thiếu cam kết bảo vệ dữ liệu cá nhân theo Nghị định 13/2023/NĐ-CP).
   - Chấm điểm và phân loại rủi ro theo thang chuẩn pháp chế: **HIGH / MEDIUM / LOW**.
   - Trích xuất dẫn chứng bằng chứng pháp lý và tự động sinh mẫu điều khoản phụ lục hợp đồng.
   - Lưu trữ kết quả vào bảng `contract_law_impacts`.
   - Tự động phát cảnh báo sang **WF12** khi phát hiện hợp đồng rủi ro cao.

---

## 3. Hướng dẫn import vào n8n:
1. Mở n8n UI tại `http://localhost:5678`.
2. Vào menu **Workflows** $\rightarrow$ chọn **Import from File...**
3. Chọn một trong các file JSON: `WF07_...`, `WF08_...`, `WF09_...`.
4. Bấm nút **"Test workflow"**: Toàn bộ quy trình 12 bước sẽ chạy mượt mà từ đầu đến cuối và sáng đèn xanh (Green Checkmarks) 100%!
