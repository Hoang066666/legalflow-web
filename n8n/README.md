# n8n workflows

This directory contains workflow definitions for LegalFlow. WF07 uses the LegalFlow backend for provider API access and PostgreSQL persistence; do not configure the provider token in n8n.

## Local setup

From the repository root, create `.env` from `.env.example`, set unique database/n8n secrets and a newly rotated `LEGAL_API_TOKEN`, then run:

```bash
docker compose up -d --build
```

The backend is reachable from n8n as `http://backend:3001`. n8n is available at `http://localhost:5678`. Keep `.env` out of Git.

### Webhook authentication and internal n8n URL

- Set a non-empty ASCII `N8N_WEBHOOK_SECRET` in the root `.env` and recreate the backend and n8n containers (`docker compose up -d --force-recreate backend n8n`). The backend sends this value as the `x-n8n-webhook-secret` header when it calls n8n.
- `WF08_LAW_SUMMARY.json` and `WF09_IMPACT_ANALYSIS.json` use the **Header Auth** credential reference `LegalFlow Webhook Header Auth`. After importing, open credentials in n8n, create/select a **Header Auth** credential with Name `x-n8n-webhook-secret` and Value equal to `N8N_WEBHOOK_SECRET`, then attach it to the WF08 and WF09 Webhook nodes. The exported JSON contains only the credential reference, never the secret value.
- Workflows that forward alerts to WF12 (WF09, WF10, WF11, WF14) build the URL from `N8N_INTERNAL_URL` (falling back to `N8N_URL`, then the Docker default `http://n8n:5678`). Docker Compose sets `N8N_INTERNAL_URL=http://n8n:5678` by default; for hosted n8n set it to the HTTPS base URL with no trailing slash (for example `https://n8n.example.com`).

## Member 3 workflows

### WF07 — Legal document collection

- The web page sends one selected provider document ID to `POST /webhook/wf07-legal-collection` (`{"apiDocId":"..."}`) through the same-origin `/n8n-webhook` route.
- Reads that document through `GET http://backend:3001/api/legal-documents/:id`.
- Uses the backend's `isStored` marker to skip records already in PostgreSQL.
- Calls backend Tavily Extract after duplicate detection. When available, it extracts the selected document's provider URL directly; otherwise, backend searches for a matching legal source and can use Tavily Search raw content if Extract returns no page text. Tavily does not summarize in WF07.
- Saves up to 5,000 extracted words as `laws.content` (the source field WF08 can consume later), and also stores Tavily research content/source URLs/status. The API's short preview remains in `api_payload`.
- Returns a duplicate or success response to the page. WF07 does not call WF08.

There is no scheduled or bulk-ingest trigger: a run requires a selected `apiDocId`. The workflow must be imported and active in n8n. Set `TAVILY_API_KEY` in the root `.env`; Docker Compose passes it to the backend only. A duplicate is rejected before Tavily is called. Extracted content is capped at about 5,000 whitespace-delimited words and is not guaranteed to be the verified complete legal text. The default internal host `backend` is specific to Docker Compose. Provider availability and token validity determine whether a run succeeds.

In development, Vite proxies `/n8n-webhook/*` to n8n. For hosting, configure the same-origin reverse proxy to route `/n8n-webhook/*` to n8n's `/webhook/*`.

### WF08 — Legal summary with GroqCloud

- The page/backend sends `{ "lawId": "<saved-law-id>" }` to `POST /webhook/wf08-law-summary`; the webhook requires the Header Auth credential `LegalFlow Webhook Header Auth` (`x-n8n-webhook-secret`).
- The WF08 flow validates the request and Groq configuration, reads the saved law through the backend, rejects missing/short source text, chunks long texts, summarizes chunks with GroqCloud, consolidates the result, waits between Groq calls, verifies JSON and source quotations, then saves the result and an audit row in one backend transaction. Chunk requests are spaced 6 seconds apart; failed Groq requests retry up to three times with a 5-second interval.
- The result is stored in `laws.summary`, `laws.key_changes`, `laws.summary_status`, and `laws.summary_updated_at`. Every notable point must carry a quotation that matches the saved source text. This reduces unsupported citations; it does not guarantee legal correctness.
- WF08 does not invent a prior-law comparison, call WF09, or save a result when source validation fails.

