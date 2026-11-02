# Làm việc nhóm từng bước

## Nhóm trưởng
1. Mời thành viên: GitHub repo → Settings → Collaborators → Add people. Mỗi người chấp nhận lời mời.
2. Đưa giao diện nền lên main để cả nhóm có cùng điểm bắt đầu.
3. Mỗi thay đổi sau bản nền dùng nhánh riêng và Pull Request. Bật bảo vệ main nếu tài khoản/gói GitHub hỗ trợ.

## Thành viên bắt đầu
```bash
git clone https://github.com/Dat-06/legalflow-team.git
cd legalflow-team
git switch -c feature/member2-wf04
cd frontend
npm ci
npm run dev
```
- git clone: tải repo và lịch sử về máy.
- git switch -c: tạo nhánh riêng để làm chức năng.
- npm ci: cài đúng phiên bản trong package-lock.json.
- npm run dev: chạy giao diện, giữ Terminal này mở.

## Cập nhật trước khi làm
Commit công việc đang làm trước khi chuyển nhánh; nếu Git chặn vì file chưa lưu, xử lý thay đổi đó, không dùng reset --hard.
```bash
git switch main
git pull --ff-only origin main
git switch feature/member2-wf04
git merge main
```
Nếu xung đột, đọc và giải quyết cùng nhóm trưởng.

## Nộp thay đổi
```bash
cd frontend
npm run build
cd ..
git status
git add frontend/src/pages frontend/src/components
git commit -m "feat: add contract drafting form"
git push -u origin feature/member2-wf04
```
Chọn đúng file đã sửa khi git add. Tạo Pull Request từ nhánh đó vào main.
Mô tả PR: đã thay đổi gì, cách chạy thử, ảnh giao diện và giới hạn còn lại.
Nhóm trưởng review rồi merge; không force push main.

## Nguyên tắc
- Một lần làm một chức năng; không nhập lại cả dự án cũ.
- Chưa có API thì ghi rõ dữ liệu demo, không hiển thị AI thành công giả.
- Không thêm node chỉ để đủ 12: đặc tả rõ công việc từng bước.
- Thống nhất API/data trước khi tích hợp workflow.
- Đọc code liên quan và giải thích đầu vào → xử lý → đầu ra trước khi merge.
- Không commit node_modules, dist, .env, token hoặc tài liệu cá nhân.
