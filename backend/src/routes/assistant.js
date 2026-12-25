const express = require('express');
const { pool, HttpError, asyncRoute, parseJson } = require('../db');
const { getScopeUserId, requireAuth } = require('../auth');
const { checkAiHealth, callAiEndpoint, callAiFileIngest, getAiWorkflowMode } = require('../aiClient');

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

function todayVnIso() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function calcDaysRemaining(dueIso, todayIso) {
  const a = Date.parse(`${dueIso}T00:00:00Z`);
  const b = Date.parse(`${todayIso}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return 15;
  return Math.round((a - b) / 86400000);
}

function normalizeLawLookup(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const LAW_LOOKUP_STOPWORDS = new Set([
  'luat', 'nghi', 'dinh', 'thong', 'quyet', 'hop', 'dong', 'theo', 'quy', 'cua',
  'ban', 'hanh', 'huong', 'dan', 'noi', 'dung', 'moi', 'hien', 'nay', 'trong',
  'nhung', 'duoc', 'loai', 'khong', 'viec', 'cac', 'cho', 'voi', 'tai', 'bo',
]);

function selectLawForMessage(laws, requestedLawId, message) {
  if (!Array.isArray(laws) || !laws.length) {
    return { targetLaw: null, inferredCode: '' };
  }
  if (requestedLawId) {
    const exact = laws.find((l) => l.id === requestedLawId);
    if (exact) return { targetLaw: exact, inferredCode: exact.code || '' };
  }

  const msgNorm = normalizeLawLookup(message);
  const codeRefMatch = String(message || '').match(/\b\d{1,4}\s*\/\s*\d{4}\s*\/\s*[A-Za-zÀ-Ỹà-ỹ0-9-]+\b/i);
  const inferredCode = codeRefMatch ? codeRefMatch[0].replace(/\s+/g, '').toUpperCase() : '';
  const inferredCodeNorm = normalizeLawLookup(inferredCode);

  for (const law of laws) {
    const lCodeNorm = normalizeLawLookup(law.code);
    if (lCodeNorm && (msgNorm.includes(lCodeNorm) || (inferredCodeNorm && lCodeNorm === inferredCodeNorm))) {
      return { targetLaw: law, inferredCode: law.code || '' };
    }
    const numYear = lCodeNorm.match(/^\d{1,4}\/\d{4}/)?.[0];
    if (numYear && msgNorm.includes(numYear)) {
      return { targetLaw: law, inferredCode: law.code || '' };
    }
  }

  if (inferredCode) {
    return { targetLaw: null, inferredCode };
  }

  const explicitLawPhrase = /\b(nghị\s*định|thông\s*tư|bộ\s*luật|luật\s+[a-zđà-ỹ]{3,}|dữ\s*liệu\s*cá\s*nhân)\b/i.test(message);
  const msgWords = new Set(
    msgNorm
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3 && !/^\d+$/.test(w) && !LAW_LOOKUP_STOPWORDS.has(w)),
  );
  let bestLaw = null;
  let bestScore = 0;
  for (const law of laws) {
    const hay = normalizeLawLookup(`${law.title || ''} ${law.field || ''}`);
    const lawWords = [
      ...new Set(
        hay
          .split(/[^a-z0-9]+/)
          .filter((w) => w.length >= 3 && !/^\d+$/.test(w) && !LAW_LOOKUP_STOPWORDS.has(w)),
      ),
    ];
    const overlap = lawWords.filter((w) => msgWords.has(w)).length;
    if (overlap > bestScore) {
      bestScore = overlap;
      bestLaw = law;
    }
  }

  if (bestLaw && bestScore >= 2) {
    return { targetLaw: bestLaw, inferredCode: bestLaw.code || '' };
  }
  if (explicitLawPhrase) {
    return { targetLaw: null, inferredCode: '' };
  }
  return { targetLaw: laws[0], inferredCode: laws[0].code || '' };
}

function createAssistantRouter() {
  const router = express.Router();

  router.get('/api/assistant/status', requireAuth, asyncRoute(async (_req, res) => {
    const ai = await checkAiHealth();
    res.json({
      ok: true,
      online: ai.online,
      configured: ai.configured,
      modelsReady: ai.modelsReady,
      modelVersion: ai.modelVersion,
      mode: getAiWorkflowMode(),
    });
  }));

  router.post('/api/assistant/extract-file', requireAuth, asyncRoute(async (req, res) => {
    const fileName = String(req.body?.fileName || '').trim();
    const mimeType = String(req.body?.mimeType || 'application/octet-stream').trim();
    const contentBase64 = String(req.body?.contentBase64 || '').trim();

    if (!fileName || !contentBase64) {
      throw new HttpError(400, 'Thiếu tên tệp hoặc dữ liệu tệp tải lên.', 'INVALID_UPLOAD_FILE');
    }

    const cleanB64 = contentBase64.includes(',') ? contentBase64.split(',').pop() : contentBase64;
    const buffer = Buffer.from(cleanB64, 'base64');
    if (!buffer.length || buffer.length > MAX_UPLOAD_BYTES) {
      throw new HttpError(400, 'Kích thước tệp phải lớn hơn 0 và không vượt quá 10 MiB.', 'INVALID_UPLOAD_SIZE');
    }

    const extracted = await callAiFileIngest(buffer, fileName, mimeType);
    res.json({
      ok: true,
      fileName: extracted.fileName || fileName,
      format: extracted.format || '',
      usedOcr: Boolean(extracted.usedOcr),
      pageCount: Number(extracted.pageCount) || 1,
      lineCount: Number(extracted.lineCount) || 0,
      text: extracted.text || '',
    });
  }));

  router.post('/api/assistant/chat', requireAuth, asyncRoute(async (req, res) => {
    const message = String(req.body?.message || '').trim();
    if (message.length < 2) {
      throw new HttpError(400, 'Vui lòng nhập câu hỏi tối thiểu 2 ký tự.', 'INVALID_CHAT_MESSAGE');
    }

    const userId = getScopeUserId(req);
    const requestedContractId = req.body?.contractId ? String(req.body.contractId).trim() : '';
    const requestedLawId = req.body?.lawId ? String(req.body.lawId).trim() : '';
    const currentPage = String(req.body?.currentPage || '').trim().slice(0, 60);
    const todayIso = todayVnIso();

    let contractsRes;
    let alertsRes;
    let declarationsRes;
    let lawsRes;
    const dbClient = await pool.connect();
    try {
      contractsRes = await dbClient.query(
        `SELECT id, title, partner, type, stage,
                TO_CHAR(start_date, 'YYYY-MM-DD') AS start,
                TO_CHAR(end_date, 'YYYY-MM-DD') AS "end",
                risk_level AS "riskLevel",
                contract_value AS "contractValue",
                content
         FROM contracts
         WHERE ($1::text IS NULL OR user_id = $1)
         ORDER BY updated_at DESC, created_at DESC
         LIMIT 25`,
        [userId],
      );
      alertsRes = await dbClient.query(
        `SELECT a.alert_id AS id, a.contract_id AS "contractId", a.source AS category,
                a.severity, a.title, COALESCE(a.description, '') AS description,
                a.status, a.legal_basis AS "legalBasis"
         FROM contract_alerts a
         LEFT JOIN contracts c ON c.id = a.contract_id
         WHERE ($1::text IS NULL OR a.user_id = $1 OR c.user_id = $1)
         ORDER BY CASE WHEN a.status = 'resolved' THEN 1 ELSE 0 END,
                  CASE a.severity WHEN 'critical' THEN 0 WHEN 'warning' THEN 1 ELSE 2 END,
                  a.created_at DESC
         LIMIT 40`,
        [userId],
      );
      declarationsRes = await dbClient.query(
        `SELECT declaration_code AS "declarationCode", title, category, authority,
                TO_CHAR(due_date, 'YYYY-MM-DD') AS "dueDate",
                required_documents AS "requiredDocuments", status,
                submitted_at AS "submittedAt"
         FROM mandatory_declarations
         WHERE ($1::text IS NULL OR user_id = $1)
         ORDER BY due_date ASC
         LIMIT 30`,
        [userId],
      );
      lawsRes = await dbClient.query(
        `SELECT id, code, title, field, summary, research_content AS "researchContent", content
         FROM laws
         WHERE ($1::text IS NULL OR user_id = $1)
         ORDER BY updated_at DESC, created_at DESC
         LIMIT 15`,
        [userId],
      );
    } finally {
      dbClient.release();
    }

    const contractsList = contractsRes.rows;
    let activeContractText = typeof req.body?.contractText === 'string' ? req.body.contractText.trim() : '';
    let activeContractTitle = typeof req.body?.contractTitle === 'string' ? req.body.contractTitle.trim() : '';
    let activeContractId = requestedContractId || null;

    if (!activeContractText && requestedContractId) {
      const match = contractsList.find((c) => c.id === requestedContractId);
      if (match) {
        activeContractText = String(match.content || '').trim();
        activeContractTitle = match.title || '';
      }
    }

    // Neu nguoi dung khong chon rieng hop dong nhung go ten hop dong trong cau hoi, tu nap ngu canh hop dong do
    if (!activeContractText && contractsList.length) {
      const msgLow = message.toLowerCase();
      const matchedByTitle = contractsList.find(
        (c) => c.title && c.title.length >= 4 && msgLow.includes(c.title.toLowerCase()),
      );
      if (matchedByTitle) {
        activeContractId = matchedByTitle.id;
        activeContractText = String(matchedByTitle.content || '').trim();
        activeContractTitle = matchedByTitle.title || '';
      }
    }

    let activeLawText = typeof req.body?.lawText === 'string' ? req.body.lawText.trim() : '';
    let activeLawCode = '';
    let activeLawTitle = '';
    if (!activeLawText) {
      const { targetLaw, inferredCode } = selectLawForMessage(lawsRes.rows, requestedLawId, message);
      if (targetLaw) {
        activeLawCode = targetLaw.code || '';
        activeLawTitle = targetLaw.title || '';
        activeLawText = String(targetLaw.researchContent || targetLaw.content || targetLaw.summary || '').trim().slice(0, 60000);
      } else if (inferredCode) {
        activeLawCode = inferredCode;
      }
    }

    const mappedDeclarations = declarationsRes.rows.map((d) => {
      const docs = parseJson(d.requiredDocuments, []);
      const missingDocs = docs.filter((x) => !x || !x.ready).map((x) => x?.name || 'Tài liệu đính kèm');
      return {
        declarationCode: d.declarationCode,
        title: d.title,
        category: d.category,
        daysRemaining: calcDaysRemaining(d.dueDate, todayIso),
        missingDocs,
        checklistPassed: docs.length > 0 && missingDocs.length === 0,
        status: d.status,
        submittedAt: d.submittedAt || null,
      };
    });

    const payloadToAi = {
      message: message.slice(0, 4000),
      contract_text: activeContractText.slice(0, 100000),
      contract_title: activeContractTitle.slice(0, 300),
      law_text: activeLawText.slice(0, 100000),
      law_code: activeLawCode.slice(0, 120),
      law_title: activeLawTitle.slice(0, 300),
      contracts: contractsList.slice(0, 25).map((c) => ({
        id: c.id,
        title: c.title,
        partner: c.partner,
        type: c.type,
        stage: c.stage,
        riskLevel: c.riskLevel,
        content: String(c.content || '').slice(0, 8000),
      })),
      alerts: alertsRes.rows,
      declarations: mappedDeclarations,
      current_page: currentPage,
    };

    const { data, latencyMs } = await callAiEndpoint('/v1/chat/assistant', payloadToAi);

    res.json({
      ok: true,
      ...data,
      latencyMs,
      contextUsed: {
        contractId: activeContractId,
        contractTitle: activeContractTitle,
        lawCode: activeLawCode,
        contractsCount: contractsList.length,
        alertsCount: alertsRes.rows.length,
        declarationsCount: mappedDeclarations.length,
      },
    });
  }));

  return router;
}

module.exports = { createAssistantRouter };
