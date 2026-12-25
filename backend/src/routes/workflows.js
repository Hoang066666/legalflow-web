const express = require('express');
const { randomUUID } = require('node:crypto');
const { pool, HttpError, asyncRoute, parseJson, writeAuditLog, mapUpstreamHttpStatus } = require('../db');
const { requireAuth, requireRole, getScopeUserId } = require('../auth');
const { checkAiHealth, getAiWorkflowMode } = require('../aiClient');
const { AI_WORKFLOW_CODES, executeAiWorkflow } = require('../aiWorkflows');
const { ingestLawByApiDocId } = require('./laws');

const WORKFLOW_CATALOG = [
  {
    code: 'WF01',
    name: 'Tiếp nhận & xử lý tài liệu',
    phase: 1,
    phaseTitle: 'Tiếp nhận & Rà soát sơ bộ',
    owner: 'Bộ phận Pháp chế · Tiếp nhận & Rà soát',
    page: 'upload',
    webhookPath: 'legalflow-wf01-v3',
    allowedRoles: ['admin', 'user'],
    purpose: 'Nhận nội dung tài liệu (TXT/DOCX/PDF đã tách chữ), chuẩn hóa đánh số dòng và lưu tài liệu nguồn.',
    steps: [
      'Nhận tệp/văn bản qua Webhook',
      'Kiểm tra nội dung rỗng và làm sạch dòng',
      'Đánh số từng dòng làm tọa độ dẫn chứng',
      'Lưu tài liệu và lịch sử vào PostgreSQL',
    ],
  },
  {
    code: 'WF02',
    name: 'Trích xuất điều khoản hợp đồng',
    phase: 1,
    phaseTitle: 'Tiếp nhận & Rà soát sơ bộ',
    owner: 'Bộ phận Pháp chế · Tiếp nhận & Rà soát',
    page: 'upload',
    webhookPath: 'legalflow-wf02-v3',
    allowedRoles: ['admin', 'user'],
    purpose: 'Bóc tách văn bản hợp đồng thành cấu trúc Điều 1..N kèm số dòng bắt đầu/kết thúc và lưu vào bảng contract_clauses.',
    steps: [
      'Nhận danh sách dòng đã chuẩn hóa từ WF01',
      'Phân tích cấu trúc Chương / Điều / Mục',
      'Xác định tọa độ startLine - endLine',
      'Lưu điều khoản vào contract_clauses',
    ],
  },
  {
    code: 'WF03',
    name: 'Phân tích điều khoản & rủi ro hợp đồng',
    phase: 1,
    phaseTitle: 'Tiếp nhận & Rà soát sơ bộ',
    owner: 'Bộ phận Pháp chế · Tiếp nhận & Rà soát',
    page: 'contracts',
    webhookPath: 'legalflow-wf03-groq-v1',
    allowedRoles: ['admin', 'user'],
    purpose: 'Sử dụng AI Groq rà soát các điều khoản bất lợi, trần phạt vượt luật định hoặc thiếu điều khoản trọng yếu và lưu vào contract_risk_reviews.',
    steps: [
      'Nhận danh sách điều khoản hợp đồng',
      'Gọi AI Groq phân tích rủi ro pháp lý',
      'Kiểm chứng trích dẫn từ văn bản gốc',
      'Lưu kết quả rà soát vào contract_risk_reviews',
    ],
  },
  {
    code: 'WF04',
    name: 'Soạn thảo hợp đồng từ mẫu chuẩn',
    phase: 2,
    phaseTitle: 'Soạn thảo & Quản trị phiên bản',
    owner: 'Bộ phận Pháp chế · Soạn thảo & Phiên bản',
    page: 'studio',
    webhookPath: 'wf04-contract-draft-v2',
    allowedRoles: ['admin', 'user'],
    purpose: 'Nạp mẫu hợp đồng từ contract_templates, ánh xạ biến thông tin các bên và tạo bản nháp lưu vào contract_drafts.',
    steps: [
      'Đọc template từ public.contract_templates',
      'Thay thế placeholder và kiểm tra trường bắt buộc',
      'Lưu bản nháp vào public.contract_drafts',
      'Trả nội dung xem trước về Studio',
    ],
  },
  {
    code: 'WF05',
    name: 'Tóm tắt, phân loại & gắn nhãn hợp đồng',
    phase: 2,
    phaseTitle: 'Soạn thảo & Quản trị phiên bản',
    owner: 'Bộ phận Pháp chế · Soạn thảo & Phiên bản',
    page: 'studio',
    webhookPath: 'legalflow-wf05-summary-v2',
    allowedRoles: ['admin', 'user'],
    purpose: 'Tóm tắt nội dung cốt lõi, trích xuất quyền/nghĩa vụ, đánh giá mức rủi ro sơ bộ và lưu vào contract_summaries.',
    steps: [
      'Nạp nội dung từ contractId/draftId hoặc văn bản nhập tay',
      'Gọi Groq AI phân tích và gắn nhãn',
      'Validate cấu trúc JSON trả về',
      'Lưu kết quả vào public.contract_summaries',
    ],
  },
  {
    code: 'WF06',
    name: 'So sánh phiên bản hợp đồng',
    phase: 2,
    phaseTitle: 'Soạn thảo & Quản trị phiên bản',
    owner: 'Bộ phận Pháp chế · Soạn thảo & Phiên bản',
    page: 'studio',
    webhookPath: 'legalflow-wf06-compare',
    allowedRoles: ['admin', 'user'],
    purpose: 'Đối chiếu 2 phiên bản hợp đồng/bản nháp, liệt kê điều khoản thêm/xóa/sửa, đánh giá tác động rủi ro và lưu vào contract_comparisons.',
    steps: [
      'Tải nội dung V1 và V2 từ DB hoặc văn bản trực tiếp',
      'Tính thống kê diff & gửi Groq AI phân tích thay đổi',
      'Tổng hợp danh sách thêm / xóa / sửa điều khoản',
      'Lưu kết quả đối chiếu vào contract_comparisons',
    ],
  },
  {
    code: 'WF07',
    name: 'Thu thập văn bản pháp luật chính thống',
    phase: 3,
    phaseTitle: 'Giám sát pháp lý & Tác động',
    owner: 'Bộ phận Pháp chế · Cập nhật pháp luật',
    page: 'laws',
    webhookPath: 'wf07-legal-collection',
    allowedRoles: ['admin', 'user'],
    purpose: 'Đồng bộ chi tiết văn bản từ dulieuphapluat.vn, trích xuất nguồn chính thống qua Tavily và lưu vào bảng laws.',
    steps: [
      'Lấy chi tiết văn bản qua Backend API /api/legal-documents',
      'Truy vấn trích xuất nguồn chính thống qua Tavily',
      'Chuẩn hóa metadata và nội dung trích xuất',
      'Lưu hoặc cập nhật vào PostgreSQL bảng laws',
    ],
  },
  {
    code: 'WF08',
    name: 'Tóm tắt văn bản pháp luật bằng AI',
    phase: 3,
    phaseTitle: 'Giám sát pháp lý & Tác động',
    owner: 'Bộ phận Pháp chế · Cập nhật pháp luật',
    page: 'laws',
    webhookPath: 'wf08-law-summary',
    allowedRoles: ['admin', 'user'],
    purpose: 'Tóm tắt văn bản đã trích xuất bằng GroqCloud, đối chiếu trích dẫn nguyên văn từ nguồn Tavily và lưu vào bảng laws.',
    steps: [
      'Tải nội dung đã xác minh từ PostgreSQL',
      'Gọi GroqCloud tạo tóm tắt & điểm mới kèm trích dẫn',
      'Backend xác minh trích dẫn tồn tại trong văn bản nguồn',
      'Cập nhật summary_status = SUMMARIZED',
    ],
  },
  {
    code: 'WF09',
    name: 'Phân tích tác động văn bản pháp luật lên hợp đồng',
    phase: 3,
    phaseTitle: 'Giám sát pháp lý & Tác động',
    owner: 'Bộ phận Pháp chế · Cập nhật pháp luật',
    page: 'laws',
    webhookPath: 'wf09-impact-analysis',
    allowedRoles: ['admin', 'user'],
    purpose: 'Quét danh mục hợp đồng đang hiệu lực đối chiếu văn bản luật mới, phân loại HIGH/MEDIUM/LOW và gửi cảnh báo rủi ro cao sang WF12.',
    steps: [
      'Lấy ngữ cảnh luật & danh sách hợp đồng đang hiệu lực',
      'AI/Rule sàng lọc mức độ ảnh hưởng từng hợp đồng',
      'Lưu kết quả vào contract_law_impacts',
      'Đẩy cảnh báo HIGH risk sang hub WF12',
    ],
  },
  {
    code: 'WF10',
    name: 'Kiểm tra checklist tuân thủ hợp đồng',
    phase: 4,
    phaseTitle: 'Tuân thủ, Thời hạn & Cảnh báo',
    owner: 'Bộ phận Tuân thủ & Tài chính',
    page: 'compliance',
    webhookPath: 'wf10-compliance-check',
    allowedRoles: ['admin', 'user'],
    purpose: 'Kiểm tra hợp đồng theo bộ tiêu chí pháp lý (trần phạt 8%, VNĐ, thẩm quyền ký, NDA...) và lưu vào contract_compliance_checks.',
    steps: [
      'Nhận nội dung hợp đồng và bộ tiêu chí đánh giá',
      'Kiểm tra tự động & đối chiếu keyword/AI',
      'Ghi nhận Pass / Warning / Fail kèm bằng chứng',
      'Lưu kết quả vào contract_compliance_checks',
    ],
  },
  {
    code: 'WF11',
    name: 'Theo dõi thời hạn & nghĩa vụ hợp đồng',
    phase: 4,
    phaseTitle: 'Tuân thủ, Thời hạn & Cảnh báo',
    owner: 'Bộ phận Tuân thủ & Tài chính',
    page: 'deadlines',
    webhookPath: 'wf11-deadlines-extract',
    allowedRoles: ['admin', 'user'],
    purpose: 'Trích xuất mốc thanh toán, nghiệm thu, bảo hành, gia hạn và đồng bộ danh sách nghĩa vụ vào contract_obligations.',
    steps: [
      'Nhận nội dung hợp đồng hoặc yêu cầu đồng bộ',
      'Trích xuất nghĩa vụ & hạn hoàn thành',
      'Tính mức độ khẩn cấp theo ngày hiện tại',
      'Lưu hoặc cập nhật vào contract_obligations',
    ],
  },
  {
    code: 'WF12',
    name: 'Tổng hợp cảnh báo & báo cáo điều hành',
    phase: 4,
    phaseTitle: 'Tuân thủ, Thời hạn & Cảnh báo',
    owner: 'Bộ phận Tuân thủ & Tài chính',
    page: 'reports',
    webhookPath: 'wf12-alert-ingestion',
    allowedRoles: ['admin', 'user'],
    purpose: 'Tổng hợp cảnh báo từ tuân thủ (WF10), thời hạn (WF11), tác động luật (WF09) và kê khai (WF14) vào contract_alerts và tạo báo cáo điều hành.',
    steps: [
      'Quét nghĩa vụ quá hạn/sắp hạn, vi phạm tuân thủ, tác động luật và kê khai',
      'Sinh cảnh báo chuẩn hóa kèm khuyến nghị',
      'Lưu vào contract_alerts (bảo toàn trạng thái đang xử lý/đã xử lý)',
      'Trả báo cáo tổng hợp thực tế về Dashboard & Reports',
    ],
  },
  {
    code: 'WF14',
    name: 'Kê khai bắt buộc định kỳ (Thuế, BHXH, Lao động)',
    phase: 4,
    phaseTitle: 'Tuân thủ, Thời hạn & Cảnh báo',
    owner: 'Bộ phận Tuân thủ & Tài chính',
    page: 'declarations',
    webhookPath: 'wf14-declarations-check',
    allowedRoles: ['admin', 'user'],
    purpose: 'Kiểm tra đủ tài liệu đính kèm của hồ sơ kê khai định kỳ, tính số ngày còn lại theo UTC+7 và đẩy cảnh báo quá hạn/sắp hạn.',
    steps: [
      'Đọc danh sách tờ khai từ mandatory_declarations',
      'Kiểm tra checklist tài liệu bắt buộc trước khi nộp',
      'Phân loại trễ hạn / cần gấp / sẵn sàng nộp',
      'Đồng bộ cảnh báo & đề xuất hành động',
    ],
  },
];