Set `GROQ_API_KEY` and `GROQ_MODEL=openai/gpt-oss-20b` in the root `.env`. The key is passed only to n8n as an environment secret and is not stored in the workflow JSON. Recreate n8n after changing it:

```bash
docker compose up -d --force-recreate n8n
```

The workflow definition is `WF08_LAW_SUMMARY.json`. Import it into n8n and activate it; the production webhook is `/webhook/wf08-law-summary`. The same-origin deployment proxy must forward `/n8n-webhook/*` to n8n `/webhook/*`. Without a configured key, the webhook returns `GROQ_API_NOT_CONFIGURED` and does not call GroqCloud.

WF08 references environment variables in n8n expressions, so `N8N_BLOCK_ENV_ACCESS_IN_NODE=false` is required. Restrict n8n editor access to trusted administrators; never expose workflow editing to untrusted users.

### WF09 — Contract impact analysis

The backend/UI invokes WF09 with `{ "lawId": "<saved-law-id>" }` to `POST /webhook/wf09-impact-analysis`; the webhook requires the Header Auth credential `LegalFlow Webhook Header Auth` (`x-n8n-webhook-secret`). WF09 reads the law, active contracts, and clauses from PostgreSQL through `GET http://backend:3001/api/wf09/scan-context` (authenticated with `$env.INTERNAL_API_SECRET`), persists per-contract risks and audit results through `POST http://backend:3001/api/wf09/impact-results`, and dispatches high/medium findings to WF12 using `($env.N8N_INTERNAL_URL || $env.N8N_URL || 'http://n8n:5678') + '/webhook/wf12-alert-ingestion'` (never a hardcoded localhost address). Screening and generated addendum text are preliminary heuristics/templates, not legal conclusions. WF08 does not invoke WF09 automatically.

Import `WF09_IMPACT_ANALYSIS.json` into n8n, verify/select the `LegalFlow Webhook Header Auth` credential and `$env.INTERNAL_API_SECRET` / `$env.N8N_WEBHOOK_SECRET`, configure `N8N_INTERNAL_URL` for the target environment, and activate it after testing.

## Workflow Inventory & Activation Status

- Existing workflows: **WF01–WF12** and **WF14** (`13` JSON files total; `WF13` is unassigned).
- **Important fixes applied**:
  - `WF01`: Added `.txt`/`.docx`/`.pdf` text validation & PostgreSQL persistence; removed insecure hardcoded fallback assumptions.
  - `WF04`: Fixed SQL target tables from invalid schema `legalflow.*` to `public.*`.
  - `WF05`: Removed hardcoded fake `legalflow-hybrid-ai` success fallback; returns real HTTP/AI errors cleanly.
  - `WF06`: Fixed node/connection key mismatch (`Format & Prepare DB Row`, `Save Version Comparison to Postgres`, `Respond Compare Result`) and uses PostgreSQL credentials cleanly.
  - `WF09`: Connected downstream alert dispatch to `WF12` (`wf12-alert-ingestion`) cleanly using internal webhook auth header when configured.
  - `WF12`: Queries real PostgreSQL dates (removed hardcoded `2026-11-05`), inserts `contract_alerts.description`, and reports truthful `aiUsed` status.
  - **Activation flags**: Workflows that require verified live provider/Postgres credentials (`WF01`, `WF02`, `WF03`, `WF04`, `WF09`) remain `"active": false` in JSON until an administrator verifies credentials and runs an end-to-end test inside the running n8n instance. `WF05`–`WF08`, `WF10`–`WF12`, and `WF14` are marked `"active": true`. All 13 workflow JSON files call Backend APIs via `$env.INTERNAL_API_SECRET` (`x-internal-secret`) and Groq via `$env.GROQ_API_KEY`.

## Member 4 workflows

### WF10 — Kiểm tra checklist tuân thủ (`WF10_CHECKLIST_VERIFICATION.json`)

