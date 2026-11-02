# LegalFlow Team

Giao diện nền 0.1 cho đồ án quản lý hợp đồng của nhóm 4 thành viên. Vue 3 + Vite, chưa có backend, CSDL, đăng nhập, AI hoặc n8n. Các con số hợp đồng là dữ liệu demo trên trình duyệt; 12 workflow là kế hoạch, không phải chức năng đã chạy.

## Chạy trên Ubuntu
Cần Node.js 22 LTS hoặc phiên bản phù hợp với Vite 6, npm và Git.

```bash
cd frontend
npm ci
npm run dev
```
Mở http://localhost:5173. Dừng bằng Ctrl+C.

```bash
npm run build
```
Build thành công tạo thư mục frontend/dist (không commit).

## Có thể thử ngay
- Điều hướng Tổng quan, Hợp đồng, Chức năng & workflow, Thành viên, Cài đặt.
- Tạo/sửa hợp đồng demo, tìm theo tên/đối tác/loại, lọc giai đoạn.
- Kiểm tra khoảng ngày và tự tính trạng thái lịch theo ngày Việt Nam.
- localStorage giữ hồ sơ sau khi tải lại trên cùng trình duyệt/cổng. Đây không phải lưu CSDL hoặc chia sẻ dữ liệu với thành viên khác.
- Lọc workflow theo thành viên, xem phạm vi kế hoạch.
- Khôi phục bộ demo trong Cài đặt (có xác nhận).

## Cấu trúc
- frontend/src/App.vue: khung ứng dụng, điều hướng, quản lý dữ liệu demo.
- frontend/src/pages/: mỗi màn hình một file Vue.
- frontend/src/components/: form hợp đồng và badge dùng lại.
- frontend/src/data/: dữ liệu mẫu và danh mục phân công 12 workflow.
- frontend/src/utils/contracts.js: ngày Việt Nam và trạng thái lịch.
- frontend/src/style.css: giao diện và responsive.
- backend/, n8n/: tài liệu giữ chỗ cho các giai đoạn sau.
- docs/: cách đóng góp và luồng giao diện.

## Phân công
| Thành viên | Workflow |
|---|---|
| Đạt — nhóm trưởng | WF01 Xử lý tài liệu; WF02 Tách điều khoản; WF03 Rà soát rủi ro |
| Thành viên 2 | WF04 Soạn nháp; WF05 Tóm tắt/phân loại/nhãn; WF06 So sánh phiên bản |
| Thành viên 3 | WF07 Thu thập luật; WF08 Tóm tắt/đối chiếu luật; WF09 Phân tích tác động |
| Thành viên 4 | WF10 Checklist; WF11 Thời hạn/nghĩa vụ; WF12 Cảnh báo/báo cáo |

Tên thành viên 2–4 đang là nhãn giữ chỗ. Đổi tại frontend/src/data/workflows.js.
MAIN là điều phối chung, chưa triển khai và không tính trong 12 workflow.
Đặc tả 12 bước cho từng workflow sẽ làm riêng ở giai đoạn chức năng.

Xem docs/CONTRIBUTING.md trước khi làm việc nhóm.
