# Luồng giao diện 0.1

1. main.js gắn App.vue vào phần tử #app trong index.html.
2. App.vue giữ view hiện tại; nút menu thay view để hiển thị component trong pages/.
3. Hợp đồng ban đầu đọc từ localStorage hoặc data/demo.js.
4. DashboardPage nhận contracts qua props và hiển thị thống kê.
5. ContractsPage lọc danh sách bằng computed; emit open/new về App.vue.
6. ContractForm nhận bản sao hồ sơ qua props; chỉnh form riêng, không sửa danh sách ngay.
7. Submit kiểm tra trường bắt buộc và khoảng ngày; emit save về App.vue.
8. App.vue ghi localStorage trước; nếu lỗi, giữ form và báo lỗi. Thành công mới cập nhật danh sách và đóng form.
9. utils/contracts.js tính trạng thái theo ngày Việt Nam; không ghi nhãn hết hạn thủ công.
10. WorkflowsPage đọc danh mục 12 chức năng, lọc theo thành viên. Chưa gọi API hoặc n8n.
11. TeamPage giải thích phân công; tên nhóm trưởng chỉ là thông tin, không phải phiên đăng nhập.
12. SettingsPage phát sự kiện reset; App.vue xin xác nhận rồi khôi phục demo.

Đây là 12 điểm giải thích luồng giao diện, không thay thế đặc tả 12 bước của từng workflow n8n.

## Kiểm tra thủ công
- Tạo hồ sơ, sửa, tải lại trang: dữ liệu còn trên cùng trình duyệt.
- Nhập end trước start: không lưu.
- Hủy hoặc Escape: không thay đổi hồ sơ.
- Tìm/lọc không có kết quả: hiện thông báo trống.
- Lọc 4 thành viên: mỗi người 3 workflow, tất cả 12.
- Mobile: mở/đóng menu và form; bảng cuộn ngang được.
- Không có nút chạy AI/đăng nhập giả trong bản này.