const WORKFLOW_MAP = new Map(WORKFLOW_CATALOG.map((w) => [w.code, w]));

function toByteStringHeader(value) {
  const str = String(value ?? '');
  return /^[\x00-\xff]*$/.test(str) ? str : encodeURIComponent(str);
}

function getValidatedHeaderSecret(envName) {
  const value = process.env[envName]?.trim();
  if (!value) return '';
  if (!/^[\x00-\xff]+$/.test(value)) {
    throw new HttpError(
      500,
      `Biến môi trường ${envName} trên máy chủ chứa ký tự không hợp lệ (có dấu tiếng Việt hoặc Unicode). Vui lòng kiểm tra và nhập lại đúng giá trị trên Vercel.`,
      'INVALID_SERVER_CONFIG',
    );
  }
  return value;
}

function getN8nBaseUrl() {
  return (process.env.N8N_URL || process.env.N8N_INTERNAL_URL || 'http://n8n:5678').replace(/\/+$/, '');
}

async function checkN8nHealth() {
  const baseUrl = getN8nBaseUrl();
  try {
    const resp = await fetch(`${baseUrl}/healthz`, {
      signal: AbortSignal.timeout(2500),
    });
    if (!resp.ok) return { online: false, statusCode: resp.status, url: baseUrl };
    const body = await resp.json().catch(() => ({}));
    return { online: body?.status === 'ok' || resp.ok, statusCode: resp.status, url: baseUrl };
  } catch (err) {
    return { online: false, error: err.message, url: baseUrl };
  }
}

