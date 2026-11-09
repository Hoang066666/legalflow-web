# WF01 — Bước 1: chọn file và xem thông tin

Tác giả phụ trách: Cao Văn Đạt — 24IT326.

## Phạm vi commit này

Thêm mục “Tiếp nhận tài liệu” và trang chọn một file. Hiển thị tên, dung lượng,
phần mở rộng và MIME do trình duyệt cung cấp. Có nút bỏ chọn.
Chưa đọc văn bản, chưa upload, chưa lưu localStorage và chưa gọi backend/n8n/AI.
Đây là bước đầu của WF01, không phải workflow 12 bước đã hoàn thành.

## Ba file liên quan

- `frontend/src/pages/DocumentUploadPage.vue`: giao diện và xử lý chọn file.
- `frontend/src/App.vue`: import trang, thêm menu, hiển thị trang khi chọn menu.
- `docs/WF01_STEP01.md`: giải thích và kiểm tra thủ công.

## Luồng xử lý và từng khái niệm

1. Người dùng bấm input `type="file"`: trình duyệt mở hộp chọn trên máy.
2. `@change="selectFile"`: khi lựa chọn thay đổi, Vue gọi hàm selectFile.
3. `event.target.files?.[0]`: lấy File đầu tiên, có thể không tồn tại nếu hủy.
4. `selectedFile` là ref: thay đổi `.value` làm giao diện Vue cập nhật.
5. Template tự mở ref nên dùng `selectedFile.name`, không cần `.value`.
6. `File.name`, `size`, `type` là metadata, không phải nội dung văn bản.
7. `formatSize` đổi byte thành B/KB/MB cho người đọc.
8. `extension` lấy phần sau dấu chấm cuối; không xác thực nội dung thật.
9. `accept` lọc gợi ý trong hộp chọn; chưa phải biện pháp xác thực.
10. `v-if` chỉ hiển thị thông tin khi đã chọn file; nội dung được nội suy an toàn.
11. `clearFile` xóa state và input để chọn lại cùng file được.
12. App dùng `v-show` giữ trang được mount khi đổi menu; file được chọn
    vẫn còn trong bộ nhớ khi quay lại. Tải lại trình duyệt sẽ bỏ lựa chọn.

Các mục trên giải thích code bước 1, không phải 12 node của workflow n8n.

## Kiểm tra trên máy

Chạy từ thư mục gốc repo:

```bash
npm --prefix frontend ci
npm --prefix frontend run build
npm --prefix frontend run dev
```

Mở http://127.0.0.1:5173, chọn “Tiếp nhận tài liệu”.

| Thao tác | Kết quả cần thấy |
| --- | --- |
| Mở trang | Chưa chọn tài liệu nào |
| Chọn file TXT | Đúng tên và dung lượng file |
| Chọn file khác | Metadata thay thế file cũ |
| Bấm bỏ chọn rồi chọn lại file cũ | Hiển thị bình thường |
| Hủy hộp chọn | Không mất lựa chọn đang có nếu trình duyệt phát change rỗng |
| Đổi sang menu khác rồi quay lại | Vẫn thấy file đang chọn |
| Tải lại trang | Lựa chọn bị xóa vì không lưu file |
| Xem trang luật, tuân thủ, thời hạn, báo cáo | Các mục cũ vẫn mở được |

Không diễn giải “đã chọn” thành “đã upload”. File rỗng hoặc sai định dạng
chưa bị từ chối ở bước này; sẽ bổ sung validation trong commit kế tiếp.

## Kiểm tra và đẩy Git

```bash
git diff --check
git diff --stat
git diff -- frontend/src/App.vue
git add frontend/src/App.vue frontend/src/pages/DocumentUploadPage.vue docs/WF01_STEP01.md
git diff --cached --stat
git commit -m "feat(wf01): add document file selection and metadata"
git push -u origin feature/dat-wf01-upload
```

Chỉ commit sau khi build và các thao tác thủ công đạt. Không cần tạo commit rỗng
hay sửa ngày commit để có lịch sử hằng ngày. Bước kế tiếp: kiểm tra loại file,
dung lượng, trạng thái lỗi trước khi đọc nội dung.
