import { reactive, computed } from 'vue';

const TOKEN_KEY = 'legalflow_auth_token';
const USER_KEY = 'legalflow_auth_user';
const API_BASE_URL = String(import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');

export function resolveApiUrl(url) {
  const raw = String(url || '');
  if (!raw || /^https?:\/\//i.test(raw) || !API_BASE_URL) return raw;
  return raw.startsWith('/') ? `${API_BASE_URL}${raw}` : `${API_BASE_URL}/${raw}`;
}

function loadStoredUser() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export const authState = reactive({
  token: localStorage.getItem(TOKEN_KEY) || '',
  user: loadStoredUser(),
  online: true,
  lastApiError: '',
  checkingSession: false,
  wakingUp: false,
});

export const isAuthenticated = computed(() => Boolean(authState.token && authState.user));
export const userRole = computed(() => authState.user?.role || '');
export const canEditLegal = computed(() => ['admin', 'user'].includes(userRole.value));
export const canEditFinance = computed(() => ['admin', 'user'].includes(userRole.value));
export const isAdmin = computed(() => userRole.value === 'admin');

export function setSession(token, user) {
  authState.token = token || '';
  authState.user = user || null;
  authState.lastApiError = '';
  try {
    if (token && user) {
      localStorage.setItem(TOKEN_KEY, token);
      localStorage.setItem(USER_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
    }
  } catch {}
}

export function clearSession() {
  setSession('', null);
}

export class ApiError extends Error {
  constructor(message, { status = 500, code = 'API_ERROR', data = null } = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

let activeRequests = 0;

export async function apiRequest(url, options = {}) {
  const {
    method = 'GET',
    body,
    headers = {},
    timeoutMs = 75000,
    skipAuth = false,
  } = options;

  const finalHeaders = {
    Accept: 'application/json',
    ...headers,
  };

  if (!skipAuth && authState.token) {
    finalHeaders.Authorization = `Bearer ${authState.token}`;
  }

  let finalBody = body;
  if (body !== undefined && body !== null && typeof body === 'object' && !(body instanceof FormData)) {
    finalHeaders['Content-Type'] = 'application/json';
    finalBody = JSON.stringify(body);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  activeRequests += 1;
  const wakeTimer = setTimeout(() => {
    if (activeRequests > 0) authState.wakingUp = true;
  }, 4000);

  let resp;
  try {
    resp = await fetch(resolveApiUrl(url), {
      method,
      headers: finalHeaders,
      body: finalBody,
      cache: 'no-store',
      signal: controller.signal,
    });
    authState.online = true;
    authState.lastApiError = '';
  } catch (err) {
    const msg = err.name === 'AbortError'
      ? `Yêu cầu tới máy chủ quá thời gian chờ (${Math.round(timeoutMs / 1000)}s). Nếu máy chủ vừa khởi động lại, vui lòng bấm thử lại.`
      : 'Không thể kết nối tới Backend API. Máy chủ có thể đang khởi động lại hoặc mất kết nối mạng.';
    if (err.name !== 'AbortError') {
      authState.online = false;
      authState.lastApiError = msg;
    }
    throw new ApiError(msg, { status: 0, code: err.name === 'AbortError' ? 'TIMEOUT' : 'NETWORK_OFFLINE' });
  } finally {
    clearTimeout(timer);
    clearTimeout(wakeTimer);
    activeRequests = Math.max(0, activeRequests - 1);
    if (activeRequests === 0) authState.wakingUp = false;
  }

  if (resp.status === 204) {
    return null;
  }

  const text = await resp.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }

  if (!resp.ok) {
    const upstream401Codes = new Set([
      'N8N_WORKFLOW_FAILED',
      'AI_AUTH_FAILED',
      'LEGAL_API_AUTH_FAILED',
      'TAVILY_AUTH_FAILED',
    ]);
    if (resp.status === 401 && !skipAuth && !upstream401Codes.has(json?.code)) {
      clearSession();
    }
    const nestedErr = typeof json?.error === 'string'
      ? json.error
      : (json?.error?.message || json?.detail || '');
    let errMsg = (typeof json?.message === 'string' && json.message)
      || nestedErr
      || `Máy chủ trả mã lỗi HTTP ${resp.status}.`;
    if (resp.status === 504 && /error occurred with your deployment/i.test(errMsg)) {
      errMsg = 'Máy chủ xử lý quá thời gian chờ (HTTP 504). Vui lòng kiểm tra kết nối AI/n8n trong cấu hình máy chủ.';
    }
    throw new ApiError(String(errMsg), {
      status: resp.status,
      code: json?.code || json?.error?.code || `HTTP_${resp.status}`,
      data: json,
    });
  }

  return json;
}

export async function refreshCurrentUser() {
  if (!authState.token) {
    clearSession();
    return null;
  }
  authState.checkingSession = true;
  try {
    const data = await apiRequest('/api/auth/me');
    if (data?.user) {
      setSession(authState.token, data.user);
      return data.user;
    }
    clearSession();
    return null;
  } catch (err) {
    if (err.status === 401 || err.status === 403) {
      clearSession();
    }
    return null;
  } finally {
    authState.checkingSession = false;
  }
}

export async function executeWorkflow(workflowCode, payload = {}, timeoutMs = 120000) {
  const code = String(workflowCode || '').trim().toUpperCase();
  const res = await apiRequest(`/api/workflows/${encodeURIComponent(code)}/execute?timeoutMs=${timeoutMs}`, {
    method: 'POST',
    body: payload,
    timeoutMs: timeoutMs + 5000,
  });
  return res?.data ?? res;
}
