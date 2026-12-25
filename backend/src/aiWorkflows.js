const { randomUUID } = require('node:crypto');
const { pool, HttpError, parseJson, writeAuditLog } = require('./db');
const { callAiEndpoint, getWf08TimeoutMs } = require('./aiClient');
const { isCitationFound } = require('./citationMatcher');

const AI_WORKFLOW_CODES = new Set([
  'WF01', 'WF02', 'WF03', 'WF04', 'WF05', 'WF06',
  'WF08', 'WF09', 'WF10', 'WF11', 'WF12', 'WF14',
]);

const VALID_OBLIGATION_TYPES = new Set(['payment', 'deliverable', 'renewal', 'warranty', 'compliance']);

function todayVnIso() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function addDaysIso(baseIso, deltaDays) {
  const d = new Date(`${baseIso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return baseIso;
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

function calcDaysRemaining(dueIso, todayIso) {
  const a = Date.parse(`${dueIso}T00:00:00Z`);
  const b = Date.parse(`${todayIso}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return 15;
  return Math.round((a - b) / 86400000);
}

function computeUrgency(dueIso, todayIso) {
  const diff = calcDaysRemaining(dueIso, todayIso);
  if (diff < 0) return 'overdue';
  if (diff === 0) return 'due_today';
  if (diff <= 7) return 'due_soon';
  return 'upcoming';
}

function parseViDateToIso(rawText, contractEnd = '', fallbackToday = todayVnIso()) {
  const str = String(rawText || '');
  const isoMatch = str.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (isoMatch) return isoMatch[0];

  const dmMatch = str.match(/\b(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})\b/);
  if (dmMatch) {
    const dd = dmMatch[1].padStart(2, '0');
    const mm = dmMatch[2].padStart(2, '0');
    const yyyy = dmMatch[3];
    return `${yyyy}-${mm}-${dd}`;
  }

  const vnWordMatch = str.match(/ngày\s+(\d{1,2})\s+tháng\s+(\d{1,2})\s+năm\s+(\d{4})/i);
  if (vnWordMatch) {
    return `${vnWordMatch[3]}-${vnWordMatch[2].padStart(2, '0')}-${vnWordMatch[1].padStart(2, '0')}`;
  }

  const dayOfMonth = str.match(/ngày\s+(\d{1,2})\s+hàng\s+tháng/i);
  if (dayOfMonth) {
    const dom = String(Math.min(Math.max(Number(dayOfMonth[1]), 1), 28)).padStart(2, '0');
    return `${fallbackToday.slice(0, 7)}-${dom}`;
  }

  const beforeDays = str.match(/trước[^0-9]{0,12}(\d{1,2})\s*ngày/i);
  if (beforeDays && contractEnd && /^\d{4}-\d{2}-\d{2}$/.test(contractEnd)) {
    return addDaysIso(contractEnd, -Number(beforeDays[1]));
  }

  if (contractEnd && /^\d{4}-\d{2}-\d{2}$/.test(contractEnd)) {
    return contractEnd;
  }
  return addDaysIso(fallbackToday, 14);
}

async function resolveContractText({ contractId, text, lines, clauses, content }, userId) {
  let resolvedText = typeof content === 'string' && content.trim()
    ? content
    : (typeof text === 'string' && text.trim() ? text : '');

  if (!resolvedText && Array.isArray(lines) && lines.length) {
    resolvedText = [...lines]
      .sort((a, b) => Number(a?.number || 0) - Number(b?.number || 0))
      .map((l) => String(l?.text ?? ''))
      .join('\n');
  }

  if (!resolvedText && Array.isArray(clauses) && clauses.length) {
    resolvedText = clauses
      .map((c) => [c.clauseNumber || c.label, c.clauseTitle || c.title, c.clauseContent || c.text].filter(Boolean).join(': '))
      .join('\n');
  }

  let dbContract = null;
  if (contractId) {
    const { rows } = await pool.query(
      `SELECT id, user_id, title, partner, type, stage,
              TO_CHAR(start_date, 'YYYY-MM-DD') AS start,
              TO_CHAR(end_date, 'YYYY-MM-DD') AS "end",
              content, contract_value AS "contractValue", currency
       FROM contracts
       WHERE id = $1 AND ($2::text IS NULL OR user_id = $2)`,
      [String(contractId), userId],
    );
    if (rows.length) {
      dbContract = rows[0];
      if (!resolvedText.trim()) resolvedText = dbContract.content || '';
    } else {
      const drRes = await pool.query(
        `SELECT id, user_id, title, contract_type AS type, preview_content AS content
         FROM contract_drafts
         WHERE id = $1 AND ($2::text IS NULL OR user_id = $2)`,
        [String(contractId), userId],
      );
      if (drRes.rows.length) {
        dbContract = drRes.rows[0];
        if (!resolvedText.trim()) resolvedText = dbContract.content || '';
      }
    }
  }

  return { text: resolvedText.trim(), dbContract };
}

async function upsertAlertRow(clientOrPool, alert, userId) {
  const alertId = String(alert.alertId || alert.id || `ALT-${randomUUID().slice(0, 8).toUpperCase()}`).slice(0, 64);
  const severity = ['critical', 'warning', 'info'].includes(alert.severity) ? alert.severity : 'warning';
  const source = String(alert.source || 'compliance').slice(0, 50);
  const title = String(alert.title || 'Cảnh báo hệ thống').trim().slice(0, 250);
  const description = String(alert.description || title).trim();
  const financialRisk = String(alert.financialRisk || '').trim();
  const legalBasis = String(alert.legalBasis || '').trim();
  const recommendation = String(alert.recommendation || '').trim();
  const assignedTo = String(alert.assignedTo || 'Phòng Pháp chế & Tuân thủ').trim().slice(0, 95);
  const status = ['new', 'in_progress', 'resolved', 'dismissed'].includes(alert.status) ? alert.status : 'new';

  let ownerId = alert.userId || userId || null;
  let validContractId = alert.contractId || null;
  if (validContractId) {
    const cRes = await clientOrPool.query('SELECT id, user_id FROM contracts WHERE id = $1 LIMIT 1', [validContractId]);
    if (!cRes.rows.length) {
      validContractId = null;
    } else if (!ownerId) {
      ownerId = cRes.rows[0].user_id;
    }
  }

  const { rows } = await clientOrPool.query(
    `INSERT INTO contract_alerts (
       alert_id, user_id, contract_id, source, severity, title, description,
       financial_risk, legal_basis, recommendation, assigned_to, status
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
     ON CONFLICT (COALESCE(user_id, ''), alert_id) DO UPDATE
     SET contract_id = COALESCE(EXCLUDED.contract_id, contract_alerts.contract_id),
         source = EXCLUDED.source,
         severity = EXCLUDED.severity,
         title = EXCLUDED.title,
         description = CASE WHEN LENGTH(COALESCE(EXCLUDED.description, '')) > 0 THEN EXCLUDED.description ELSE contract_alerts.description END,
         financial_risk = EXCLUDED.financial_risk,
         legal_basis = EXCLUDED.legal_basis,
         recommendation = EXCLUDED.recommendation,
         assigned_to = COALESCE(NULLIF(EXCLUDED.assigned_to, ''), contract_alerts.assigned_to),
         status = CASE WHEN contract_alerts.status IN ('in_progress', 'resolved', 'dismissed') THEN contract_alerts.status ELSE EXCLUDED.status END
     RETURNING id, alert_id AS "alertId", contract_id AS "contractId", source, severity, title,
               description, financial_risk AS "financialRisk", legal_basis AS "legalBasis",
               recommendation, assigned_to AS "assignedTo", status,
               TO_CHAR(created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD HH24:MI') AS "createdAt"`,
    [alertId, ownerId, validContractId, source, severity, title, description, financialRisk, legalBasis, recommendation, assignedTo, status],
  );
  return rows[0];
}

function mapClauseHintRisk(riskHint) {
  if (!riskHint || riskHint === 'safe_standard') return 'LOW';
  if (riskHint === 'missing_verification') return 'MEDIUM';
  return 'HIGH';
}

async function runWf01(payload, userId, username) {
  const { text, dbContract } = await resolveContractText(payload, userId);
  if (!text) throw new HttpError(400, 'Nội dung tài liệu trống để chuẩn hóa.', 'MISSING_TEXT');
  const fileName = String(payload.fileName || dbContract?.title || 'hop-dong.txt');
  const { data } = await callAiEndpoint('/v1/contracts/ingest', { text, file_name: fileName });
  await writeAuditLog(pool, 'WF01', 'DOCUMENT_INGESTED_AI', 'SUCCESS', `Chuẩn hóa tài liệu "${fileName}" (${data.lineCount} dòng)`, {
    contractId: payload.contractId || null,
    fileName,
    lineCount: data.lineCount,
    by: username,
  }, dbContract?.user_id || userId);
  return { ok: true, contractId: payload.contractId || null, ...data };
}

