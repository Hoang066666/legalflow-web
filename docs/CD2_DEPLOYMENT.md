# CD2: API, Docker Hub và CI

## Kết quả kiểm tra repo

- API chính: `backend/server.js`, Express; `cd backend && npm ci && npm start` (hoặc `npm run dev`). `backend/wf01-api.cjs` là server riêng cũ, không phải entry point của npm/Docker hiện tại.
- API bind `0.0.0.0:3001`, có thể đổi bằng `PORT`; Compose công bố `127.0.0.1:3001`. `GET /health` chạy `SELECT 1` trước khi trả `{ "ok": true, "service": "legalflow-api", "database": "postgresql" }`. `GET /api/laws` đọc danh sách văn bản trong DB.
- Dockerfile có sẵn tại `backend/Dockerfile`: Node 22 Alpine, `npm ci --omit=dev`, chạy `npm start`; bổ sung chạy bằng user `node` và `.dockerignore`.
- Compose gốc: `docker-compose.yml`, gồm `postgres`, `backend`, `n8n`. `docker-compose.hub.yml` bổ sung image API từ Docker Hub, tái sử dụng toàn bộ cấu hình gốc.
- PostgreSQL 16 dùng named volume `postgres_data` tại `/var/lib/postgresql/data`; tên thực tế thường là `<compose-project>_postgres_data`. `backend/database/init.sql` mount chỉ đọc, chỉ chạy khi khởi tạo thư mục dữ liệu trống. API còn chạy `ensureSchema()` lúc khởi động. Đổi mật khẩu trong `.env` không tự đổi mật khẩu DB đã tồn tại.
- Giữ nguyên project Compose/thư mục triển khai để tái sử dụng volume cũ; không dùng `down -v`, không đổi tên volume. n8n giữ `n8n_data:/home/node/.n8n` và mount `./n8n:/data/n8n-workflows:ro`; các JSON workflow không thay đổi.
- Có frontend riêng: `frontend/`, Vue 3 + Vite, `npm ci && npm run dev`, cổng `5173`; `npm run build` xuất `frontend/dist/`. Compose hiện không chạy frontend.
- Địa chỉ gọi n8n từ máy host: `http://localhost:5678/webhook/<path>` (ví dụ `wf07-legal-collection`, cần import và activate workflow). Trong mạng Compose dùng `http://n8n:5678/webhook/<path>`.
- Trình duyệt gọi `/n8n-webhook/<path>` hoặc `/api-n8n/webhook/<path>`, Vite chuyển đến n8n (`LEGALFLOW_N8N_TARGET`, mặc định `http://localhost:5678`). `/api/*` chuyển đến API (`LEGALFLOW_API_TARGET`, mặc định `http://127.0.0.1:3001`). n8n gọi API theo chiều ngược lại bằng `http://backend:3001`. API Express hiện không có cấu hình trực tiếp gọi webhook n8n.

## GitHub Actions và Secrets

Trong GitHub repository → Settings → Secrets and variables → Actions, thêm:

- `DOCKERHUB_USERNAME`: tài khoản Docker Hub sở hữu repository `legalflow-api`.
- `DOCKERHUB_TOKEN`: Docker Hub access token có quyền push repository đó.

Workflow `.github/workflows/ci-cd.yml` kiểm tra PR, push vào `main`/`master`, hoặc chạy thủ công. Job `check` cài dependency bằng lockfile, kiểm tra cú pháp API, build frontend, validate Compose, build image rồi khởi động API với PostgreSQL và kiểm tra `/health`, `/api/laws`. Chỉ sau khi job này thành công, trên nhánh `main`/`master`, job `publish` mới đăng nhập bằng Secrets và push `docker.io/<username>/legalflow-api:latest` cùng `sha-<full-git-sha>`. PR không đăng nhập/push. Đây là pipeline build/publish; chưa tự triển khai lên máy chủ.

## Lệnh demo

Chạy từ thư mục gốc. Nếu chưa có `.env`, sao chép `.env.example` rồi điền mật khẩu DB và encryption key n8n. Với DB/n8n cũ, giữ đúng các giá trị đang sử dụng.

```bash
# Build và chạy local từ source
docker compose up -d --build postgres backend n8n
docker compose ps
curl --fail http://127.0.0.1:3001/health
curl --fail http://127.0.0.1:3001/api/laws

# Sau khi image đã được CI push: thay username và tag thực tế
export API_IMAGE=docker.io/YOUR_USERNAME/legalflow-api:sha-FULL_GIT_SHA
docker compose -f docker-compose.yml -f docker-compose.hub.yml config --quiet
docker compose -f docker-compose.yml -f docker-compose.hub.yml pull backend
docker compose -f docker-compose.yml -f docker-compose.hub.yml up -d --no-build postgres backend n8n
curl --fail http://127.0.0.1:3001/health

# Frontend chạy riêng
cd frontend
npm ci
npm run dev
```

`--no-build` bảo đảm dùng image đã pull dù Compose gốc vẫn có cấu hình build local. Có thể đặt `API_IMAGE` trong `.env`. Dùng tag SHA để chọn đúng phiên bản. Các lệnh triển khai phải chạy với project Compose hiện có để giữ dữ liệu.

## Kiểm tra trên máy

- `node --check backend/server.js`: đạt.
- `npm run build --prefix frontend`: đạt.
- `docker compose config --quiet` và cấu hình ghép với `docker-compose.hub.yml`: đạt, dùng biến giả cho bước validation.
- YAML workflow parse được; `git diff --check`: đạt.
- `docker build -t legalflow-api:cd2-check ./backend`: đạt.
- Kiểm tra image với PostgreSQL tạm trên tmpfs trong project `legalflow-cd2-check`, không dùng volume hiện tại: `/health` đạt (`ok: true`), `/api/laws` đạt (mảng rỗng hợp lệ). Đã dọn container/network kiểm tra bằng `docker compose ... down`, không xóa volume hiện tại.
- Chưa chạy GitHub Actions trên GitHub, chưa đăng nhập hoặc push Docker Hub; cần cấu hình Secrets trước khi pipeline publish hoạt động.

Repo chưa có script unit test API; CI dùng smoke test thực với PostgreSQL. Thay đổi `backend/package-lock.json` đã tồn tại trước lần làm việc này được giữ nguyên.
