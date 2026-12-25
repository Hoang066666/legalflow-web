const { HttpError, mapUpstreamHttpStatus } = require('./db');

const RAW_AI_TIMEOUT_MS = Number(process.env.AI_TIMEOUT_MS) || 60000;
const AI_MODEL_TIMEOUT_MS = process.env.VERCEL ? Math.min(RAW_AI_TIMEOUT_MS, 40000) : RAW_AI_TIMEOUT_MS;

function getWf08TimeoutMs() {
  const configured = Number(process.env.AI_WF08_TIMEOUT_MS);
  const base = Number.isFinite(configured) && configured > 0 ? configured : 180000;
  return Math.min(Math.max(base, 60000), 240000);
}

function shouldFastProbeAi(baseUrl) {
  return !/onrender\.com|herokuapp\.com|hf\.space/i.test(String(baseUrl || ''));
}

async function ensureAiReachable(baseUrl) {
  if (!shouldFastProbeAi(baseUrl)) return;
  const health = await checkAiHealth();
  if (!health.online) {
    throw new HttpError(
      502,
      `Không kết nối được máy chủ AI tại ${baseUrl} (${health.error || `HTTP ${health.statusCode || 'unreachable'}`}). Hãy kiểm tra AI Studio trên VPS và cập nhật AI_SERVICE_URL.`,
      'AI_SERVICE_UNREACHABLE',
    );
  }
}

function getAiServiceUrl() {
  return String(process.env.AI_SERVICE_URL || '').trim().replace(/\/+$/, '');
}

function getAiApiKey() {
  return String(process.env.AI_API_KEY || '').trim();
}

function getAiWorkflowMode() {
  const raw = String(process.env.AI_WORKFLOW_MODE || '').trim().toLowerCase();
  if (['ai_primary', 'n8n_with_ai_fallback', 'n8n_only'].includes(raw)) {
    return raw;
  }
  return getAiServiceUrl() ? 'ai_primary' : 'n8n_only';
}

function assertAiConfigured() {
  const baseUrl = getAiServiceUrl();
  if (!baseUrl) {
    throw new HttpError(
      503,
      'Chưa cấu hình AI_SERVICE_URL trong biến môi trường backend.',
      'AI_SERVICE_NOT_CONFIGURED',
    );
  }
  const apiKey = getAiApiKey();
  if (!apiKey) {
    throw new HttpError(
      503,
      'Chưa cấu hình AI_API_KEY trong biến môi trường backend.',
      'AI_API_KEY_MISSING',
    );
  }
  return { baseUrl, apiKey };
}

async function checkAiHealth() {
  const baseUrl = getAiServiceUrl();
  if (!baseUrl) {
    return {
      configured: false,
      online: false,
      url: '',
      modelVersion: '',
      modelsReady: false,
    };
  }
  try {
    const resp = await fetch(`${baseUrl}/health`, {
      signal: AbortSignal.timeout(2500),
    });
    if (!resp.ok) {
      return {
        configured: true,
        online: false,
        statusCode: resp.status,
        url: baseUrl,
        modelVersion: '',
        modelsReady: false,
      };
    }
    const body = await resp.json().catch(() => ({}));
    return {
      configured: true,
      online: Boolean(body?.status === 'ok' || resp.ok),
      statusCode: resp.status,
      url: baseUrl,
      modelVersion: String(body?.modelVersion || body?.version || ''),
      modelsReady: Boolean(body?.modelsReady ?? true),
    };
  } catch (err) {
    return {
      configured: true,
      online: false,
      error: err.message,
      url: baseUrl,
      modelVersion: '',
      modelsReady: false,
    };
  }
}

async function callAiEndpoint(pathname, payload, timeoutMs = AI_MODEL_TIMEOUT_MS) {
  const { baseUrl, apiKey } = assertAiConfigured();
  const effectiveTimeout = process.env.VERCEL ? Math.min(timeoutMs, 40000) : timeoutMs;
  await ensureAiReachable(baseUrl);
  const cleanPath = pathname.startsWith('/') ? pathname : `/${pathname}`;
  const url = `${baseUrl}${cleanPath}`;

  let resp;
  let rawText = '';
  try {
    resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-API-Key': apiKey,
      },
      body: JSON.stringify(payload ?? {}),
      signal: AbortSignal.timeout(effectiveTimeout),
    });
    rawText = await resp.text();
  } catch (err) {
    const isTimeout = err.name === 'TimeoutError' || err.name === 'AbortError';
    throw new HttpError(
      isTimeout ? 504 : 502,
      isTimeout
        ? `Máy chủ AI xử lý quá thời gian chờ (${Math.round(timeoutMs / 1000)}s).`
        : `Không kết nối được máy chủ AI tại ${baseUrl} (${err.cause?.code || err.message}).`,
      isTimeout ? 'AI_SERVICE_TIMEOUT' : 'AI_SERVICE_UNREACHABLE',
    );
  }

  let parsed = {};
  if (rawText) {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = { detail: rawText.slice(0, 500) };
    }
  }

  if (!resp.ok || parsed?.ok === false) {
    const detail = parsed?.detail || parsed?.message || parsed?.error || `Máy chủ AI trả HTTP ${resp.status}.`;
    throw new HttpError(
      mapUpstreamHttpStatus(resp.status),
      String(detail),
      resp.status === 401 || resp.status === 403 ? 'AI_AUTH_FAILED' : 'AI_REQUEST_FAILED',
    );
  }

  return {
    data: parsed?.data ?? parsed?.result ?? parsed,
    latencyMs: parsed?.latencyMs ?? null,
    raw: parsed,
  };
}

async function callAiFileIngest(buffer, fileName, mimeType = 'application/octet-stream', timeoutMs = 90000) {
  const { baseUrl, apiKey } = assertAiConfigured();
  const effectiveTimeout = process.env.VERCEL ? Math.min(timeoutMs, 45000) : timeoutMs;
  await ensureAiReachable(baseUrl);
  const form = new FormData();
  const blob = new Blob([buffer], { type: mimeType || 'application/octet-stream' });
  form.append('file', blob, fileName || 'document.txt');

  let resp;
  let rawText = '';
  try {
    resp = await fetch(`${baseUrl}/v1/contracts/ingest-file`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'X-API-Key': apiKey,
      },
      body: form,
      signal: AbortSignal.timeout(effectiveTimeout),
    });
    rawText = await resp.text();
  } catch (err) {
    const isTimeout = err.name === 'TimeoutError' || err.name === 'AbortError';
    throw new HttpError(
      isTimeout ? 504 : 502,
      isTimeout
        ? 'Trích xuất tệp qua AI quá thời gian chờ.'
        : `Không kết nối được máy chủ AI tại ${baseUrl} (${err.cause?.code || err.message}).`,
      isTimeout ? 'AI_SERVICE_TIMEOUT' : 'AI_SERVICE_UNREACHABLE',
    );
  }

  let parsed = {};
  if (rawText) {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = { detail: rawText.slice(0, 500) };
    }
  }

  if (!resp.ok || parsed?.ok === false) {
    const detail = parsed?.detail || parsed?.message || `Không đọc được tệp qua AI (HTTP ${resp.status}).`;
    throw new HttpError(mapUpstreamHttpStatus(resp.status), String(detail), 'AI_UPLOAD_FAILED');
  }

  return parsed?.data ?? parsed?.result ?? parsed;
}

module.exports = {
  getAiServiceUrl,
  getAiApiKey,
  getAiWorkflowMode,
  assertAiConfigured,
  checkAiHealth,
  getWf08TimeoutMs,
  callAiEndpoint,
  callAiFileIngest,
};
