# n8n workflows

This directory contains workflow definitions for LegalFlow. WF07 uses the LegalFlow backend for provider API access and PostgreSQL persistence; do not configure the provider token in n8n.

## Local setup

From the repository root, create `.env` from `.env.example`, set unique database/n8n secrets and a newly rotated `LEGAL_API_TOKEN`, then run:

```bash
docker compose up -d --build
```

The backend is reachable from n8n as `http://backend:3001`. n8n is available at `http://localhost:5678`. Keep `.env` out of Git.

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

- The page sends `{ "lawId": "<saved-law-id>" }` to `POST /webhook/wf08-law-summary`.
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

The web page posts `{ "lawId": "<saved-law-id>" }` to `/n8n-webhook/wf09-impact-analysis`. WF09 reads the law, active contracts, and clauses from PostgreSQL through `GET http://backend:3001/api/wf09/scan-context`; it persists per-contract risks and audit results through `POST http://backend:3001/api/wf09/impact-results`. Results can be read from `GET /api/laws/:id/wf09-impacts`. Screening and generated addendum text are preliminary heuristics/templates, not legal conclusions. WF08 does not currently invoke WF09 automatically. WF12 is not connected yet; the workflow returns `wf12Dispatched: false`.

Import `WF09_IMPACT_ANALYSIS.json` into n8n, review it, and activate it to enable the UI scan. In development the Vite proxy forwards `/n8n-webhook/*` to n8n.

## Import

The n8n JSON files are the source of truth for their respective workflows. After changing one, update the existing workflow in n8n by importing the file while preserving its installed workflow ID, then publish/activate the updated workflow. Do not create a second active workflow with the same webhook path.

In n8n, use **Workflows → Import from File...** and choose the required JSON file. Review credentials, webhook paths, and hostnames before activation. Do not commit provider tokens or other secrets in exported workflow files.