function summarizeJsonForDb(value, maxBytes = 8000) {
  const safe = value === undefined ? {} : value;
  let serialized = '';
  try {
    serialized = JSON.stringify(safe);
  } catch {
    return JSON.stringify({ _unserializable: true });
  }
  if (serialized.length <= maxBytes) {
    return serialized;
  }
  const previewBudget = Math.max(128, maxBytes - 200);
  return JSON.stringify({
    _truncated: true,
    originalLength: serialized.length,
    preview: serialized.slice(0, previewBudget),
  });
}

function extractWorkflowErrorMessage(parsedBody, statusCode, code) {
  const primary = Array.isArray(parsedBody) ? (parsedBody[0]?.json || parsedBody[0] || {}) : parsedBody;
  if (typeof primary?.message === 'string' && primary.message.trim()) {
    return primary.message.trim();
  }
  if (typeof primary?.error === 'string' && primary.error.trim()) {
    return primary.error.trim();
  }
  if (primary?.error && typeof primary.error === 'object') {
    if (typeof primary.error.message === 'string' && primary.error.message.trim()) {
      return primary.error.message.trim();
    }
    try {
      return JSON.stringify(primary.error);
    } catch {
      // fall through to default
    }
  }
  return `n8n trả mã HTTP ${statusCode} cho ${code}.`;
}

