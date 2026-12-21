# LegalFlow Team

LegalFlow là đồ án nhóm 4 thành viên, hỗ trợ tiếp nhận, quản lý và rà soát hợp đồng. Dự án sử dụng Vue 3 + Vite cho giao diện, Express cho API, PostgreSQL để lưu dữ liệu và n8n để chạy các workflow tự động.

Hướng dẫn CD2, Docker Hub, GitHub Secrets và lệnh demo: [docs/CD2_DEPLOYMENT.md](docs/CD2_DEPLOYMENT.md).

## Demo nhanh: WF01 — Tiếp nhận và lưu hợp đồng

1. Mở **Tiếp nhận tài liệu**, chọn một hợp đồng mẫu `.txt` rồi bấm **Đọc nội dung TXT**.
2. Kiểm tra phần xem trước: văn bản được đánh số dòng và giữ nguyên các dòng trống.
3. Nhập tiêu đề, đối tác và loại hợp đồng. Bấm **Lưu hợp đồng** rồi sao chép mã được trả về.
4. Tải lại trang, vào lại **Tiếp nhận tài liệu**, dán mã và bấm **Mở theo mã**. Nội dung sẽ được đọc lại từ PostgreSQL mà không cần chọn lại file.

## Bảo mật, Xác thực & Phân quyền (RBAC)

- Hệ thống yêu cầu đăng nhập thực tế (lưu phiên trong bảng `users` và `user_sessions` của PostgreSQL) và bảo vệ toàn bộ API ghi/sửa/xóa cũng như cổng kích hoạt workflow n8n (`POST /api/workflows/:code/execute`).
- API xác thực cho giao diện: `POST /api/auth/register` tạo tài khoản vai trò `viewer`; `POST /api/auth/login` nhận username/email và mật khẩu, trả token Bearer cùng thông tin người dùng; `GET /api/auth/me` xác minh phiên; `POST /api/auth/logout` thu hồi phiên. Mật khẩu được băm scrypt, token chỉ lưu dạng băm trong PostgreSQL và phiên hết hạn sau 7 ngày.
- Đăng nhập được giới hạn 10 lần / 15 phút và đăng ký 5 lần / giờ theo IP; bộ đếm lưu trong PostgreSQL để dùng được qua lần khởi động lại và nhiều bản sao Backend. Tên đăng nhập/email đã tồn tại trả HTTP 409; payload sai trả lỗi 4xx có mã lỗi.
- Hosting cùng tên miền chỉ cần chuyển tiếp `/api/*` tới Backend. Khai báo `CORS_ALLOWED_ORIGINS` gồm origin giao diện thực tế (kể cả khi cùng tên miền), phân tách bằng dấu phẩy (ví dụ `https://app.example.com`); không dùng `*`. Giá trị mẫu chỉ dành cho localhost. Đặt `TRUST_PROXY` theo đúng số proxy tin cậy của nhà cung cấp hosting.
- Trước khi triển khai, đặt `NODE_ENV=production`, `DEFAULT_ADMIN_PASSWORD` dài ít nhất 12 ký tự và origin web trong `CORS_ALLOWED_ORIGINS`. Khi khởi tạo cơ sở dữ liệu production mới, Backend chỉ tạo tài khoản admin ban đầu, không tạo tài khoản demo; thiếu mật khẩu admin sẽ khiến Backend báo lỗi thay vì dùng mật khẩu mặc định. Không để lộ mật khẩu này hoặc token trong mã nguồn.
- Các vai trò được hỗ trợ:
  - `admin` (Quản trị viên): Toàn quyền quản lý hợp đồng, quy trình, tài khoản người dùng (`SettingsPage`) và sao lưu/phục hồi CSDL (`/api/admin/backup`, `/api/admin/restore`).
  - `legal` (Pháp chế): Tạo/sửa/xóa hợp đồng, điều khoản, phiên bản, văn bản pháp luật, đánh giá tuân thủ.
  - `finance` (Kế toán / Nghiệp vụ): Quản lý thời hạn nghĩa vụ, hồ sơ kê khai bắt buộc, xử lý cảnh báo và kích hoạt kiểm tra định kỳ.
  - `viewer` (Xem / Tra cứu): Chỉ xem dữ liệu, không có quyền ghi/sửa/xóa.
- Các tài khoản mẫu chỉ được tạo ở môi trường phát triển (`NODE_ENV` khác `production`):
  - `admin` / `Admin@123456` (`admin`)
  - `phapche` / `Legal@123456` (`legal`)
  - `ketoan` / `Finance@123456` (`finance`)
  - `viewer` / `Viewer@123456` (`viewer`)

