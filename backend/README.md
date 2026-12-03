# LegalFlow API

The Express API owns the dulieuphapluat.vn integration and stores selected law records in PostgreSQL. The browser never receives the upstream API token.

## Configuration

Copy the project root `.env.example` to `.env`, then set:

- `LEGAL_API_TOKEN`: a newly rotated provider token
- `LEGAL_API_BASE_URL`: defaults to `https://api.dulieuphapluat.vn/v1`
- `TAVILY_API_KEY`: required by WF07 for official-source search, extraction, and summary
- PostgreSQL connection values (`POSTGRES_*` locally) or `DATABASE_URL` in a hosted environment

Use one database configuration method at a time. `DATABASE_URL` takes precedence over `POSTGRES_*`; do not leave a placeholder `DATABASE_URL` alongside valid local settings.

Do not commit `.env` or use credentials that have been shared in chat/source control.

## Run

The recommended local setup starts PostgreSQL and the backend together:

```bash
docker compose up -d --build postgres backend
```

Or, with PostgreSQL already available:

```bash
npm ci
npm run dev
```

The API listens on port 3001 by default.

## Endpoints

- `GET /health` — API and database health
- `GET /api/laws` — saved records
- `GET /api/legal-documents?q=...&per_page=3` — live upstream search
- `GET /api/legal-documents/:id` — live upstream document detail
- `POST /api/legal-research` — Tavily search, extract source passages, and return a research summary for a selected law
- `GET /api/wf09/scan-context?lawId=...` — law summary, active contracts, and stored clauses for WF09
- `POST /api/wf09/impact-results` — transactionally replace a law's contract impact scan and write its audit event
- `GET /api/laws/:id/wf09-impacts` — persisted per-contract impact results
- `GET /api/wf09/impact-summary` — aggregate counts from persisted WF09 results
- `POST /api/laws` — save one selected API document
- `PUT /api/laws/:id` — update an existing saved record
- `DELETE /api/laws/:id` — delete one saved record

Provider authorization errors are returned as explicit API errors. There is no demo-data fallback. Before public hosting, put authentication/authorization in front of law-write endpoints and use HTTPS, private database networking, and managed secrets.