async function runWf02(payload, userId, username) {
  const contractId = payload.contractId ? String(payload.contractId).trim() : null;
  const { text, dbContract } = await resolveContractText(payload, userId);
  if (text.length < 10) throw new HttpError(400, 'Hợp đồng quá ngắn để tách điều khoản.', 'MISSING_TEXT');

  const { data } = await callAiEndpoint('/v1/contracts/parse-clauses', {
    text,
    title: String(payload.fileName || dbContract?.title || ''),
  });

  const mappedClauses = (Array.isArray(data.clauses) ? data.clauses : []).map((c) => ({
    clauseNumber: c.label || '',
    clauseTitle: c.title || c.sectionNameVi || c.label || 'Điều khoản',
    clauseContent: c.text || '',
    startLine: c.startLine || null,
    endLine: c.endLine || null,
    riskLevel: mapClauseHintRisk(c.riskHint),
    notes: c.sectionNameVi ? `Nhóm AI: ${c.sectionNameVi}` : null,
    label: c.label,
    title: c.title,
    text: c.text,
  }));

  let persistedToDb = false;
  if (contractId && dbContract && mappedClauses.length) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('DELETE FROM contract_clauses WHERE contract_id = $1', [contractId]);
      for (const item of mappedClauses) {
        await client.query(
          `INSERT INTO contract_clauses (contract_id, clause_number, clause_title, clause_content, start_line, end_line, risk_level, notes)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            contractId,
            String(item.clauseNumber || '').slice(0, 50) || null,
            String(item.clauseTitle || 'Điều khoản').slice(0, 255),
            item.clauseContent,
            item.startLine,
            item.endLine,
            item.riskLevel,
            item.notes,
          ],
        );
      }
      await writeAuditLog(client, 'WF02', 'CLAUSES_EXTRACTED_AI', 'SUCCESS', `Tách & lưu ${mappedClauses.length} điều khoản bằng AI tự huấn luyện`, {
        contractId,
        clauseCount: mappedClauses.length,
        by: username,
      }, dbContract.user_id || userId);
      await client.query('COMMIT');
      persistedToDb = true;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  return {
    ok: true,
    contractId,
    clauseCount: mappedClauses.length,
    clauses: mappedClauses,
    warnings: data.warnings || [],
    persistedToDb,
    modelVersion: data.modelVersion,
  };
}

async function runWf03(payload, userId, username) {
  const contractId = payload.contractId ? String(payload.contractId).trim() : null;
  const { text, dbContract } = await resolveContractText(payload, userId);
  if (text.length < 10) {
    throw new HttpError(400, 'Cần nội dung hợp đồng ít nhất 10 ký tự để rà soát rủi ro.', 'MISSING_TEXT');
  }

  const { data } = await callAiEndpoint('/v1/contracts/analyze-risk', {
    text,
    title: String(payload.fileName || dbContract?.title || ''),
  });

  const issues = (Array.isArray(data.issues) ? data.issues : []).map((iss) => ({
    ...iss,
    start_line: iss.line ?? iss.start_line ?? null,
    end_line: iss.line ?? iss.end_line ?? null,
  }));
  const summary = data.summary && typeof data.summary === 'object'
    ? data.summary
    : {
        low: issues.filter((i) => i.severity === 'low').length,
        medium: issues.filter((i) => i.severity === 'medium').length,
        high: issues.filter((i) => i.severity === 'high').length,
      };
  const overallRisk = summary.high > 0 ? 'HIGH' : (summary.medium > 0 ? 'MEDIUM' : 'LOW');
  const modelName = String(data.modelVersion || 'legalflow-ml').slice(0, 100);
  const warning = 'Kết quả hỗ trợ rà soát bởi AI tự huấn luyện LegalFlow; cần chuyên viên xác minh.';

  let reviewId = null;
  let persistedToDb = false;

  if (contractId && dbContract && dbContract.id) {
    const checkContract = await pool.query('SELECT id, user_id FROM contracts WHERE id = $1', [contractId]);
    if (checkContract.rows.length) {
      reviewId = `rev-${randomUUID().slice(0, 12)}`;
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(
          `INSERT INTO contract_risk_reviews (id, contract_id, issues, summary, overall_risk, model_name, notes, reviewed_by)
           VALUES ($1, $2, $3::jsonb, $4::jsonb, $5, $6, $7, $8)`,
          [reviewId, contractId, JSON.stringify(issues), JSON.stringify(summary), overallRisk, modelName, warning, username || 'legalflow-ai'],
        );
        await client.query('UPDATE contracts SET risk_level = $2, updated_at = CURRENT_TIMESTAMP WHERE id = $1', [contractId, overallRisk]);
        await writeAuditLog(client, 'WF03', 'RISK_REVIEW_AI', 'SUCCESS', `Rà soát rủi ro AI tự huấn luyện: ${overallRisk} (${issues.length} lưu ý)`, {
          contractId,
          reviewId,
          overallRisk,
          issueCount: issues.length,
          modelName,
          by: username,
        }, checkContract.rows[0].user_id || userId);
        await client.query('COMMIT');
        persistedToDb = true;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    }
  }

  return {
    ok: true,
    contractId,
    modelName,
    overallRisk,
    issues,
    summary,
    droppedCount: 0,
    persistedToDb,
    reviewId,
    warning,
  };
}

async function runWf04(payload, userId, username) {
  if (!payload || typeof payload !== 'object' || Object.keys(payload).length === 0) {
    throw new HttpError(400, 'Dữ liệu tạo bản nháp hợp đồng (WF04) không được để trống.', 'INVALID_PAYLOAD');
  }

  const rawPartyA = typeof payload.partyA === 'object' ? payload.partyA?.name : payload.partyA;
  const rawPartyB = typeof payload.partyB === 'object' ? payload.partyB?.name : payload.partyB;
  const rawScope = payload.scope;
  const rawTemplateId = payload.templateId;

  if (
    !String(rawPartyA || '').trim() &&
    !String(rawPartyB || '').trim() &&
    !String(rawScope || '').trim() &&
    !String(rawTemplateId || '').trim()
  ) {
    throw new HttpError(
      400,
      'Cần cung cấp ít nhất một trong các thông tin: Bên A, Bên B, phạm vi công việc hoặc mã mẫu hợp đồng.',
      'MISSING_REQUIRED_FIELDS',
    );
  }

  if (payload.contractValue !== undefined && payload.contractValue !== null && payload.contractValue !== '') {
    const parsedVal = Number(payload.contractValue);
    if (!Number.isFinite(parsedVal) || parsedVal < 0) {
      throw new HttpError(400, 'Giá trị hợp đồng không được nhỏ hơn 0.', 'INVALID_CONTRACT_VALUE');
    }
  }

  const contractType = String(payload.contractType || 'SERVICE').toUpperCase().slice(0, 50);
  const partyAName = String(rawPartyA || 'Bên A').trim();
  const partyBName = String(rawPartyB || 'Bên B').trim();
  const scope = String(rawScope || 'Thực hiện dịch vụ theo thỏa thuận.').trim();
  const startDate = payload.startDate ? String(payload.startDate).slice(0, 10) : todayVnIso();
  const endDate = payload.endDate ? String(payload.endDate).slice(0, 10) : null;

  if (endDate && startDate && endDate < startDate) {
    throw new HttpError(400, 'Ngày kết thúc phải từ ngày bắt đầu trở đi.', 'INVALID_DATE_RANGE');
  }

  const contractValue = Number(payload.contractValue) || 0;
  const currency = String(payload.currency || 'VND').slice(0, 10);
  const paymentTerms = String(payload.paymentTerms || 'Thanh toán theo tiến độ nghiệm thu').trim();
  const customNotes = String(payload.customNotes || '').trim();
  const templateId = rawTemplateId ? String(rawTemplateId).trim() : null;

  const tplRes = await pool.query(
    `SELECT id, name, contract_type, template_content
     FROM contract_templates
     WHERE (id = $1 OR contract_type = $2)
       AND (user_id IS NULL OR $3::text IS NULL OR user_id = $3)
     ORDER BY CASE WHEN id = $1 THEN 0 ELSE 1 END
     LIMIT 1`,
    [templateId || '', contractType, userId],
  );

  let previewContent = '';
  let resolvedTemplateId = tplRes.rows[0]?.id || templateId;
  if (tplRes.rows.length) {
    const valStr = contractValue > 0 ? `${contractValue.toLocaleString('vi-VN')} ${currency}` : 'Theo thỏa thuận phụ lục';
    const placeholderValues = {
      partyA: partyAName,
      partyB: partyBName,
      scope,
      contractValue: valStr,
      paymentTerms,
      startDate,
      endDate: endDate || 'Khi hoàn thành nghĩa vụ',
      position: String(payload.position || scope || 'Chuyên viên').trim(),
      workLocation: String(
        payload.workLocation || (typeof payload.partyA === 'object' ? payload.partyA?.address : '') || 'Tại trụ sở Bên A',
      ).trim(),
      contractTerm: String(
        payload.contractTerm || (endDate ? `Từ ngày ${startDate} đến ngày ${endDate}` : 'Không xác định thời hạn'),
      ).trim(),
      salary: String(payload.salary || valStr).trim(),
      allowances: String(payload.allowances || 'Theo quy chế của Công ty').trim(),
      workingHours: String(payload.workingHours || '8 giờ/ngày, 40 giờ/tuần (Thứ Hai - Thứ Sáu)').trim(),
    };

    const extraSources = [payload.fields, payload];
    for (const src of extraSources) {
      if (src && typeof src === 'object') {
        for (const [k, v] of Object.entries(src)) {
          if ((typeof v === 'string' || typeof v === 'number') && String(v).trim() && !(k in placeholderValues)) {
            placeholderValues[k] = String(v).trim();
          }
        }
      }
    }

    previewContent = tplRes.rows[0].template_content.replace(/{{s*([a-zA-Z0-9_]+)s*}}/g, (_, key) => {
      return placeholderValues[key] !== undefined ? String(placeholderValues[key]) : 'Theo thỏa thuận các bên';
    });
    if (customNotes) previewContent += `\n\nGhi chú bổ sung: ${customNotes}`;
  } else {
    const { data } = await callAiEndpoint('/v1/contracts/draft-assist', {
      mode: 'draft',
      contract_type: contractType,
      title: `Hợp đồng ${contractType} - ${partyBName}`,
      party_a: partyAName,
      party_b: partyBName,
      amount_vnd: Math.max(0, Math.round(contractValue)),
      start_date: startDate,
    });
    previewContent = data.draftContent || '';
  }

  const draftId = `DFT-${randomUUID().slice(0, 8).toUpperCase()}`;
  const title = String(payload.title || `Hợp đồng ${contractType} - ${partyBName}`).slice(0, 255);
  const { rows } = await pool.query(
    `INSERT INTO contract_drafts (
       id, user_id, template_id, contract_type, title, party_a, party_b,
       start_date, end_date, contract_value, currency, preview_content, input_data, status, created_by
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb, 'DRAFT', $14)
     RETURNING id, template_id AS "templateId", contract_type AS "contractType", title,
               party_a AS "partyA", party_b AS "partyB",
               TO_CHAR(start_date, 'YYYY-MM-DD') AS "startDate",
               TO_CHAR(end_date, 'YYYY-MM-DD') AS "endDate",
               contract_value AS "contractValue", currency, preview_content AS "previewContent",
               status, created_by AS "createdBy", created_at AS "createdAt"`,
    [
      draftId,
      userId,
      resolvedTemplateId,
      contractType,
      title,
      partyAName.slice(0, 255),
      partyBName.slice(0, 255),
      startDate || null,
      endDate || null,
      contractValue || null,
      currency,
      previewContent,
      JSON.stringify(payload || {}),
      username || 'legalflow-ai',
    ],
  );
  await writeAuditLog(pool, 'WF04', 'DRAFT_GENERATED_AI', 'SUCCESS', `Soạn thảo bản nháp "${title}"`, { draftId, by: username }, userId);
  return { success: true, statusCode: 200, data: { ...rows[0], draftId } };
}

async function runWf05(payload, userId, username) {
  const rawId = payload.contractId ? String(payload.contractId).trim() : null;
  const { text, dbContract } = await resolveContractText(payload, userId);
  if (text.length < 15) {
    throw new HttpError(400, 'Cần chọn hợp đồng hoặc nhập nội dung dài hơn 15 ký tự để tóm tắt.', 'MISSING_TEXT');
  }

  const { data } = await callAiEndpoint('/v1/contracts/summarize', {
    text,
    title: String(payload.title || dbContract?.title || ''),
  });

  const summaryId = `SUMM-${randomUUID().slice(0, 8).toUpperCase()}`;
  const riskLevel = ['LOW', 'MEDIUM', 'HIGH'].includes(String(data.riskLevel || '').toUpperCase())
    ? String(data.riskLevel).toUpperCase()
    : 'LOW';
  const classification = String(data.classification || 'Hợp đồng').slice(0, 150);
  const contractType = String(data.contractType || payload.contractType || dbContract?.type || 'SERVICE').slice(0, 100);
  const modelName = String(data.modelVersion || 'legalflow-ml').slice(0, 50);
  const tags = Array.isArray(data.tags) && data.tags.length ? data.tags : [classification];
  const keyPoints = {
    parties: data.parties || '',
    value_payment: data.valuePayment || '',
    duration_termination: data.durationTermination || '',
    obligations: Array.isArray(data.obligations) ? data.obligations : [],
    notable_points: Array.isArray(data.notablePoints) ? data.notablePoints : [],
    missing_information: Array.isArray(data.missingInformation) ? data.missingInformation : [],
    disclaimer: 'Kết quả tóm tắt hỗ trợ đọc nhanh bởi AI tự huấn luyện LegalFlow (cần rà soát lại trước khi sử dụng).',
  };

  const { rows } = await pool.query(
    `INSERT INTO contract_summaries (
       id, user_id, contract_id, contract_type, summary, key_points,
       classification, tags, risk_level, model_name, created_by
     ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8::jsonb, $9, $10, $11)
     RETURNING id, contract_id AS "contractId", contract_type AS "contractType", summary,
               key_points AS "keyPoints", classification, tags, risk_level AS "riskLevel",
               model_name AS "modelName", created_by AS "createdBy", created_at AS "createdAt"`,
    [
      summaryId,
      dbContract?.user_id || userId,
      rawId || null,
      contractType,
      data.summary || data.purpose || 'Đã hoàn tất tóm tắt hợp đồng.',
      JSON.stringify(keyPoints),
      classification,
      JSON.stringify(tags),
      riskLevel,
      modelName,
      username || 'legalflow-ai',
    ],
  );

  await writeAuditLog(pool, 'WF05', 'CONTRACT_SUMMARIZED_AI', 'SUCCESS', `Tóm tắt AI tự huấn luyện (${classification})`, {
    summaryId,
    contractId: rawId,
    riskLevel,
    modelName,
    by: username,
  }, dbContract?.user_id || userId);

  const saved = rows[0];
  return {
    success: true,
    statusCode: 200,
    data: {
      summaryId: saved.id,
      id: saved.id,
      contractId: saved.contractId,
      contractType: saved.contractType,
      classification: saved.classification,
      tags: parseJson(saved.tags, []),
      riskLevel: saved.riskLevel,
      summary: saved.summary,
      keyPoints: parseJson(saved.keyPoints, {}),
      model: saved.modelName,
      modelName: saved.modelName,
      createdAt: saved.createdAt,
    },
  };
}

async function resolveVersionContent(id, explicitText, userId) {
  if (typeof explicitText === 'string' && explicitText.trim()) return explicitText.trim();
  if (!id) return '';
  const { rows: cRows } = await pool.query(
    'SELECT content FROM contracts WHERE id = $1 AND ($2::text IS NULL OR user_id = $2) LIMIT 1',
    [id, userId],
  );
  if (cRows.length && cRows[0].content) return cRows[0].content.trim();

  const { rows: vRows } = await pool.query(
    `SELECT cv.content FROM contract_versions cv
     JOIN contracts c ON c.id = cv.contract_id
     WHERE cv.id = $1 AND ($2::text IS NULL OR c.user_id = $2) LIMIT 1`,
    [id, userId],
  );
  if (vRows.length && vRows[0].content) return vRows[0].content.trim();

  const { rows: dRows } = await pool.query(
    'SELECT preview_content AS content FROM contract_drafts WHERE id = $1 AND ($2::text IS NULL OR user_id = $2) LIMIT 1',
    [id, userId],
  );
  return dRows.length && dRows[0].content ? dRows[0].content.trim() : '';
}

async function runWf06(payload, userId, username) {
  const idV1 = payload.contractIdV1 ? String(payload.contractIdV1).trim() : null;
  const idV2 = payload.contractIdV2 ? String(payload.contractIdV2).trim() : null;
  const contentV1 = await resolveVersionContent(idV1, payload.contentV1, userId);
  const contentV2 = await resolveVersionContent(idV2, payload.contentV2, userId);

  if (contentV1.length < 10 || contentV2.length < 10) {
    throw new HttpError(400, 'Cần đầy đủ nội dung cả hai phiên bản V1 và V2 để đối chiếu.', 'MISSING_COMPARE_TEXT');
  }

  const { data } = await callAiEndpoint('/v1/contracts/compare', {
    content_v1: contentV1,
    content_v2: contentV2,
  });

  const comparisonId = `COMP-${randomUUID().slice(0, 8).toUpperCase()}`;
  const riskImpact = ['LOW', 'MEDIUM', 'HIGH'].includes(String(data.riskImpact || '').toUpperCase())
    ? String(data.riskImpact).toUpperCase()
    : 'MEDIUM';
  const modelName = String(data.modelVersion || 'legalflow-ml').slice(0, 50);
  const recommendation = String(data.recommendation || 'Kiểm tra kỹ các thay đổi trước khi ký.');
  const summaryChanges = String(data.summaryChanges || 'Đã đối chiếu hai phiên bản.');
  const addedClauses = Array.isArray(data.addedClauses) ? data.addedClauses : [];
  const removedClauses = Array.isArray(data.removedClauses) ? data.removedClauses : [];
  const modifiedClauses = Array.isArray(data.modifiedClauses) ? data.modifiedClauses : [];
  const diffStats = {
    v1Lines: data.diffStats?.v1Lines || contentV1.split(/\r?\n/).length,
    v2Lines: data.diffStats?.v2Lines || contentV2.split(/\r?\n/).length,
    added: addedClauses.length,
    removed: removedClauses.length,
    modified: modifiedClauses.length,
    addedOrModifiedLines: addedClauses.length + modifiedClauses.length,
    removedOrModifiedLines: removedClauses.length + modifiedClauses.length,
  };

  const { rows } = await pool.query(
    `INSERT INTO contract_comparisons (
       id, user_id, contract_id_v1, contract_id_v2, summary_changes,
       added_clauses, removed_clauses, modified_clauses, risk_impact, legal_recommendation,
       diff_stats, model_name, created_by
     ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8::jsonb, $9, $10, $11::jsonb, $12, $13)
     RETURNING id, contract_id_v1 AS "contractIdV1", contract_id_v2 AS "contractIdV2",
               summary_changes AS "summaryChanges", added_clauses AS "addedClauses",
               removed_clauses AS "removedClauses", modified_clauses AS "modifiedClauses",
               risk_impact AS "riskImpact", legal_recommendation AS "legalRecommendation",
               diff_stats AS "diffStats", model_name AS "modelName", created_at AS "createdAt"`,
    [
      comparisonId,
      userId,
      idV1 || null,
      idV2 || null,
      summaryChanges,
      JSON.stringify(addedClauses),
      JSON.stringify(removedClauses),
      JSON.stringify(modifiedClauses),
      riskImpact,
      recommendation,
      JSON.stringify(diffStats),
      modelName,
      username || 'legalflow-ai',
    ],
  );

  await writeAuditLog(pool, 'WF06', 'VERSIONS_COMPARED_AI', 'SUCCESS', `So sánh phiên bản bằng AI tự huấn luyện (${riskImpact})`, {
    comparisonId,
    contractIdV1: idV1,
    contractIdV2: idV2,
    riskImpact,
    modelName,
    by: username,
  }, userId);

  const saved = rows[0];
  const savedRecommendation = saved.legalRecommendation || recommendation;
  return {
    success: true,
    statusCode: 200,
    data: {
      comparisonId: saved.id,
      id: saved.id,
      contractIdV1: saved.contractIdV1,
      contractIdV2: saved.contractIdV2,
      summaryChanges: saved.summaryChanges,
      addedClauses: parseJson(saved.addedClauses, []),
      removedClauses: parseJson(saved.removedClauses, []),
      modifiedClauses: parseJson(saved.modifiedClauses, []),
      riskImpact: saved.riskImpact,
      recommendation: savedRecommendation,
      legalRecommendation: savedRecommendation,
      diffStats: parseJson(saved.diffStats, {}),
      model: saved.modelName,
      createdAt: saved.createdAt,
    },
  };
}

async function runWf08(payload, userId, username) {
  const lawId = String(payload.lawId || '').trim();
  if (!lawId) throw new HttpError(400, 'Thiếu lawId để tóm tắt văn bản pháp luật.', 'LAW_ID_REQUIRED');

  const lawRes = await pool.query(
    'SELECT * FROM laws WHERE id = $1 AND ($2::text IS NULL OR user_id = $2)',
    [lawId, userId],
  );
  if (!lawRes.rows.length) {
    throw new HttpError(404, 'Không tìm thấy văn bản pháp luật.', 'LAW_NOT_FOUND');
  }

  const law = lawRes.rows[0];
  const sourceText = String(law.research_content || law.content || '').trim();
  if (sourceText.length < 100) {
    throw new HttpError(
      422,
      'Văn bản chưa có đủ nội dung nguồn (>= 100 ký tự). Hãy thu thập qua WF07 hoặc dán nội dung văn bản rồi thử lại.',
      'TAVILY_SOURCE_CONTENT_REQUIRED',
    );
  }

  const { data } = await callAiEndpoint('/v1/laws/summarize', {
    text: sourceText,
    law_title: law.title || '',
    law_code: law.code || '',
  }, getWf08TimeoutMs());

  const validatedChanges = (Array.isArray(data.keyChanges) ? data.keyChanges : [])
    .map((k) => ({
      clause: String(k.clause || 'Điều khoản').slice(0, 160),
      change: String(k.change || k.citation || '').slice(0, 2000),
      note: String(k.note || '').slice(0, 2000),
      citation: String(k.citation || '').slice(0, 1200),
    }))
    .filter((k) => k.citation.length >= 10 && isCitationFound(k.citation, sourceText));

  const summary = String(data.summary || '').trim();
  if (summary.length < 30) {
    throw new HttpError(502, 'AI trả về tóm tắt quá ngắn.', 'INVALID_AI_SUMMARY');
  }

  const modelName = String(data.modelVersion || 'legalflow-ml').slice(0, 100);
  const { rows: updatedLawRows } = await pool.query(
    `UPDATE laws
     SET summary = $2,
         key_changes = $3::jsonb,
         summary_status = 'SUMMARIZED',
         field = COALESCE(NULLIF($4, ''), NULLIF(field, '')),
         summary_updated_at = CURRENT_TIMESTAMP,
         updated_at = CURRENT_TIMESTAMP
     WHERE id = $1
     RETURNING field`,
    [law.id, summary, JSON.stringify(validatedChanges), data.field || null],
  );

  await writeAuditLog(pool, 'WF08', 'SUMMARY_GENERATED', 'SUCCESS', `Tóm tắt văn bản ${law.code} bằng AI tự huấn luyện`, {
    lawId: law.id,
    lawCode: law.code,
    model: modelName,
    source: law.research_content ? 'WF07_TAVILY_EXTRACTED' : 'LAW_CONTENT',
    keyChangeCount: validatedChanges.length,
    by: username,
  }, law.user_id || userId);

  return {
    status: 'SUCCESS',
    lawId: law.id,
    lawCode: law.code,
    field: updatedLawRows[0]?.field || data.field || law.field || '',
    summary,
    keyChanges: validatedChanges,
    model: modelName,
    citationCheck: 'VERBATIM_MATCH',
  };
}

async function runWf09(payload, userId, username) {
  const lawId = String(payload.lawId || '').trim();
  if (!lawId) throw new HttpError(400, 'Thiếu lawId để quét tác động.', 'LAW_ID_REQUIRED');

  const lawRes = await pool.query(
    'SELECT * FROM laws WHERE id = $1 AND ($2::text IS NULL OR user_id = $2)',
    [lawId, userId],
  );
  if (!lawRes.rows.length) {
    throw new HttpError(404, 'Không tìm thấy văn bản pháp luật cần quét.', 'LAW_NOT_FOUND');
  }
  const law = lawRes.rows[0];
  const lawText = String(law.research_content || law.content || law.summary || `${law.code} ${law.title}`).trim();
  const ownerId = law.user_id || userId;

  const { rows: activeContracts } = await pool.query(
    `SELECT id, user_id, title, partner, type, stage, content
     FROM contracts
     WHERE stage IN ('draft', 'signed', 'in_progress')
       AND ($1::text IS NULL OR user_id = $1)
     ORDER BY updated_at DESC, id`,
    [ownerId],
  );

  const scannable = activeContracts.filter((c) => String(c.content || '').trim().length >= 15);
  let aiImpacts = [];
  if (scannable.length) {
    const { data } = await callAiEndpoint('/v1/laws/scan-portfolio', {
      law_text: lawText,
      law_code: law.code || '',
      law_title: law.title || '',
      contracts: scannable.map((c) => ({ id: c.id, title: c.title, content: c.content })),
    });
    aiImpacts = Array.isArray(data.impacts) ? data.impacts : [];
  }

  const contractById = new Map(activeContracts.map((c) => [c.id, c]));
  const normalizedDetails = aiImpacts.map((imp) => {
    const c = contractById.get(imp.contractId) || {};
    return {
      contractId: imp.contractId,
      contractTitle: c.title || imp.contractTitle || imp.contractId,
      partner: c.partner || 'Đối tác',
      contractType: c.type || imp.contractType || 'Dịch vụ',
      stage: c.stage || 'draft',
      riskLevel: ['HIGH', 'MEDIUM', 'LOW'].includes(imp.riskLevel) ? imp.riskLevel : 'LOW',
      matchedClause: String(imp.matchedClause || '').slice(0, 250),
      impactAssessment: String(imp.reason || 'Đã đối chiếu với văn bản pháp luật.'),
      actionRequired: String(imp.actionRequired || ''),
      addendumSample: String(imp.addendumClauseSample || ''),
    };
  });

  const highItems = normalizedDetails.filter((i) => i.riskLevel === 'HIGH');
  const medItems = normalizedDetails.filter((i) => i.riskLevel === 'MEDIUM');
  const impacted = normalizedDetails.filter((i) => i.riskLevel !== 'LOW');
  const overallImpactLevel = highItems.length ? 'HIGH' : (medItems.length ? 'MEDIUM' : 'LOW');

  const client = await pool.connect();
  let wf12Dispatched = false;
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM contract_law_impacts WHERE law_id = $1', [lawId]);
    for (const item of normalizedDetails) {
      await client.query(
        `INSERT INTO contract_law_impacts (
           law_id, contract_id, risk_level, matched_clause, impact_assessment, action_required, addendum_sample, scanned_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, CURRENT_TIMESTAMP)`,
        [lawId, item.contractId, item.riskLevel, item.matchedClause || null, item.impactAssessment, item.actionRequired || null, item.addendumSample || null],
      );
    }

    const actionReqJoined = [...new Set(impacted.map((i) => i.actionRequired).filter(Boolean))].join('\n');
    const affectedTypes = [...new Set(impacted.map((i) => i.contractType).filter(Boolean))];
    const affectedIds = impacted.map((i) => i.contractId);
    const impactSummaryText = impacted.length
      ? `WF09 (AI tự huấn luyện) phát hiện ${highItems.length} hợp đồng rủi ro cao và ${medItems.length} hợp đồng rủi ro vừa.`
      : `WF09 đã quét ${normalizedDetails.length} hợp đồng đang hoạt động và chưa phát hiện rủi ro vừa/cao.`;

    await client.query(
      `UPDATE laws SET impact_level = $2, action_required = $3,
         affected_contract_types = $4::jsonb, affected_demo_contract_ids = $5::jsonb,
         impact_assessment = $6, updated_at = CURRENT_TIMESTAMP
       WHERE id = $1`,
      [lawId, overallImpactLevel.toLowerCase(), actionReqJoined || null, JSON.stringify(affectedTypes), JSON.stringify(affectedIds), impactSummaryText],
    );

    for (const h of highItems) {
      await upsertAlertRow(client, {
        alertId: `ALT-WF09-${law.id}-${h.contractId}`,
        userId: contractById.get(h.contractId)?.user_id || ownerId,
        contractId: h.contractId,
        source: 'law_change',
        severity: 'critical',
        title: `Tác động cao từ ${law.code}: ${h.matchedClause || 'Điều khoản cần rà soát'}`,
        description: h.impactAssessment,
        legalBasis: `${law.code} (WF09 AI Scan)`,
        financialRisk: 'Nguy cơ không tuân thủ quy định pháp luật hiện hành',
        recommendation: h.actionRequired || 'Rà soát và dự thảo phụ lục sửa đổi hợp đồng.',
      }, ownerId);
      wf12Dispatched = true;
    }

    await writeAuditLog(client, 'WF09', 'IMPACT_ANALYSIS_COMPLETED', 'SUCCESS', `Quét ${normalizedDetails.length} hợp đồng cho ${law.code} bằng AI tự huấn luyện`, {
      lawId,
      lawCode: law.code,
      totalContractsScanned: normalizedDetails.length,
      affectedContractsCount: impacted.length,
      highRiskCount: highItems.length,
      mediumRiskCount: medItems.length,
      by: username,
    }, ownerId);

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  return {
    status: 'SUCCESS',
    message: `WF09 AI tự huấn luyện đã quét ${normalizedDetails.length} hợp đồng và lưu PostgreSQL.`,
    lawId: law.id,
    lawCode: law.code,
    scannedAt: new Date().toISOString(),
    totalContracts: normalizedDetails.length,
    impactedContractsCount: impacted.length,
    highRiskCount: highItems.length,
    mediumRiskCount: medItems.length,
    overallImpactLevel,
    hasHighRisk: highItems.length > 0,
    wf12Dispatched,
    impactDetails: normalizedDetails,
    completedAt: new Date().toISOString(),
  };
}

async function runWf10(payload, userId, username) {
  const contractId = String(payload.contractId || '').trim();
  if (!contractId) throw new HttpError(400, 'Thiếu contractId để kiểm tra tuân thủ.', 'CONTRACT_ID_REQUIRED');

  const { text, dbContract } = await resolveContractText(payload, userId);
  if (text.length < 10) {
    throw new HttpError(400, 'Hợp đồng chưa có đủ nội dung văn bản để kiểm tra tuân thủ.', 'MISSING_TEXT');
  }

  const [aiResp, critRes] = await Promise.all([
    callAiEndpoint('/v1/contracts/compliance-check', {
      text,
      title: String(payload.title || dbContract?.title || ''),
    }),
    pool.query(
      `SELECT id, category_id AS "categoryId", title, law_reference AS "lawReference", importance, keywords
       FROM compliance_criteria
       WHERE user_id IS NULL OR ($1::text IS NULL OR user_id = $1)
       ORDER BY is_custom ASC, id ASC`,
      [userId],
    ),
  ]);

  const aiChecks = Array.isArray(aiResp.data.checks) ? aiResp.data.checks : [];
  const aiMap = new Map(aiChecks.map((c) => [c.criteriaId, c]));
  const criteriaList = Array.isArray(payload.criteria) && payload.criteria.length ? payload.criteria : critRes.rows;
  const textLower = text.toLowerCase();

  const evaluations = {};
  const dbRows = [];
  let passCount = 0;
  let warningCount = 0;
  let failCount = 0;

  for (const crit of criteriaList) {
    const cid = String(crit.id || crit.criteriaId || '').trim();
    if (!cid) continue;
    const fromAi = aiMap.get(cid);
    let status = fromAi?.status;
    let evidence = fromAi?.evidence;

    if (!['pass', 'warning', 'fail'].includes(status)) {
      const kws = Array.isArray(crit.keywords) ? crit.keywords : parseJson(crit.keywords, []);
      const negPrefixRe = /(?:không|chưa|miễn|cấm|từ\s*bỏ|loại\s*trừ|tuyệt\s*đối\s*không)[^.\n;]{0,40}$/i;
      const positiveHits = [];
      const negatedHits = [];
      for (const kw of kws) {
        const kwStr = String(kw || '').trim().toLowerCase();
        if (!kwStr) continue;
        let idx = textLower.indexOf(kwStr);
        let foundPos = false;
        let foundNeg = false;
        while (idx !== -1) {
          const before = textLower.slice(Math.max(0, idx - 45), idx);
          if (negPrefixRe.test(before)) {
            foundNeg = true;
          } else {
            foundPos = true;
            break;
          }
          idx = textLower.indexOf(kwStr, idx + kwStr.length);
        }
        if (foundPos) positiveHits.push(kw);
        else if (foundNeg) negatedHits.push(kw);
      }

      if (negatedHits.length && !positiveHits.length) {
        status = crit.importance === 'Bắt buộc' ? 'fail' : 'warning';
        evidence = `Phát hiện điều khoản phủ định/miễn trừ liên quan '${negatedHits.join(', ')}' tại tiêu chí '${crit.title}'.`;
      } else if (positiveHits.length >= 2) {
        status = 'pass';
        evidence = `Đáp ứng từ khóa tiêu chí tùy chỉnh: ${positiveHits.join(', ')}.`;
      } else if (positiveHits.length === 1) {
        status = 'warning';
        evidence = `Mới đề cập (${positiveHits[0]}), cần làm rõ điều khoản chi tiết.`;
      } else {
        status = crit.importance === 'Bắt buộc' ? 'fail' : 'warning';
        evidence = `Chưa ghi nhận rõ nội dung đáp ứng '${crit.title}'.`;
      }
    }

    if (status === 'pass') passCount += 1;
    else if (status === 'fail') failCount += 1;
    else warningCount += 1;

    evaluations[cid] = {
      status,
      evidence: String(evidence || ''),
      title: crit.title || fromAi?.title || cid,
      category: crit.categoryId || fromAi?.categoryId || 'general',
      lawReference: crit.lawReference || fromAi?.lawReference || '',
    };
    dbRows.push({
      criteriaId: cid,
      category: String(crit.categoryId || fromAi?.categoryId || 'general').slice(0, 50),
      title: String(crit.title || fromAi?.title || cid).slice(0, 255),
      status,
      evidence: String(evidence || ''),
      lawReference: String(crit.lawReference || fromAi?.lawReference || '').slice(0, 255),
      notes: `Rà soát tự động AI (${aiResp.data.modelVersion || 'legalflow-ml'})`,
    });
  }

  const total = Math.max(dbRows.length, 1);
  const complianceScore = Math.round(((passCount + warningCount * 0.5) / total) * 100);
  const complianceStatus = failCount > 0
    ? 'Có vi phạm / thiếu yếu tố cốt lõi cần sửa'
    : (complianceScore >= 85 ? 'Tuân thủ tốt — Đủ điều kiện ký kết' : 'Cần rà soát bổ sung điều khoản');

  let savedChecksCount = 0;
  let wf12Notified = false;
  if (dbContract && dbContract.id) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (const r of dbRows) {
        await client.query(
          `INSERT INTO contract_compliance_checks (contract_id, criteria_id, category, title, status, evidence, law_reference, notes)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           ON CONFLICT (contract_id, criteria_id) DO UPDATE
           SET status = EXCLUDED.status, evidence = EXCLUDED.evidence,
               title = EXCLUDED.title, category = EXCLUDED.category,
               law_reference = EXCLUDED.law_reference, notes = EXCLUDED.notes`,
          [contractId, r.criteriaId, r.category, r.title, r.status, r.evidence, r.lawReference, r.notes],
        );
        savedChecksCount += 1;
      }

      if (failCount > 0) {
        const failedIds = dbRows.filter((r) => r.status === 'fail').map((r) => r.criteriaId).join(', ');
        await upsertAlertRow(client, {
          alertId: `ALT-WF10-${contractId}`,
          userId: dbContract.user_id || userId,
          contractId,
          source: 'compliance',
          severity: 'critical',
          title: `Không đạt ${failCount} tiêu chí tuân thủ (${failedIds}): ${dbContract.title}`,
          description: dbRows.filter((r) => r.status === 'fail').slice(0, 3).map((r) => `[${r.criteriaId}] ${r.evidence}`).join(' | '),
          legalBasis: dbRows.filter((r) => r.status === 'fail').map((r) => r.lawReference).filter(Boolean).slice(0, 3).join('; '),
          financialRisk: 'Nguy cơ điều khoản vô hiệu hoặc tranh chấp pháp lý khi thực hiện hợp đồng',
          recommendation: `Sửa bổ sung ngay các tiêu chí chưa đạt (${failedIds}) trước khi ký kết.`,
        }, userId);
        wf12Notified = true;
      }

      await writeAuditLog(client, 'WF10', 'COMPLIANCE_CHECKED_AI', 'SUCCESS', `Kiểm tra tuân thủ AI: ${complianceScore}% (${passCount} đạt, ${warningCount} lưu ý, ${failCount} lỗi)`, {
        contractId,
        complianceScore,
        passCount,
        warningCount,
        failCount,
        by: username,
      }, dbContract.user_id || userId);
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  return {
    status: 'SUCCESS',
    engine: 'legalflow-ai + rule-engine + postgres',
    aiUsed: true,
    aiWarning: null,
    contractId,
    contractTitle: dbContract?.title || payload.title || contractId,
    complianceScore,
    complianceStatus,
    passCount,
    warningCount,
    failCount,
    savedChecksCount,
    wf12Notified,
    evaluations,
    checkedAt: new Date().toISOString(),
  };
}

async function runWf11(payload, userId, username) {
  const todayIso = payload.today && /^\d{4}-\d{2}-\d{2}$/.test(String(payload.today)) ? String(payload.today) : todayVnIso();
  const requestedContracts = Array.isArray(payload.contracts) ? payload.contracts : [];
  let targets = requestedContracts.filter((c) => c && c.id && String(c.content || '').trim().length >= 15);

  if (!targets.length) {
    const { rows } = await pool.query(
      `SELECT id, user_id, title, partner, type, stage,
              TO_CHAR(start_date, 'YYYY-MM-DD') AS start,
              TO_CHAR(end_date, 'YYYY-MM-DD') AS "end",
              content
       FROM contracts
       WHERE ($1::text IS NULL OR user_id = $1)
       ORDER BY updated_at DESC LIMIT 20`,
      [userId],
    );
    targets = rows.filter((c) => String(c.content || '').trim().length >= 15);
  }

  if (!targets.length) {
    throw new HttpError(400, 'Chưa có hợp đồng có nội dung để trích xuất mốc nghĩa vụ.', 'NO_CONTRACTS_WITH_CONTENT');
  }

  const allExtracted = [];
  for (const c of targets.slice(0, 15)) {
    const { data } = await callAiEndpoint('/v1/contracts/obligations', {
      text: c.content,
      title: c.title || '',
      our_side: 'A',
    });
    const list = Array.isArray(data.obligations) ? data.obligations : [];
    const seenContractTitles = new Set();

    for (const item of list) {
      const rawType = VALID_OBLIGATION_TYPES.has(item.wf11Type)
        ? item.wf11Type
        : (VALID_OBLIGATION_TYPES.has(item.group) ? item.group : 'compliance');
      const cleanedBody = String(item.text || '')
        .replace(/^\s*(?:[-•*]|\d+[.)]|(?:điều|khoản|mục)\s+\d+[a-z]?[.:–-]?)\s*/i, '')
        .replace(/\s+/g, ' ')
        .trim();
      const capitalizedBody = cleanedBody ? cleanedBody.charAt(0).toUpperCase() + cleanedBody.slice(1) : 'Nghĩa vụ thực hiện hợp đồng';
      const groupLabel = String(item.groupVi || rawType).trim();
      const title = `[${groupLabel.charAt(0).toUpperCase() + groupLabel.slice(1)}] ${capitalizedBody}`.slice(0, 220);
      const titleKey = title.toLowerCase();
      if (seenContractTitles.has(titleKey)) continue;
      seenContractTitles.add(titleKey);

      const dueDate = parseViDateToIso(
        `${item.dates?.[0] || ''} ${item.deadlines?.[0] || ''} ${item.text || ''}`,
        c.end || '',
        todayIso,
      );
      const urgency = computeUrgency(dueDate, todayIso);
      const amt = Array.isArray(item.amountsVnd) && item.amountsVnd.length
        ? `${Number(item.amountsVnd[0]).toLocaleString('vi-VN')} VNĐ`
        : null;
      const respParty = item.responsibleParty === 'partner' ? 'partner' : 'internal';
      const respName = respParty === 'partner'
        ? (c.partner || 'Đối tác')
        : 'Phụ trách hợp đồng (Bên mình)';

      allExtracted.push({
        userId: c.user_id || userId,
        contractId: c.id,
        contractTitle: c.title || c.id,
        partner: c.partner || 'Đối tác',
        type: rawType,
        title,
        dueDate,
        daysRemaining: calcDaysRemaining(dueDate, todayIso),
        urgency,
        responsibleParty: respParty,
        responsiblePartyName: respName,
        amount: amt,
        clauseRef: `Dòng ${item.line || 1} (${item.groupVi || rawType})`,
        notes: item.text || 'Trích xuất bởi AI tự huấn luyện LegalFlow.',
      });
    }
  }

  let savedCount = 0;
  let wf12Notified = false;
  const savedObligations = [];

  if (allExtracted.length) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (const o of allExtracted) {
        const { rows } = await client.query(
          `INSERT INTO contract_obligations (
             contract_id, type, title, due_date, responsible_party, responsible_party_name,
             amount, clause_ref, urgency, status, notes
           ) VALUES ($1, $2, $3, $4::date, $5, $6, $7, $8, $9, 'pending', $10)
           ON CONFLICT (contract_id, title) DO UPDATE
           SET type = EXCLUDED.type,
               due_date = EXCLUDED.due_date,
               responsible_party = EXCLUDED.responsible_party,
               responsible_party_name = EXCLUDED.responsible_party_name,
               amount = COALESCE(EXCLUDED.amount, contract_obligations.amount),
               clause_ref = EXCLUDED.clause_ref,
               urgency = CASE WHEN contract_obligations.status = 'completed' THEN 'completed' ELSE EXCLUDED.urgency END,
               notes = EXCLUDED.notes
           RETURNING id, contract_id AS "contractId", type, title,
                     TO_CHAR(due_date, 'YYYY-MM-DD') AS "dueDate",
                     responsible_party AS "responsibleParty",
                     responsible_party_name AS "responsiblePartyName",
                     amount, clause_ref AS "clauseRef", urgency, status, notes`,
          [
            o.contractId,
            o.type,
            o.title.slice(0, 250),
            o.dueDate,
            o.responsibleParty,
            o.responsiblePartyName.slice(0, 250),
            o.amount,
            o.clauseRef.slice(0, 250),
            o.urgency,
            o.notes,
          ],
        );
        savedCount += 1;
        savedObligations.push({ ...o, ...rows[0] });

        if (['overdue', 'due_today', 'due_soon'].includes(o.urgency) && rows[0].status !== 'completed') {
          await upsertAlertRow(client, {
            alertId: `ALT-WF11-${o.contractId}-${rows[0].id}`,
            userId: o.userId,
            contractId: o.contractId,
            source: 'deadline',
            severity: o.urgency === 'overdue' ? 'critical' : 'warning',
            title: `${o.urgency === 'overdue' ? 'Quá hạn' : 'Sắp đến hạn'} nghĩa vụ: ${o.title.slice(0, 180)}`,
            description: `Hạn hoàn thành: ${o.dueDate}. ${o.notes}`,
            financialRisk: o.amount ? `Giá trị liên quan: ${o.amount}` : 'Nguy cơ chậm tiến độ / phạt hợp đồng',
            legalBasis: `${o.clauseRef} · Điều 301, 306 Luật Thương mại 2005`,
            recommendation: `Kiểm tra và xử lý nghĩa vụ trước hạn ${o.dueDate} (${o.responsiblePartyName}).`,
            assignedTo: o.responsiblePartyName,
          }, o.userId);
          wf12Notified = true;
        }
      }

      await writeAuditLog(client, 'WF11', 'DEADLINES_SYNCED', 'SUCCESS', `AI tự huấn luyện trích xuất ${allExtracted.length} mốc nghĩa vụ`, {
        extractedCount: allExtracted.length,
        savedCount,
        by: username,
      }, userId);
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  const urgentCount = allExtracted.filter((o) => ['overdue', 'due_today', 'due_soon'].includes(o.urgency)).length;
  return {
    status: 'SUCCESS',
    engine: 'legalflow-ai + regex + postgres',
    aiUsed: true,
    extractedCount: allExtracted.length,
    urgentCount,
    savedCount,
    wf12Notified,
    evaluatedAt: todayIso,
    obligations: savedObligations,
  };
}

async function runWf12(payload, userId, username) {
  const todayIso = payload.today && /^\d{4}-\d{2}-\d{2}$/.test(String(payload.today)) ? String(payload.today) : todayVnIso();

  const [contractsRes, oblsRes, failChecksRes, highImpactsRes, existingAlertsRes] = await Promise.all([
    pool.query(
      'SELECT id, user_id, title, partner, type, stage, TO_CHAR(end_date, \'YYYY-MM-DD\') AS "end" FROM contracts WHERE ($1::text IS NULL OR user_id = $1)',
      [userId],
    ),
    pool.query(
      `SELECT o.id, o.contract_id AS "contractId", c.user_id AS "userId", c.title AS "contractTitle", c.partner,
              o.title, TO_CHAR(o.due_date, 'YYYY-MM-DD') AS "dueDate", o.amount, o.clause_ref AS "clauseRef", o.notes
       FROM contract_obligations o
       JOIN contracts c ON c.id = o.contract_id
       WHERE o.status = 'pending'
         AND o.due_date <= ($2::date + INTERVAL '7 days')
         AND ($1::text IS NULL OR c.user_id = $1)`,
      [userId, todayIso],
    ),
    pool.query(
      `SELECT cc.contract_id AS "contractId", cc.criteria_id AS "criteriaId", cc.title, cc.evidence, cc.law_reference AS "lawReference",
              c.user_id AS "userId", c.title AS "contractTitle", c.partner
       FROM contract_compliance_checks cc
       JOIN contracts c ON c.id = cc.contract_id
       WHERE cc.status = 'fail' AND ($1::text IS NULL OR c.user_id = $1)`,
      [userId],
    ),
    pool.query(
      `SELECT cli.law_id AS "lawId", cli.contract_id AS "contractId", cli.matched_clause AS "matchedClause",
              cli.impact_assessment AS "impactAssessment", cli.action_required AS "actionRequired",
              l.code AS "lawCode", c.user_id AS "userId", c.title AS "contractTitle", c.partner
       FROM contract_law_impacts cli
       JOIN laws l ON l.id = cli.law_id
       JOIN contracts c ON c.id = cli.contract_id
       WHERE cli.risk_level = 'HIGH' AND COALESCE(cli.status, 'OPEN') NOT IN ('RESOLVED', 'DISMISSED', 'IGNORED') AND ($1::text IS NULL OR c.user_id = $1)`,
      [userId],
    ),
    pool.query(
      `SELECT a.id, a.alert_id AS "alertId", a.user_id AS "userId", a.contract_id AS "contractId",
              a.source, a.severity, a.title, a.description, a.financial_risk AS "financialRisk",
              a.legal_basis AS "legalBasis", a.recommendation, a.assigned_to AS "assignedTo", a.status,
              TO_CHAR(a.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD HH24:MI') AS "createdAt"
       FROM contract_alerts a
       LEFT JOIN contracts c ON c.id = a.contract_id
       WHERE ($1::text IS NULL OR a.user_id = $1 OR c.user_id = $1)
       ORDER BY a.created_at DESC`,
      [userId],
    ),
  ]);

  const candidateAlerts = [];
  for (const o of oblsRes.rows) {
    const urg = computeUrgency(o.dueDate, todayIso);
    candidateAlerts.push({
      alertId: `ALT-WF11-${o.contractId}-${o.id}`,
      userId: o.userId || userId,
      contractId: o.contractId,
      source: 'deadline',
      severity: urg === 'overdue' ? 'critical' : 'warning',
      title: `${urg === 'overdue' ? 'Quá hạn' : 'Sắp đến hạn'}: ${o.title}`.slice(0, 220),
      description: `Hợp đồng "${o.contractTitle}" có nghĩa vụ đến hạn ${o.dueDate}. ${o.notes || ''}`.trim(),
      financialRisk: o.amount || 'Nguy cơ chậm tiến độ / lãi chậm trả',
      legalBasis: o.clauseRef || 'Điều 301, 306 Luật Thương mại 2005',
      recommendation: `Kiểm tra hoàn thành nghĩa vụ trước ${o.dueDate}.`,
    });
  }
  for (const f of failChecksRes.rows) {
    candidateAlerts.push({
      alertId: `ALT-CMP-${f.contractId}-${f.criteriaId}`,
      userId: f.userId || userId,
      contractId: f.contractId,
      source: 'compliance',
      severity: 'critical',
      title: `[${f.criteriaId}] Vi phạm tuân thủ: ${f.contractTitle}`.slice(0, 220),
      description: f.evidence || f.title,
      legalBasis: f.lawReference || 'Bộ tiêu chí tuân thủ C01–C12',
      financialRisk: 'Nguy cơ điều khoản vô hiệu hoặc xử phạt hành chính',
      recommendation: `Rà soát và bổ sung phụ lục khắc phục tiêu chí ${f.criteriaId}.`,
    });
  }
  for (const imp of highImpactsRes.rows) {
    candidateAlerts.push({
      alertId: `ALT-WF09-${imp.lawId}-${imp.contractId}`,
      userId: imp.userId || userId,
      contractId: imp.contractId,
      source: 'law_change',
      severity: 'critical',
      title: `Tác động cao từ ${imp.lawCode}: ${imp.matchedClause || imp.contractTitle}`.slice(0, 220),
      description: imp.impactAssessment,
      legalBasis: `${imp.lawCode}`,
      financialRisk: 'Nguy cơ không tuân thủ quy định pháp luật mới',
      recommendation: imp.actionRequired || 'Dự thảo phụ lục sửa đổi hợp đồng.',
    });
  }

  const client = await pool.connect();
  const persistedAlerts = [];
  try {
    await client.query('BEGIN');
    for (const cAlert of candidateAlerts) {
      persistedAlerts.push(await upsertAlertRow(client, cAlert, userId));
    }

    const { rows: allLatest } = await client.query(
      `SELECT a.id, a.alert_id AS "alertId", a.contract_id AS "contractId", c.title AS "contractTitle", c.partner,
              a.source, a.severity, a.title, a.description, a.financial_risk AS "financialRisk",
              a.legal_basis AS "legalBasis", a.recommendation, a.assigned_to AS "assignedTo", a.status,
              TO_CHAR(a.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD HH24:MI') AS "createdAt"
       FROM contract_alerts a
       LEFT JOIN contracts c ON c.id = a.contract_id
       WHERE ($1::text IS NULL OR a.user_id = $1 OR c.user_id = $1)
       ORDER BY a.created_at DESC, a.id DESC`,
      [userId],
    );

    const { data: reportAi } = await callAiEndpoint('/v1/reports/executive-summary', {
      contracts: contractsRes.rows.map((c) => ({ id: c.id, title: c.title, stage: c.stage })),
      alerts: allLatest.map((a) => ({
        id: a.alertId,
        title: a.title,
        description: a.description,
        category: a.source,
        severity: a.severity,
        status: a.status,
        legalBasis: a.legalBasis,
      })),
    });

    await writeAuditLog(client, 'WF12', 'AGGREGATE_AND_REPORT', 'SUCCESS', `Tổng hợp ${allLatest.length} cảnh báo (HealthScore: ${reportAi.portfolioStats?.healthScore ?? '--'})`, {
      portfolioStats: reportAi.portfolioStats,
      persistedCount: persistedAlerts.length,
      by: username,
    }, userId);
    await client.query('COMMIT');

    return {
      status: 'SUCCESS',
      engine: 'legalflow-ai + rule-engine + postgres',
      aiUsed: true,
      portfolioStats: reportAi.portfolioStats,
      executiveSummary: reportAi.executiveSummary,
      actionPlan30Days: reportAi.actionPlan30Days || [],
      alerts: allLatest.map((a) => ({ ...a, id: a.alertId })),
      emailNotification: {
        attempted: Boolean(payload.sendEmail),
        sent: false,
        recipient: payload.recipientEmail || null,
        reason: payload.sendEmail
          ? 'Đã tổng hợp dữ liệu cảnh báo (chế độ Local AI chưa cấu hình SMTP gửi mail trực tiếp).'
          : 'Không bật tùy chọn gửi Email.',
      },
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function runWf14(payload, userId, username) {
  const todayIso = payload.today && /^\d{4}-\d{2}-\d{2}$/.test(String(payload.today)) ? String(payload.today) : todayVnIso();
  const targetCode = payload.declarationId ? String(payload.declarationId).trim() : null;

  const { rows: dbRows } = await pool.query(
    `SELECT id, user_id, declaration_code AS "declarationCode", title, category, authority, frequency,
            period_label AS "periodLabel", declaration_year AS "declarationYear",
            TO_CHAR(due_date, 'YYYY-MM-DD') AS "dueDate",
            responsible_department AS "responsibleDepartment", legal_basis AS "legalBasis",
            estimated_penalty AS "estimatedPenalty", required_documents AS "requiredDocuments",
            status
     FROM mandatory_declarations
     WHERE ($1::text IS NULL OR user_id = $1)
       AND ($2::text IS NULL OR declaration_code = $2 OR id::text = $2)
       AND status IN ('pending', 'ready')
     ORDER BY due_date ASC`,
    [userId, targetCode],
  );

  if (!dbRows.length) {
    return {
      status: 'SUCCESS',
      engine: 'legalflow-ai + rule-engine + postgres',
      aiUsed: true,
      checkedCount: 0,
      overdueCount: 0,
      dueSoonCount: 0,
      missingDocsCount: 0,
      readyCount: 0,
      alertCount: 0,
      wf12Notified: false,
      emailNotification: { attempted: false, sent: false, recipient: payload.recipientEmail || null, reason: 'Không có tờ khai chờ nộp trong phạm vi kiểm tra.' },
      results: [],
      checkedAt: todayIso,
    };
  }

  const aiInput = dbRows.map((d) => {
    const docs = parseJson(d.requiredDocuments, []);
    const missingDocs = docs.filter((x) => !x || !x.ready).map((x) => x?.name || 'Tài liệu đính kèm');
    return {
      id: d.id,
      declarationCode: d.declarationCode,
      title: d.title,
      category: d.category,
      daysRemaining: calcDaysRemaining(d.dueDate, todayIso),
      missingDocs,
      checklistPassed: docs.length > 0 && missingDocs.length === 0,
      status: d.status,
    };
  });

  const { data } = await callAiEndpoint('/v1/declarations/audit', { declarations: aiInput });
  const aiMap = new Map((Array.isArray(data.auditedDeclarations) ? data.auditedDeclarations : []).map((x) => [x.declarationCode, x]));

  const client = await pool.connect();
  let alertCount = 0;
  const results = [];
  try {
    await client.query('BEGIN');
    for (let i = 0; i < dbRows.length; i += 1) {
      const dec = dbRows[i];
      const inp = aiInput[i];
      const audited = aiMap.get(dec.declarationCode) || {};
      const nextStatus = inp.checklistPassed ? 'ready' : 'pending';

      await client.query(
        `UPDATE mandatory_declarations
         SET checklist_passed = $2,
             status = CASE WHEN status IN ('submitted', 'archived') THEN status ELSE $3 END,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $1`,
        [dec.id, inp.checklistPassed, nextStatus],
      );

      const shouldAlert = inp.daysRemaining < 0 || inp.daysRemaining <= 7 || inp.missingDocs.length > 0;
      if (shouldAlert) {
        const sev = (inp.daysRemaining < 0 || audited.riskLevel === 'CRITICAL') ? 'critical' : 'warning';
        const title = inp.daysRemaining < 0
          ? `Quá hạn kê khai ${Math.abs(inp.daysRemaining)} ngày: ${dec.title}`
          : (inp.missingDocs.length
            ? `Sắp hết hạn (${inp.daysRemaining} ngày) & thiếu ${inp.missingDocs.length} hồ sơ: ${dec.title}`
            : `Nhắc hạn nộp tờ khai (còn ${inp.daysRemaining} ngày): ${dec.title}`);
        await upsertAlertRow(client, {
          alertId: `ALT-DEC-${dec.declarationCode}`,
          userId: dec.user_id || userId,
          contractId: null,
          source: 'declaration',
          severity: sev,
          title,
          description: audited.priorityAction || audited.preCheckNote || title,
          financialRisk: dec.estimatedPenalty || audited.penaltyRisk || '',
          legalBasis: dec.legalBasis || audited.legalBasis || '',
          recommendation: audited.priorityAction || '',
          assignedTo: dec.responsibleDepartment || 'Phòng Pháp chế & Kế toán',
        }, userId);
        alertCount += 1;
      }

      results.push({
        id: dec.id,
        declarationCode: dec.declarationCode,
        title: dec.title,
        dueDate: dec.dueDate,
        daysRemaining: inp.daysRemaining,
        checklistPassed: inp.checklistPassed,
        missingDocs: inp.missingDocs,
        nextStatus,
        recommendation: audited.priorityAction || '',
        preCheckNote: audited.preCheckNote || '',
      });
    }

    await writeAuditLog(client, 'WF14', 'DECLARATION_PRECHECK_AND_REMINDER', 'SUCCESS', `WF14 AI kiểm tra ${results.length} tờ khai (${alertCount} cảnh báo)`, {
      checkedCount: results.length,
      alertCount,
      summary: data.summary,
      by: username,
    }, userId);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  return {
    status: 'SUCCESS',
    engine: 'legalflow-ai + rule-engine + postgres',
    aiUsed: true,
    checkedCount: results.length,
    overdueCount: data.summary?.overdueCount ?? results.filter((r) => r.daysRemaining < 0).length,
    dueSoonCount: data.summary?.dueSoonCount ?? results.filter((r) => r.daysRemaining >= 0 && r.daysRemaining <= 7).length,
    missingDocsCount: data.summary?.missingDocsTotal ?? results.filter((r) => !r.checklistPassed).length,
    readyCount: data.summary?.readyCount ?? results.filter((r) => r.checklistPassed).length,
    alertCount,
    wf12Notified: alertCount > 0,
    emailNotification: {
      attempted: Boolean(payload.sendEmail),
      sent: false,
      recipient: payload.recipientEmail || null,
      reason: payload.sendEmail
        ? 'Đã kiểm tra & ghi nhận cảnh báo (chế độ Local AI chưa cấu hình SMTP gửi mail trực tiếp).'
        : 'Không bật tùy chọn gửi Email.',
    },
    results,
    checkedAt: todayIso,
  };
}

async function executeAiWorkflow(code, payload, { userId, username }) {
  switch (code) {
    case 'WF01': return runWf01(payload, userId, username);
    case 'WF02': return runWf02(payload, userId, username);
    case 'WF03': return runWf03(payload, userId, username);
    case 'WF04': return runWf04(payload, userId, username);
    case 'WF05': return runWf05(payload, userId, username);
    case 'WF06': return runWf06(payload, userId, username);
    case 'WF08': return runWf08(payload, userId, username);
    case 'WF09': return runWf09(payload, userId, username);
    case 'WF10': return runWf10(payload, userId, username);
    case 'WF11': return runWf11(payload, userId, username);
    case 'WF12': return runWf12(payload, userId, username);
    case 'WF14': return runWf14(payload, userId, username);
    default:
      throw new HttpError(400, `Quy trình ${code} chưa hỗ trợ chạy qua AI Engine cục bộ.`, 'AI_WORKFLOW_UNSUPPORTED');
  }
}

module.exports = {
  AI_WORKFLOW_CODES,
  executeAiWorkflow,
};