function createWorkflowsRouter() {
  const router = express.Router();

  router.get('/api/audit-logs', requireAuth, asyncRoute(async (req, res) => {
    const userId = getScopeUserId(req);
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 20, 1), 100);
    const workflowCode = req.query.workflowCode ? String(req.query.workflowCode).trim().toUpperCase() : null;
    const conditions = ['($1::text IS NULL OR user_id = $1)'];
    const params = [userId];
    if (workflowCode) {
      params.push(workflowCode);
      conditions.push(`workflow_code = $${params.length}`);
    }

    const { rows } = await pool.query(
      `SELECT id, workflow_code AS "workflowCode", event_type AS "eventType", status,
              message, payload,
              TO_CHAR(created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD HH24:MI') AS "time",
              created_at AS "createdAt"
       FROM system_audit_logs
       WHERE ${conditions.join(' AND ')}
       ORDER BY id DESC
       LIMIT ${limit}`,
      params,
    );
    res.json(rows.map((r) => ({ ...r, payload: parseJson(r.payload, {}) })));
  }));

  router.get('/api/workflows/catalog', requireAuth, requireRole('admin', 'user'), asyncRoute(async (req, res) => {
    const userId = getScopeUserId(req);
    const effectiveRole = req.user.role === 'admin' ? 'admin' : 'user';
    const [n8nHealth, aiHealth, latestRunsRes, recentRunsRes] = await Promise.all([
      checkN8nHealth(),
      checkAiHealth(),
      pool.query(`
        SELECT DISTINCT ON (workflow_code)
          id, workflow_code AS "workflowCode", trigger_source AS "triggerSource",
          status, input_summary AS "inputSummary", output_summary AS "outputSummary",
          error_message AS "errorMessage", duration_ms AS "durationMs",
          executed_by AS "executedBy",
          TO_CHAR(started_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD HH24:MI:SS') AS "startedAt",
          TO_CHAR(finished_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD HH24:MI:SS') AS "finishedAt"
        FROM workflow_runs
        WHERE ($1::text IS NULL OR user_id = $1)
        ORDER BY workflow_code, started_at DESC
      `, [userId]),
      pool.query(`
        SELECT id, workflow_code AS "workflowCode", trigger_source AS "triggerSource",
               status, input_summary AS "inputSummary", output_summary AS "outputSummary",
               error_message AS "errorMessage", duration_ms AS "durationMs",
               executed_by AS "executedBy",
               TO_CHAR(started_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD HH24:MI:SS') AS "startedAt",
               TO_CHAR(finished_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD HH24:MI:SS') AS "finishedAt"
        FROM workflow_runs
        WHERE ($1::text IS NULL OR user_id = $1)
        ORDER BY started_at DESC
        LIMIT 30
      `, [userId]),
    ]);

    const latestByCode = new Map(latestRunsRes.rows.map((r) => [r.workflowCode, r]));
    const workflows = WORKFLOW_CATALOG
      .filter((wf) => wf.allowedRoles.includes(effectiveRole))
      .map((wf) => ({
        ...wf,
        aiSupported: AI_WORKFLOW_CODES.has(wf.code),
        lastRun: latestByCode.get(wf.code) || null,
      }));

    res.json({
      n8n: n8nHealth,
      aiEngine: aiHealth,
      mode: getAiWorkflowMode(),
      note: 'Hệ thống hỗ trợ 13 luồng nghiệp vụ WF01–WF12 và WF14 (tích hợp AI tự huấn luyện cục bộ thay/dự phòng cho Groq).',
      workflows,
      recentRuns: recentRunsRes.rows,
    });
  }));

  router.get('/api/workflows/runs', requireAuth, requireRole('admin', 'user'), asyncRoute(async (req, res) => {
    const userId = getScopeUserId(req);
    const code = req.query.workflowCode ? String(req.query.workflowCode).trim().toUpperCase() : null;
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 40, 1), 100);
    const conditions = ['($1::text IS NULL OR user_id = $1)'];
    const params = [userId];
    if (code) {
      params.push(code);
      conditions.push(`workflow_code = $${params.length}`);
    }
    const { rows } = await pool.query(
      `SELECT id, workflow_code AS "workflowCode", trigger_source AS "triggerSource",
              status, input_summary AS "inputSummary", output_summary AS "outputSummary",
              error_message AS "errorMessage", duration_ms AS "durationMs",
              executed_by AS "executedBy",
              TO_CHAR(started_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD HH24:MI:SS') AS "startedAt",
              TO_CHAR(finished_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD HH24:MI:SS') AS "finishedAt"
       FROM workflow_runs
       WHERE ${conditions.join(' AND ')}
       ORDER BY started_at DESC
       LIMIT ${limit}`,
      params,
    );
    res.json(rows);
  }));

  // Secured n8n workflow execution gateway
  router.post('/api/workflows/:code/execute', requireAuth, requireRole('admin', 'user'), asyncRoute(async (req, res) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    const wf = WORKFLOW_MAP.get(code);
    if (!wf) {
      throw new HttpError(404, `Không tìm thấy quy trình ${code}.`, 'WORKFLOW_NOT_FOUND');
    }
    const effectiveRole = req.user.role === 'admin' ? 'admin' : 'user';
    if (!wf.allowedRoles.includes(effectiveRole)) {
      throw new HttpError(403, `Vai trò "${effectiveRole}" không được phép kích hoạt ${code}.`, 'FORBIDDEN_ROLE');
    }

    const userId = getScopeUserId(req);
    const bodyObj = (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) ? req.body : {};
    const payload = userId && !req.user.isService
      ? { ...bodyObj, userId }
      : { ...(userId ? { userId } : {}), ...bodyObj };
    const timeoutConfig = code === 'WF08'
      ? { defaultMs: 180000, maxMs: 240000 }
      : { defaultMs: 90000, maxMs: 180000 };
    const requestedTimeout = Math.min(
      Math.max(Number(req.query.timeoutMs) || timeoutConfig.defaultMs, 5000),
      timeoutConfig.maxMs,
    );
    const timeoutMs = process.env.VERCEL ? Math.min(requestedTimeout, 45000) : requestedTimeout;
    const runId = `run-${randomUUID().slice(0, 12)}`;
    const startedMs = Date.now();

    await pool.query(
      `INSERT INTO workflow_runs (id, user_id, workflow_code, trigger_source, status, input_summary, executed_by)
       VALUES ($1, $2, $3, $4, 'RUNNING', $5::jsonb, $6)`,
      [
        runId,
        userId,
        code,
        String(req.get('x-trigger-source') || 'UI').slice(0, 50),
        summarizeJsonForDb(payload, 8000),
        req.user.username,
      ],
    );

    const mode = getAiWorkflowMode();
    const canUseAi = AI_WORKFLOW_CODES.has(code) && mode !== 'n8n_only';
    const hasConfiguredN8n = Boolean(String(process.env.N8N_URL || process.env.N8N_INTERNAL_URL || '').trim());

    async function completeRunWithResult(resultData, engineName, logSummary) {
      const durationMs = Date.now() - startedMs;
      await pool.query(
        `UPDATE workflow_runs
         SET status = 'SUCCESS', output_summary = $2::jsonb, duration_ms = $3, finished_at = CURRENT_TIMESTAMP
         WHERE id = $1`,
        [runId, summarizeJsonForDb(resultData, 16000), durationMs],
      );
      await writeAuditLog(pool, code, 'WORKFLOW_EXECUTED', 'SUCCESS', `${logSummary} (${durationMs}ms)`, {
        runId,
        engine: engineName,
        by: req.user.username,
      }, userId);
      return res.json({
        ok: true,
        runId,
        workflowCode: code,
        engine: engineName,
        durationMs,
        data: resultData,
      });
    }

    async function completeWithAi() {
      const aiResult = await executeAiWorkflow(code, payload, {
        userId,
        username: req.user.username,
      });
      return completeRunWithResult(aiResult, 'legalflow-ai', `Thực thi ${code} thành công qua AI tự huấn luyện`);
    }

    async function completeLocalWf07() {
      const wf07Result = await ingestLawByApiDocId(payload.apiDocId, userId, req.user.username);
      return completeRunWithResult(wf07Result, 'legalflow-backend', 'Thực thi WF07 thành công qua Backend Tavily/API');
    }

    async function failWorkflowRun(errMsg, outputSummary = null) {
      const durationMs = Date.now() - startedMs;
      await pool.query(
        `UPDATE workflow_runs
         SET status = 'FAILED', error_message = $2, output_summary = $3::jsonb, duration_ms = $4, finished_at = CURRENT_TIMESTAMP
         WHERE id = $1`,
        [runId, errMsg, outputSummary ? summarizeJsonForDb(outputSummary, 16000) : null, durationMs],
      );
      await writeAuditLog(pool, code, 'WORKFLOW_EXECUTE_FAILED', 'FAILED', errMsg, { runId, by: req.user.username }, userId);
    }

    if (code === 'WF07' && mode !== 'n8n_only') {
      const n8nReady = hasConfiguredN8n ? (await checkN8nHealth()).online : false;
      if (!n8nReady) {
        try {
          return await completeLocalWf07();
        } catch (wf07Err) {
          await failWorkflowRun(wf07Err.message);
          throw wf07Err;
        }
      }
    }

    if (canUseAi && mode === 'ai_primary') {
      try {
        return await completeWithAi();
      } catch (aiErr) {
        const isConnectivityErr = aiErr?.code === 'AI_SERVICE_UNREACHABLE' || aiErr?.code === 'AI_SERVICE_TIMEOUT';
        if (isConnectivityErr && hasConfiguredN8n) {
          const n8nHealth = await checkN8nHealth();
          if (n8nHealth.online) {
            console.warn(`[${code}] AI Service unreachable, attempting n8n fallback:`, aiErr.message);
          } else {
            const combinedMsg = `${aiErr.message} Đồng thời n8n Engine tại ${n8nHealth.url} cũng không kết nối được (${n8nHealth.error || 'unreachable'}).`;
            await failWorkflowRun(combinedMsg);
            throw new HttpError(503, combinedMsg, 'AI_AND_N8N_UNREACHABLE');
          }
        } else {
          await failWorkflowRun(aiErr.message);
          throw aiErr;
        }
      }
    }

    const n8nBaseUrl = getN8nBaseUrl();
    if (hasConfiguredN8n) {
      const n8nHealth = await checkN8nHealth();
      if (!n8nHealth.online) {
        if (code === 'WF07' && mode !== 'n8n_only') {
          try {
            return await completeLocalWf07();
          } catch (wf07Err) {
            await failWorkflowRun(wf07Err.message);
            throw wf07Err;
          }
        }
        if (canUseAi) {
          try {
            return await completeWithAi();
          } catch (aiErr) {
            await failWorkflowRun(aiErr.message);
            throw aiErr;
          }
        }
        const fastErrMsg = `Không kết nối được n8n Engine tại ${n8nBaseUrl} (${n8nHealth.error || 'unreachable'}).`;
        await failWorkflowRun(fastErrMsg);
        throw new HttpError(503, fastErrMsg, 'N8N_UNREACHABLE');
      }
    }
    const targetUrl = `${n8nBaseUrl}/webhook/${wf.webhookPath}`;
    const headers = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'x-legalflow-triggered-by': toByteStringHeader(req.user.username),
      ...(userId ? { 'x-legalflow-user-id': toByteStringHeader(userId) } : {}),
    };
    const webhookSecret = getValidatedHeaderSecret('N8N_WEBHOOK_SECRET');
    if (webhookSecret) {
      headers['x-n8n-webhook-secret'] = webhookSecret;
    }
    const internalSecret = getValidatedHeaderSecret('INTERNAL_API_SECRET');
    if (internalSecret) {
      headers['x-legalflow-internal-key'] = internalSecret;
    }

    let n8nResp;
    let rawText = '';
    try {
      n8nResp = await fetch(targetUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(timeoutMs),
      });
      rawText = await n8nResp.text();
    } catch (err) {
      if (code === 'WF07' && mode !== 'n8n_only') {
        try {
          return await completeLocalWf07();
        } catch (wf07Err) {
          await failWorkflowRun(wf07Err.message);
          throw wf07Err;
        }
      }
      if (canUseAi) {
        try {
          return await completeWithAi();
        } catch (aiErr) {
          await failWorkflowRun(aiErr.message);
          throw aiErr;
        }
      }
      const isTimeout = err.name === 'TimeoutError' || err.name === 'AbortError';
      const errMsg = isTimeout
        ? `Webhook ${code} quá thời gian chờ (${Math.round(timeoutMs / 1000)}s).`
        : `Không kết nối được n8n Engine tại ${n8nBaseUrl} (${err.cause?.code || err.message}).`;

      await failWorkflowRun(errMsg);
      throw new HttpError(isTimeout ? 504 : 502, errMsg, 'N8N_UNREACHABLE');
    }

    let parsedBody = {};
    if (rawText) {
      try {
        parsedBody = JSON.parse(rawText);
      } catch {
        parsedBody = { raw: rawText.slice(0, 2000) };
      }
    }

    const durationMs = Date.now() - startedMs;
    const primaryBody = Array.isArray(parsedBody) ? (parsedBody[0]?.json || parsedBody[0] || {}) : parsedBody;
    const isExplicitFailure = !n8nResp.ok
      || primaryBody?.ok === false
      || primaryBody?.success === false
      || primaryBody?.status === 'ERROR'
      || primaryBody?.status === 'FAILED';

    if (isExplicitFailure) {
      const errMsg = extractWorkflowErrorMessage(parsedBody, n8nResp.status, code);
      const isUpstreamAuthOrMissing = [401, 403, 404].includes(n8nResp.status);
      if (code === 'WF07' && mode !== 'n8n_only' && (n8nResp.status >= 500 || isUpstreamAuthOrMissing)) {
        try {
          console.warn(`[WF07] n8n returned HTTP ${n8nResp.status}, falling back to local WF07 ingest:`, errMsg);
          return await completeLocalWf07();
        } catch (wf07Err) {
          await failWorkflowRun(wf07Err.message);
          throw wf07Err;
        }
      }
      const isAiUpstreamErr = n8nResp.status >= 500 || /groq|429|413|rate_limit|tpm|json/i.test(errMsg);
      if (canUseAi && (isAiUpstreamErr || (isUpstreamAuthOrMissing && mode !== 'n8n_only'))) {
        try {
          return await completeWithAi();
        } catch (aiErr) {
          await failWorkflowRun(aiErr.message);
          throw aiErr;
        }
      }
      await failWorkflowRun(errMsg, parsedBody);
      throw new HttpError(mapUpstreamHttpStatus(n8nResp.status), errMsg, 'N8N_WORKFLOW_FAILED');
    }

    await pool.query(
      `UPDATE workflow_runs
       SET status = 'SUCCESS', output_summary = $2::jsonb, duration_ms = $3, finished_at = CURRENT_TIMESTAMP
       WHERE id = $1`,
      [runId, summarizeJsonForDb(parsedBody, 16000), durationMs],
    );
    await writeAuditLog(pool, code, 'WORKFLOW_EXECUTED', 'SUCCESS', `Thực thi ${code} thành công (${durationMs}ms)`, {
      runId,
      by: req.user.username,
    }, userId);

    res.json({
      ok: true,
      runId,
      workflowCode: code,
      durationMs,
      data: parsedBody,
    });
  }));

  return router;
}

module.exports = {
  WORKFLOW_CATALOG,
  checkN8nHealth,
  summarizeJsonForDb,
  extractWorkflowErrorMessage,
  createWorkflowsRouter,
};