## Chạy trên máy local

**Yêu cầu:** Node.js 22, npm và Docker Compose.

1. Tạo file cấu hình từ mẫu nếu chưa có `.env`:

   ```bash
   cp -n .env.example .env
   ```

   Mở `.env`, đặt `POSTGRES_PASSWORD`, `INTERNAL_API_SECRET`, `N8N_WEBHOOK_SECRET` và `N8N_ENCRYPTION_KEY` bảo mật. Không commit `.env` hoặc đưa khóa API lên Frontend.

2. Từ thư mục gốc, khởi động PostgreSQL, API và n8n:

   ```bash
   docker compose up -d --build
   docker compose ps
   ```

3. Mở terminal khác và chạy giao diện:

   ```bash
   cd frontend
   npm ci
   npm run dev
   ```

Mở [LegalFlow](http://localhost:5173) và [n8n](http://localhost:5678). Khi chạy ở chế độ phát triển, Vite chuyển `/api/*` đến Backend ở cổng `3001`. Trong môi trường Docker/Nginx, các route `/n8n-webhook/*` và `/api-n8n/*` được bảo vệ bằng `auth_request /_auth_verify` thông qua Backend và UI luôn gọi n8n gián tiếp qua Backend Gateway (`/api/workflows/:code/execute`) kèm phân quyền RBAC & ghi lịch sử vào `workflow_runs`.

## Cấu trúc dự án

Thanh điều hướng được chia theo 4 nhóm nghiệp vụ. Dashboard hiển thị các điểm cần xử lý của từng luồng dựa trên bản ghi đã lưu; bộ theo dõi trong Không gian Hợp đồng và Tiếp nhận tài liệu giúp chuyển thẳng tới bước kế tiếp. Trung tâm quy trình cung cấp biểu mẫu theo nghiệp vụ cho WF01–WF12 và WF14, tự tạo payload gửi qua Backend Gateway, đồng thời giữ chế độ JSON nâng cao. Các chỉ báo dữ liệu không thay thế trạng thái chạy thực tế trong Trung tâm quy trình.

| Đường dẫn | Nội dung |
| --- | --- |
| `frontend/src/App.vue` | Khung điều hướng chính, xác thực phiên, đồng bộ trực tuyến/ngoại tuyến |
| `frontend/src/pages/DashboardPage.vue` | Dashboard KPI truy vấn trực tiếp từ `/api/dashboard/summary` |
| `frontend/src/pages/WorkflowsPage.vue` | Trung tâm quy trình nghiệp vụ (WF01–WF12 & WF14) kèm trạng thái & lịch sử `workflow_runs` |
| `frontend/src/pages/ContractWorkspacePage.vue` | Không gian quản lý hợp đồng thống nhất 13 phân hệ cho từng hợp đồng |
| `frontend/src/pages/` | Các phân hệ chuyên sâu (Upload, Hợp đồng, Studio, Pháp luật, Tuân thủ, Thời hạn, Kê khai, Cảnh báo, Cài đặt) |
| `backend/server.js` & `backend/src/routes/` | Express API theo module (`auth`, `contracts`, `studio`, `laws`, `compliance`, `workflows`), DB auto-migration & Backup/Restore |
| `backend/database/init.sql` | Script SQL đồng bộ đủ 18 bảng và dữ liệu nền khi triển khai mới |
| `n8n/` | Các file JSON định nghĩa workflow WF01–WF12 & WF14 (WF13 chưa gán) |
| `docs/` | Đặc tả workflow và hướng dẫn đóng góp |

## Theo dõi pháp luật: WF07–WF09

| Workflow | Chức năng |
| --- | --- |
| WF07 | Tìm kiếm, chuẩn hóa và lưu văn bản pháp luật được chọn |
| WF08 | Tóm tắt theo yêu cầu bằng GroqCloud và kiểm tra trích dẫn từ nguồn |
| WF09 | Phân tích ảnh hưởng của thay đổi pháp luật đến hợp đồng đã lưu |

### WF07 — Thu thập văn bản

Trang pháp luật tải dữ liệu đã lưu từ PostgreSQL qua `GET /api/laws`. Danh sách này hoạt động mà không cần khóa nhà cung cấp và không dùng dữ liệu giả khi API gặp lỗi.

Để tìm kiếm và thu thập văn bản mới, đặt `LEGAL_API_TOKEN` và `TAVILY_API_KEY` trong `.env` ở thư mục gốc. WF07 tìm qua API dữ liệu pháp luật (`https://api.dulieuphapluat.vn/v1/legal-documents`). Chỉ khi người dùng chọn một văn bản để thu thập, hệ thống mới gửi mã văn bản đến webhook n8n đang hoạt động.

Sau khi kiểm tra trùng lặp, n8n yêu cầu backend dùng Tavily Extract để lấy nội dung; nếu không có văn bản, backend thử dùng nội dung thô từ Tavily Search. WF07 lưu tối đa 5.000 từ vào `laws.content`, giữ bản xem trước gốc trong `api_payload` và lưu riêng URL nguồn. Nội dung Tavily thu thập được có thể chưa đầy đủ và cần đối chiếu với nguồn. WF07 không tự kích hoạt WF08.

WF09 posts each saved law ID to the n8n webhook. The workflow loads active contracts from `GET /api/wf09/scan-context`, screens contract content, then persists per-contract results and audit data through `POST /api/wf09/impact-results`. These heuristic results are preliminary and require legal review. WF12 alert delivery is not connected.

If WF07 reports a missing `LEGAL_API_TOKEN` or `TAVILY_API_KEY`, configure the appropriate credential in the root `.env` and recreate the backend with `docker compose up -d --force-recreate backend`. Never reuse a token shared previously or paste credentials into chat. If Tavily or the legal provider returns an authentication/quota error, verify the key and available plan credits before retrying. WF07 does not automatically retry billable requests. A timeout does not establish whether a provider counted or completed the request, so avoid repeated submissions. The database-backed law list works without provider keys; WF07 collection needs both keys. The API intentionally does not fall back to demo laws.

```bash
docker compose up -d --force-recreate backend
```

Nếu nhà cung cấp báo lỗi xác thực hoặc hết hạn mức, kiểm tra khóa và hạn mức trước khi thử lại. WF07 không tự gửi lại yêu cầu có thể tính phí; nếu yêu cầu hết thời gian chờ, nhà cung cấp vẫn có thể đã xử lý hoặc tính phí.

### WF08 — Tóm tắt văn bản

Đặt `GROQ_API_KEY` và `GROQ_MODEL=openai/gpt-oss-20b` trong `.env` ở thư mục gốc. Sau khi đổi cấu hình, tạo lại container n8n:

```bash
docker compose up -d --force-recreate n8n
```

Giữ khóa ở phía máy chủ. Chỉ cấp quyền chỉnh sửa workflow cho quản trị viên tin cậy vì WF08 đọc khóa từ biến môi trường. Trước khi dùng kết quả WF08/WF09, hãy kiểm tra workflow đã được kích hoạt, cấu hình đúng thông tin kết nối và chạy thử toàn bộ luồng.

Hai webhook WF08/WF09 dùng xác thực Header Auth qua credential `LegalFlow Webhook Header Auth` (`x-n8n-webhook-secret` = `N8N_WEBHOOK_SECRET`). Sau khi import JSON, tạo/chọn credential này trong n8n cho node Webhook. URL nội bộ khi các workflow gọi WF12 lấy từ `N8N_INTERNAL_URL` (mặc định Docker `http://n8n:5678`; môi trường HTTPS đặt URL đầy đủ không có dấu `/` cuối).

## Ghi chú triển khai

- Dùng ổ lưu trữ lâu dài và sử dụng tính năng Sao lưu / Phục hồi JSON tại trang **Cài đặt** (hoặc `GET /api/admin/backup`) cho PostgreSQL. Cấu hình `DATABASE_URL` hoặc `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD`, `INTERNAL_API_SECRET` ở backend.
- Cấu hình `LEGAL_API_TOKEN`, `LEGAL_API_BASE_URL`, `TAVILY_API_KEY`, `GROQ_API_KEY` ở phía máy chủ — không đưa bất kỳ khóa bí mật nào lên Frontend.
- Dùng HTTPS và định tuyến Nginx theo `infrastructure/nginx/default.conf` (có `auth_request` kiểm tra quyền trên các route `/n8n-webhook/` và `/api-n8n/`).
- Hệ thống đã trang bị xác thực người dùng, phân quyền RBAC trên cả API lẫn UI và đồng bộ PostgreSQL làm nguồn dữ liệu chuẩn (không để `localStorage` ghi đè dữ liệu máy chủ).
- Sau khi import các workflow JSON (`WF01`–`WF12` & `WF14`; lưu ý `WF13` chưa sử dụng), kiểm tra credential PostgreSQL/Groq/SMTP và biến môi trường trước khi chuyển các workflow từ trạng thái inactive sang active trong n8n.

Xem [hướng dẫn đóng góp](docs/CONTRIBUTING.md) trước khi thay đổi phần dùng chung của nhóm.