- Webhook Trigger (`POST /webhook/wf10-compliance-check`) $\rightarrow$ Lấy điều khoản hợp đồng từ Postgres $\rightarrow$ Nạp bộ tiêu chí chuẩn pháp lý $\rightarrow$ Tokenize từ khóa $\rightarrow$ LLM kiểm tra thẩm quyền ký kết (C01, C02) $\rightarrow$ LLM rà soát phạm vi & nghiệm thu (C03, C04) $\rightarrow$ Code kiểm tra tiền tệ VNĐ (C05, C06) $\rightarrow$ LLM đối chiếu trần phạt 8% theo Điều 301 Luật Thương mại (C07, C08) $\rightarrow$ LLM rà soát bảo mật NDA & SHTT (C09, C10) $\rightarrow$ LLM rà soát bất khả kháng & trọng tài (C11, C12) $\rightarrow$ Code tính Compliance Score % $\rightarrow$ Lưu `contract_compliance_checks` $\rightarrow$ Bắn cảnh báo vi phạm sang WF12.

### WF11 — Theo dõi thời hạn & nghĩa vụ (`WF11_DEADLINES_TRACKING.json`)

- Schedule Trigger (07:00 AM) / Webhook Trigger (`POST /webhook/wf11-deadlines-extract`) $\rightarrow$ Truy vấn hợp đồng đang chạy $\rightarrow$ RegEx bóc tách câu chứa mốc hạn $\rightarrow$ LLM phân loại 5 nhóm nghĩa vụ (Thanh toán, Bàn giao, Gia hạn, Bảo hành, Tuân thủ) $\rightarrow$ Code chuẩn hóa ngày tuyệt đối ISO $\rightarrow$ LLM xác định chủ thể chịu trách nhiệm (Nội bộ vs Đối tác) $\rightarrow$ Code bóc tách số tiền & căn cứ điều khoản $\rightarrow$ Code tính đếm ngược ngày giờ VN (UTC+7) $\rightarrow$ Code đánh giá rủi ro phạt hợp đồng $\rightarrow$ Lưu `contract_obligations` $\rightarrow$ IF lọc mốc khẩn (Quá hạn hoặc $\le 7$ ngày) $\rightarrow$ Bắn cảnh báo sang WF12.

### WF12 — Tổng hợp cảnh báo & báo cáo (`WF12_ALERTS_REPORTING.json`)

- Webhook Trigger (`POST /webhook/wf12-alert-ingestion`) / Schedule Trigger $\rightarrow$ Postgres truy vấn sự kiện vi phạm WF10, quá hạn WF11 & kê khai bắt buộc WF14 $\rightarrow$ Code chuẩn hóa thực thể Cảnh báo (ALT-ID) $\rightarrow$ Phân loại 3 cấp độ (Critical / Warning / Info) $\rightarrow$ Code định lượng rủi ro tài chính $\rightarrow$ LLM đối chiếu căn cứ pháp lý & án lệ $\rightarrow$ LLM đề xuất giải pháp khắc phục thực tế $\rightarrow$ Code phân bổ phòng ban $\rightarrow$ Code tính chỉ số sức khỏe danh mục Portfolio Health Score $\rightarrow$ Lưu `contract_alerts` $\rightarrow$ LLM biên soạn Báo cáo điều hành Executive Dossier 3 phần $\rightarrow$ Xuất bản lên giao diện ReportsPage.

### WF14 — Kê khai bắt buộc (`WF14_MANDATORY_DECLARATIONS.json`)

- Webhook Trigger (`POST /webhook/wf14-declarations-check`) / Schedule Trigger (07:30 AM mỗi ngày) $\rightarrow$ Đồng bộ & truy vấn `mandatory_declarations` $\rightarrow$ Code kiểm tra danh mục tài liệu bắt buộc & tính đếm ngược hạn nộp (UTC+7) $\rightarrow$ LLM rà soát rủi ro & khuyến nghị trước khi nộp $\rightarrow$ Cập nhật trạng thái `checklist_passed` vào `mandatory_declarations` + ghi `system_audit_logs` $\rightarrow$ IF phát hiện tờ khai quá hạn hoặc sắp hạn / thiếu hồ sơ $\rightarrow$ Đẩy cảnh báo (`source: 'declaration'`) sang WF12 (`wf12-alert-ingestion`).

## Import

The n8n JSON files are the source of truth for their respective workflows. After changing one, update the existing workflow in n8n by importing the file while preserving its installed workflow ID, then publish/activate the updated workflow. Do not create a second active workflow with the same webhook path.

In n8n, use **Workflows → Import from File...** and choose the required JSON file (`WF07_...` – `WF12_...`). Review credentials, webhook paths, and hostnames before activation. Do not commit provider tokens or other secrets in exported workflow files.
