# LegalFlow Team

LegalFlow là đồ án nhóm 4 thành viên, hỗ trợ tiếp nhận, quản lý và rà soát hợp đồng. Dự án sử dụng Vue 3 + Vite cho giao diện, Express cho API, PostgreSQL để lưu dữ liệu và n8n để chạy các workflow tự động.

Hướng dẫn CD2, Docker Hub, GitHub Secrets và lệnh demo: [docs/CD2_DEPLOYMENT.md](docs/CD2_DEPLOYMENT.md).

## Demo nhanh: WF01 — Tiếp nhận và lưu hợp đồng

1. Mở **Tiếp nhận tài liệu**, chọn một hợp đồng mẫu `.txt` rồi bấm **Đọc nội dung TXT**.
2. Kiểm tra phần xem trước: văn bản được đánh số dòng và giữ nguyên các dòng trống.
3. Nhập tiêu đề, đối tác và loại hợp đồng. Bấm **Lưu hợp đồng** rồi sao chép mã được trả về.
4. Tải lại trang, vào lại **Tiếp nhận tài liệu**, dán mã và bấm **Mở theo mã**. Nội dung sẽ được đọc lại từ PostgreSQL mà không cần chọn lại file.

## Chạy trên máy local

**Yêu cầu:** Node.js 22, npm và Docker Compose.

1. Tạo file cấu hình từ mẫu nếu chưa có `.env`:

   ```bash
   cp -n .env.example .env
   ```

   Mở `.env`, đặt `POSTGRES_PASSWORD` khớp với PostgreSQL đang sử dụng và đặt giá trị ngẫu nhiên cho `N8N_ENCRYPTION_KEY`. Nếu dùng lại dữ liệu PostgreSQL cũ, hãy dùng mật khẩu đã cấu hình cho cơ sở dữ liệu đó. Không commit `.env` hoặc đưa khóa API vào mã nguồn.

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

Mở [LegalFlow](http://localhost:5173) và [n8n](http://localhost:5678). Khi chạy ở chế độ phát triển, Vite chuyển `/api/*` đến API ở cổng `3001` và `/n8n-webhook/*` đến webhook của n8n. Nếu giao diện báo không kết nối được API, kiểm tra trạng thái backend và PostgreSQL bằng `docker compose ps`.

## Cấu trúc dự án

| Đường dẫn | Nội dung |
| --- | --- |
| `frontend/src/App.vue` | Khung giao diện và điều hướng |
| `frontend/src/pages/` | Các màn hình nghiệp vụ, gồm `DocumentUploadPage.vue` cho WF01 và `LegalPage.vue` cho WF07–WF09 |
| `frontend/src/data/` | Dữ liệu minh họa cho một số màn hình và danh mục phân công workflow |
| `backend/server.js` | Express API, kết nối nhà cung cấp dữ liệu pháp luật và PostgreSQL |
| `backend/database/init.sql` | Cấu trúc cơ sở dữ liệu và dữ liệu hợp đồng mẫu |
| `n8n/` | Các file JSON định nghĩa workflow để import vào n8n |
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

## Ghi chú triển khai

- Dùng ổ lưu trữ lâu dài và sao lưu PostgreSQL. Cấu hình `DATABASE_URL` hoặc `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD` ở backend.
- Cấu hình `LEGAL_API_TOKEN` và `LEGAL_API_BASE_URL` ở phía máy chủ.
- Dùng HTTPS và định tuyến `/api/*` đến backend, `/n8n-webhook/*` đến webhook n8n. Proxy Vite chỉ dùng khi phát triển.
- Dự án hiện chưa có xác thực và phân quyền người dùng. Chỉ dùng dữ liệu mẫu khi demo và giới hạn truy cập API, webhook và trình chỉnh sửa n8n.
- Sau khi import workflow JSON, cấu hình thông tin kết nối, webhook và khóa API theo môi trường triển khai rồi kiểm thử.

Xem [hướng dẫn đóng góp](docs/CONTRIBUTING.md) trước khi thay đổi phần dùng chung của nhóm.
