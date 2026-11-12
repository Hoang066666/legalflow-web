# LegalFlow Team

LegalFlow is a Vue 3 + Vite contract-management application with an Express API, PostgreSQL, and n8n workflow definitions. Member 3 owns the legal-monitoring area: WF07 collection, WF08 legal summaries/comparison, and WF09 contract-impact analysis.

## Run locally

Requirements: Node.js 22, npm, Docker Compose.

1. Copy `.env.example` to `.env`. Set the PostgreSQL password to match the configured database and set a random `N8N_ENCRYPTION_KEY`. WF07 needs `LEGAL_API_TOKEN` for provider search and `TAVILY_API_KEY` for source research and summary. Do not commit `.env` or paste credentials into source code.
2. Start PostgreSQL, the API, and n8n:

   ```bash
   docker compose up -d --build
   ```

3. Start the frontend in another terminal:

   ```bash
   cd frontend
   npm ci
   npm run dev
   ```

Open http://localhost:5173. The Vite development proxy forwards `/api` requests to the API on port 3001 and `/n8n-webhook/*` to the n8n webhook endpoint. n8n is available at http://localhost:5678.

The legal page loads saved records from PostgreSQL (`GET /api/laws`). WF07 searches `https://api.dulieuphapluat.vn/v1/legal-documents` through the backend, then sends the selected document ID to the active n8n webhook. After duplicate detection, n8n asks the backend to extract the selected legal-document page with Tavily, using Tavily Search raw content when Extract returns no page text. WF07 saves up to 5,000 words into `laws.content` for possible future WF08 summarization; the original API preview remains in `api_payload` and Tavily source URLs are stored separately. Tavily output is not guaranteed to be verified complete legal text. Search results are not saved until a user selects and ingests one; WF07 does not trigger WF08.

WF09 posts each saved law ID to the n8n webhook. The workflow loads active contracts from `GET /api/wf09/scan-context`, screens contract content, then persists per-contract results and audit data through `POST /api/wf09/impact-results`. These heuristic results are preliminary and require legal review. WF12 alert delivery is not connected.

If WF07 reports a missing `LEGAL_API_TOKEN` or `TAVILY_API_KEY`, configure the appropriate credential in the root `.env` and recreate the backend with `docker compose up -d --force-recreate backend`. Never reuse a token shared previously or paste credentials into chat. If Tavily or the legal provider returns an authentication/quota error, verify the key and available plan credits before retrying. WF07 does not automatically retry billable requests. A timeout does not establish whether a provider counted or completed the request, so avoid repeated submissions. The database-backed law list works without provider keys; WF07 collection needs both keys. The API intentionally does not fall back to demo laws.

WF08 requires a GroqCloud API key set as `GROQ_API_KEY` in the root `.env`. Set `GROQ_MODEL=openai/gpt-oss-20b` (the model verified in GroqCloud); restart n8n after changing either value with `docker compose up -d --force-recreate n8n`. The key stays server-side and must not be added to frontend code or workflow JSON. The WF08 expression reads environment secrets, so restrict n8n access to trusted administrators; do not let untrusted users edit workflows or expose its editor publicly.

## Project structure

- `frontend/src/App.vue`: application shell and navigation.
- `frontend/src/pages/`: workflow screens, including `LegalPage.vue` for WF07–WF09.
- `frontend/src/data/`: demo data for non-legal screens and workflow ownership.
- `backend/server.js`: Express API, upstream legal API integration, and PostgreSQL persistence.
- `backend/database/init.sql`: PostgreSQL schema and non-legal sample contract data.
- `n8n/`: importable WF07–WF09 workflow definitions.
- `docs/`: workflow specifications and contribution guidance.

## Deploying

- Deploy PostgreSQL with persistent storage; configure `DATABASE_URL` (or `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD`) in the backend environment.
- Deploy the backend with `LEGAL_API_TOKEN` and `LEGAL_API_BASE_URL` as server-side environment variables. Do not expose the token to Vite or the browser.
- Serve the frontend, backend, and n8n on one origin, routing `/api/*` to the backend and `/n8n-webhook/*` to n8n's `/webhook/*`. The Vite proxy is development-only.
- Use HTTPS, managed database backups, and a secrets manager. This project does not yet include user authentication/authorization; do not expose law-write endpoints publicly until access control is added.
- Configure n8n credentials, webhook URLs, and LLM credentials separately for the hosting environment. The JSON files are workflow definitions and still require environment-specific configuration and end-to-end testing.

## Member 3 workflows

| Workflow | Scope |
|---|---|
| WF07 | Search, normalize, and save selected legal documents from the API |
| WF08 | On-demand GroqCloud summaries with source-quotation checks |
| WF09 | Analyze the impact of legal changes on stored contracts |

The UI's WF08/WF09 analysis panels are not substitutes for activated production n8n workflows. Verify their configured credentials, nodes, and database connections before relying on analysis or alerts.

See [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md) before making team-wide changes.
