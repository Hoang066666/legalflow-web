const express = require('express');
const { randomUUID } = require('node:crypto');
const { pool, HttpError, asyncRoute, parseJson, assertIsoDate, writeAuditLog } = require('../db');
const { seedDemoDeclarations } = require('../schema');
const { requireAuth, requireRole, getScopeUserId } = require('../auth');

function todayVnIso() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

const DECLARATION_SELECT_FIELDS = `
  id, declaration_code, title, category, authority, frequency,
  period_label, declaration_year,
  TO_CHAR(due_date, 'YYYY-MM-DD') AS due_date_str,
  responsible_department, legal_basis, estimated_penalty,
  required_documents, checklist_passed, status,
  TO_CHAR(submitted_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD HH24:MI') AS submitted_at_str,
  submission_receipt,
  TO_CHAR(archived_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD HH24:MI') AS archived_at_str,
  archive_folder, notes, created_at, updated_at,
  (SELECT COUNT(*)::int FROM declaration_attachments da WHERE da.declaration_id = mandatory_declarations.id) AS attachment_count
`;

function mapDeclaration(row) {
  return {
    id: row.id,
    declarationCode: row.declaration_code,
    title: row.title,
    category: row.category || 'tax',
    authority: row.authority || '',
    frequency: row.frequency || 'quarterly',
    periodLabel: row.period_label || '',
    declarationYear: Number(row.declaration_year) || 2026,
    dueDate: row.due_date_str || '',
    responsibleDepartment: row.responsible_department || 'Phòng Pháp chế & Kế toán',
    legalBasis: row.legal_basis || '',
    estimatedPenalty: row.estimated_penalty || '',
    requiredDocuments: parseJson(row.required_documents, []),
    checklistPassed: Boolean(row.checklist_passed),
    status: row.status || 'pending',
    submittedAt: row.submitted_at_str || null,
    submissionReceipt: row.submission_receipt || '',
    archivedAt: row.archived_at_str || null,
    archiveFolder: row.archive_folder || '',
    notes: row.notes || '',
    attachmentCount: Number(row.attachment_count) || 0,
    createdAt: row.created_at || null,
    updatedAt: row.updated_at || null,
  };
}

function normalizeRequiredDocuments(docs) {
  if (!Array.isArray(docs)) return [];
  return docs
    .map((d) => {
      if (typeof d === 'string') {
        const name = d.trim();
        return name ? { name, ready: false, note: '' } : null;
      }
      if (!d || typeof d !== 'object') return null;
      const name = String(d.name || '').trim();
      if (!name) return null;
      return {
        name,
        ready: Boolean(d.ready),
        note: String(d.note || '').trim(),
      };
    })
    .filter(Boolean);
}

function createComplianceRouter() {
  const router = express.Router();

  // ==========================================
  // WF10: Tiêu chí & Kiểm tra tuân thủ
  // ==========================================
  router.get('/api/compliance/criteria', requireAuth, asyncRoute(async (req, res) => {
    const userId = getScopeUserId(req);
    const { rows } = await pool.query(
      `SELECT id, category_id AS "categoryId", title, law_reference AS "lawReference",
              importance, description, keywords, is_custom AS "isCustom", created_at AS "createdAt"
       FROM compliance_criteria
       WHERE user_id IS NULL OR ($1::text IS NOT NULL AND user_id = $1)
       ORDER BY is_custom ASC, id ASC`,
      [userId],
    );
    res.json(rows.map((r) => ({ ...r, keywords: parseJson(r.keywords, []) })));
  }));

  router.post('/api/compliance/criteria', requireAuth, requireRole('admin', 'user'), asyncRoute(async (req, res) => {
    const userId = getScopeUserId(req);
    const categoryId = String(req.body?.categoryId || 'authority').trim();
    const title = String(req.body?.title || '').trim();
    const lawReference = String(req.body?.lawReference || 'Quy định nội bộ').trim();
    const importance = req.body?.importance === 'Bắt buộc' ? 'Bắt buộc' : 'Quan trọng';
    const description = String(req.body?.description || title).trim();
    const keywords = Array.isArray(req.body?.keywords)
      ? req.body.keywords.map((k) => String(k).trim()).filter(Boolean)
      : String(req.body?.keywords || '')
          .split(',')
          .map((k) => k.trim())
          .filter(Boolean);

    if (!title || title.length > 255) {
      throw new HttpError(400, 'Tên tiêu chí tuân thủ không hợp lệ (1-255 ký tự).', 'INVALID_CRITERIA');
    }

    const id = `CUST-${randomUUID().slice(0, 6).toUpperCase()}`;
    const { rows } = await pool.query(
      `INSERT INTO compliance_criteria (id, user_id, category_id, title, law_reference, importance, description, keywords, is_custom)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, true)
       RETURNING id, category_id AS "categoryId", title, law_reference AS "lawReference",
                 importance, description, keywords, is_custom AS "isCustom", created_at AS "createdAt"`,
      [id, userId, categoryId, title, lawReference, importance, description, JSON.stringify(keywords)],
    );
    res.status(201).json({ ...rows[0], keywords: parseJson(rows[0].keywords, []) });
  }));

  router.delete('/api/compliance/criteria/:id', requireAuth, requireRole('admin', 'user'), asyncRoute(async (req, res) => {
    const userId = getScopeUserId(req);
    const { rowCount } = await pool.query(
      'DELETE FROM compliance_criteria WHERE id = $1 AND is_custom = true AND ($2::text IS NULL OR user_id = $2)',
      [req.params.id, userId],
    );
    if (!rowCount) {
      throw new HttpError(404, 'Không tìm thấy tiêu chí tùy chỉnh hoặc không được phép xóa tiêu chí mặc định.', 'CRITERIA_NOT_FOUND');
    }
    res.json({ ok: true });
  }));

  router.get('/api/compliance', requireAuth, asyncRoute(async (req, res) => {
    const userId = getScopeUserId(req);
    const { rows } = await pool.query(
      `SELECT cc.contract_id AS "contractId",
              COUNT(*)::int AS "totalChecks",
              COUNT(*) FILTER (WHERE cc.status = 'pass')::int AS "passCount",
              COUNT(*) FILTER (WHERE cc.status = 'warning')::int AS "warningCount",
              COUNT(*) FILTER (WHERE cc.status = 'fail')::int AS "failCount",
              MAX(cc.created_at) AS "lastCheckedAt",
              cm.general_note AS "generalNote"
       FROM contract_compliance_checks cc
       JOIN contracts c ON c.id = cc.contract_id
       LEFT JOIN contract_compliance_meta cm ON cm.contract_id = cc.contract_id
       WHERE ($1::text IS NULL OR c.user_id = $1)
       GROUP BY cc.contract_id, cm.general_note`,
      [userId],
    );
    res.json(rows);
  }));

  router.get('/api/compliance/:contractId', requireAuth, asyncRoute(async (req, res) => {
    const { contractId } = req.params;
    const userId = getScopeUserId(req);
    const exists = await pool.query('SELECT id FROM contracts WHERE id = $1 AND ($2::text IS NULL OR user_id = $2)', [contractId, userId]);
    if (!exists.rows.length) {
      throw new HttpError(404, 'Không tìm thấy hợp đồng.', 'CONTRACT_NOT_FOUND');
    }
    const [checksRes, metaRes] = await Promise.all([
      pool.query(
        `SELECT criteria_id, category, title, status, evidence, law_reference, notes, created_at
         FROM contract_compliance_checks
         WHERE contract_id = $1
         ORDER BY criteria_id`,
        [contractId],
      ),
      pool.query(
        'SELECT general_note, updated_by, updated_at FROM contract_compliance_meta WHERE contract_id = $1',
        [contractId],
      ),
    ]);

    const evaluations = {};
    for (const r of checksRes.rows) {
      evaluations[r.criteria_id] = {
        status: r.status,
        evidence: r.evidence || '',
        title: r.title,
        category: r.category,
        lawReference: r.law_reference || '',
        notes: r.notes || '',
      };
    }

    res.json({
      contractId,
      count: checksRes.rows.length,
      evaluations,
      generalNote: metaRes.rows[0]?.general_note || '',
      updatedBy: metaRes.rows[0]?.updated_by || null,
      updatedAt: metaRes.rows[0]?.updated_at || null,
    });
  }));

  router.post('/api/compliance/:contractId', requireAuth, requireRole('admin', 'user'), asyncRoute(async (req, res) => {
    const { contractId } = req.params;
    const { evaluations = {}, criteria = [], generalNote } = req.body ?? {};

    if (!contractId || typeof evaluations !== 'object' || Array.isArray(evaluations)) {
      throw new HttpError(400, 'Dữ liệu đánh giá tuân thủ không hợp lệ.', 'INVALID_COMPLIANCE_PAYLOAD');
    }

    const userId = getScopeUserId(req);
    const exists = await pool.query('SELECT id, title, user_id FROM contracts WHERE id = $1 AND ($2::text IS NULL OR user_id = $2)', [contractId, userId]);
    if (!exists.rows.length) {
      throw new HttpError(404, 'Không tìm thấy hợp đồng để lưu đánh giá tuân thủ.', 'CONTRACT_NOT_FOUND');
    }

    const critMap = {};
    if (Array.isArray(criteria)) {
      criteria.forEach((c) => {
        if (c && c.id) critMap[c.id] = c;
      });
    }

    const entries = Object.entries(evaluations);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (const [critId, val] of entries) {
        const rawStatus = typeof val === 'object' ? (val?.status || 'pending') : 'pending';
        const status = ['pass', 'warning', 'fail', 'pending'].includes(rawStatus) ? rawStatus : 'pending';
        const evidence = typeof val === 'object' ? String(val?.evidence || '') : String(val || '');
        const critInfo = critMap[critId] || {};
        const title = String(val?.title || critInfo.title || `Tiêu chí ${critId}`).slice(0, 255);
        const category = String(val?.category || critInfo.categoryId || 'general').slice(0, 50);
        const lawRef = String(val?.lawReference || critInfo.lawReference || '').slice(0, 255);
        const notes = String(val?.notes || `Cập nhật bởi ${req.user.username}`);

        await client.query(
          `INSERT INTO contract_compliance_checks (contract_id, criteria_id, category, title, status, evidence, law_reference, notes)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           ON CONFLICT (contract_id, criteria_id) DO UPDATE
           SET status = EXCLUDED.status,
               evidence = EXCLUDED.evidence,
               title = COALESCE(NULLIF(EXCLUDED.title, ''), contract_compliance_checks.title),
               category = COALESCE(NULLIF(EXCLUDED.category, ''), contract_compliance_checks.category),
               law_reference = COALESCE(NULLIF(EXCLUDED.law_reference, ''), contract_compliance_checks.law_reference),
               notes = EXCLUDED.notes`,
          [contractId, critId, category, title, status, evidence, lawRef, notes],
        );
      }

      if (typeof generalNote === 'string') {
        await client.query(
          `INSERT INTO contract_compliance_meta (contract_id, general_note, updated_by, updated_at)
           VALUES ($1, $2, $3, CURRENT_TIMESTAMP)
           ON CONFLICT (contract_id) DO UPDATE
           SET general_note = EXCLUDED.general_note,
               updated_by = EXCLUDED.updated_by,
               updated_at = CURRENT_TIMESTAMP`,
          [contractId, generalNote, req.user.username],
        );
      }

      await writeAuditLog(
        client,
        'WF10',
        'COMPLIANCE_SAVED',
        'SUCCESS',
        `Lưu ${entries.length} tiêu chí tuân thủ cho hợp đồng "${exists.rows[0].title}"`,
        { contractId, savedCount: entries.length, by: req.user.username },
        exists.rows[0].user_id || userId,
      );

      await client.query('COMMIT');
      res.json({ ok: true, savedCount: entries.length });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }));

  router.delete('/api/compliance/:contractId', requireAuth, requireRole('admin', 'user'), asyncRoute(async (req, res) => {
    const { contractId } = req.params;
    const userId = getScopeUserId(req);
    const exists = await pool.query('SELECT id, user_id FROM contracts WHERE id = $1 AND ($2::text IS NULL OR user_id = $2)', [contractId, userId]);
    if (!exists.rows.length) {
      throw new HttpError(404, 'Không tìm thấy hợp đồng.', 'CONTRACT_NOT_FOUND');
    }
    await pool.query('DELETE FROM contract_compliance_checks WHERE contract_id = $1', [contractId]);
    await pool.query('DELETE FROM contract_compliance_meta WHERE contract_id = $1', [contractId]);
    await writeAuditLog(pool, 'WF10', 'COMPLIANCE_RESET', 'SUCCESS', `Làm mới kết quả tuân thủ cho hợp đồng ${contractId}`, {
      contractId,
      by: req.user.username,
    }, exists.rows[0].user_id || userId);
    res.json({ ok: true });
  }));

  // ==========================================
  // WF11: Thời hạn & Nghĩa vụ (Obligations)
  // ==========================================
  router.get('/api/obligations', requireAuth, asyncRoute(async (req, res) => {
    const userId = getScopeUserId(req);
    const contractId = req.query.contractId;
    const todayVn = `(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Ho_Chi_Minh')::date`;
    const conditions = ['($1::text IS NULL OR c.user_id = $1)'];
    const params = [userId];
    if (contractId) {
      params.push(contractId);
      conditions.push(`o.contract_id = $${params.length}`);
    }
    const query = `
      SELECT o.id, o.contract_id AS "contractId", c.title AS "contractTitle", c.partner,
             o.type, o.title, TO_CHAR(o.due_date, 'YYYY-MM-DD') AS "dueDate",
             o.responsible_party AS "responsibleParty", o.responsible_party_name AS "responsiblePartyName",
             o.clause_ref AS "clauseRef", o.amount, o.status,
             TO_CHAR(o.completed_at, 'YYYY-MM-DD') AS "completedAt",
             CASE
               WHEN o.status = 'completed' THEN 'completed'
               WHEN o.due_date < ${todayVn} THEN 'overdue'
               WHEN o.due_date = ${todayVn} THEN 'due_today'
               WHEN o.due_date <= (${todayVn} + INTERVAL '7 days') THEN 'due_soon'
               ELSE 'upcoming'
             END AS urgency,
             o.notes, o.created_at AS "createdAt"
      FROM contract_obligations o
      JOIN contracts c ON o.contract_id = c.id
      WHERE ${conditions.join(' AND ')}
      ORDER BY o.due_date ASC, o.id DESC
    `;

    const { rows } = await pool.query(query, params);
    res.json(rows);
  }));

  router.post('/api/obligations', requireAuth, requireRole('admin', 'user'), asyncRoute(async (req, res) => {
    const userId = getScopeUserId(req);
    const {
      contractId, type, title, dueDate, responsibleParty,
      responsiblePartyName, clauseRef, amount, notes,
    } = req.body ?? {};

    if (!contractId || !String(title || '').trim() || !dueDate) {
      throw new HttpError(400, 'Thiếu thông tin hợp đồng, tiêu đề hoặc ngày đến hạn.', 'OBLIGATION_REQUIRED_FIELDS');
    }

    const contractRes = await pool.query('SELECT id, user_id FROM contracts WHERE id = $1 AND ($2::text IS NULL OR user_id = $2)', [contractId, userId]);
    if (!contractRes.rows.length) {
      throw new HttpError(404, 'Không tìm thấy hợp đồng được chọn.', 'CONTRACT_NOT_FOUND');
    }

    const cleanDueDate = assertIsoDate(dueDate, 'Ngày đến hạn');
    const validTypes = ['payment', 'deliverable', 'renewal', 'warranty', 'compliance'];
    const oblType = validTypes.includes(type) ? type : 'payment';
    const party = ['internal', 'partner'].includes(responsibleParty) ? responsibleParty : 'internal';

    const { rows } = await pool.query(
      `INSERT INTO contract_obligations (
         contract_id, type, title, due_date, responsible_party,
         responsible_party_name, clause_ref, amount, notes, status
       )
       VALUES ($1, $2, $3, $4::date, $5, $6, $7, $8, $9, 'pending')
       ON CONFLICT (contract_id, title) DO UPDATE
       SET type = EXCLUDED.type,
           due_date = EXCLUDED.due_date,
           responsible_party = EXCLUDED.responsible_party,
           responsible_party_name = EXCLUDED.responsible_party_name,
           clause_ref = EXCLUDED.clause_ref,
           amount = EXCLUDED.amount,
           notes = EXCLUDED.notes
       RETURNING id, contract_id AS "contractId", type, title,
                 TO_CHAR(due_date, 'YYYY-MM-DD') AS "dueDate",
                 responsible_party AS "responsibleParty",
                 responsible_party_name AS "responsiblePartyName",
                 clause_ref AS "clauseRef", amount, status, notes`,
      [
        contractId, oblType, String(title).trim().slice(0, 255), cleanDueDate, party,
        String(responsiblePartyName || '').trim().slice(0, 255),
        String(clauseRef || '').trim().slice(0, 255),
        amount ? String(amount).trim().slice(0, 100) : null,
        String(notes || '').trim(),
      ],
    );

    await writeAuditLog(pool, 'WF11', 'OBLIGATION_SAVED', 'SUCCESS', `Lưu nghĩa vụ "${rows[0].title}" (hạn ${cleanDueDate})`, {
      obligationId: rows[0].id,
      contractId,
      by: req.user.username,
    }, contractRes.rows[0].user_id || userId);

    res.status(201).json(rows[0]);
  }));

  async function handleObligationUpdate(req, res) {
    const { id } = req.params;
    const {
      status, completedAt, notes, dueDate, urgency,
      type, title, responsibleParty, responsiblePartyName, clauseRef, amount,
    } = req.body ?? {};

    const isNumeric = /^\d+$/.test(String(id));
    const updates = [];
    const params = [isNumeric ? parseInt(id, 10) : String(id)];

    if (typeof title === 'string' && title.trim()) {
      params.push(title.trim().slice(0, 255));
      updates.push(`title = $${params.length}`);
    }
    if (type && ['payment', 'deliverable', 'renewal', 'warranty', 'compliance'].includes(type)) {
      params.push(type);
      updates.push(`type = $${params.length}`);
    }
    if (responsibleParty && ['internal', 'partner'].includes(responsibleParty)) {
      params.push(responsibleParty);
      updates.push(`responsible_party = $${params.length}`);
    }
    if (typeof responsiblePartyName === 'string') {
      params.push(responsiblePartyName.trim().slice(0, 255));
      updates.push(`responsible_party_name = $${params.length}`);
    }
    if (typeof clauseRef === 'string') {
      params.push(clauseRef.trim().slice(0, 255));
      updates.push(`clause_ref = $${params.length}`);
    }
    if (amount !== undefined) {
      params.push(amount ? String(amount).trim().slice(0, 100) : null);
      updates.push(`amount = $${params.length}`);
    }

    if (status && ['pending', 'completed'].includes(status)) {
      params.push(status);
      updates.push(`status = $${params.length}`);
      if (status === 'completed') {
        const cleanComp = completedAt ? assertIsoDate(completedAt, 'Ngày hoàn thành') : todayVnIso();
        params.push(cleanComp);
        updates.push(`completed_at = $${params.length}::date`);
      } else {
        updates.push('completed_at = NULL');
      }
    }

    if (dueDate !== undefined) {
      const cleanDate = assertIsoDate(dueDate, 'Ngày đến hạn');
      params.push(cleanDate);
      updates.push(`due_date = $${params.length}::date`);
    }

    if (typeof urgency === 'string' && ['overdue', 'due_today', 'due_soon', 'upcoming', 'normal', 'completed'].includes(urgency)) {
      params.push(urgency);
      updates.push(`urgency = $${params.length}`);
    }

    if (typeof notes === 'string') {
      params.push(notes);
      updates.push(`notes = $${params.length}`);
    }

    if (!updates.length) {
      throw new HttpError(400, 'Không có trường dữ liệu nào cần cập nhật.', 'NO_UPDATES');
    }

    const userId = getScopeUserId(req);
    params.push(userId);
    const idCondition = isNumeric ? 'o.id = $1' : 'o.title = $1';
    const { rows } = await pool.query(
      `UPDATE contract_obligations o
       SET ${updates.join(', ')}
       FROM contracts c
       WHERE ${idCondition} AND c.id = o.contract_id AND ($${params.length}::text IS NULL OR c.user_id = $${params.length})
       RETURNING o.id, o.contract_id AS "contractId", o.type, o.title,
                 TO_CHAR(o.due_date, 'YYYY-MM-DD') AS "dueDate",
                 o.responsible_party AS "responsibleParty",
                 o.responsible_party_name AS "responsiblePartyName",
                 o.clause_ref AS "clauseRef", o.amount,
                 o.urgency, o.status, TO_CHAR(o.completed_at, 'YYYY-MM-DD') AS "completedAt", o.notes`,
      params,
    );

    if (!rows.length) {
      throw new HttpError(404, 'Không tìm thấy mốc nghĩa vụ.', 'OBLIGATION_NOT_FOUND');
    }

    res.json(rows[0]);
  }

  router.patch('/api/obligations/:id', requireAuth, requireRole('admin', 'user'), asyncRoute(handleObligationUpdate));
  router.put('/api/obligations/:id', requireAuth, requireRole('admin', 'user'), asyncRoute(handleObligationUpdate));

  router.delete('/api/obligations/:id', requireAuth, requireRole('admin', 'user'), asyncRoute(async (req, res) => {
    const { id } = req.params;
    const userId = getScopeUserId(req);
    const isNumeric = /^\d+$/.test(String(id));
    const { rowCount } = await pool.query(
      isNumeric
        ? 'DELETE FROM contract_obligations o USING contracts c WHERE o.id = $1 AND c.id = o.contract_id AND ($2::text IS NULL OR c.user_id = $2)'
        : 'DELETE FROM contract_obligations o USING contracts c WHERE o.title = $1 AND c.id = o.contract_id AND ($2::text IS NULL OR c.user_id = $2)',
      [isNumeric ? parseInt(id, 10) : String(id), userId],
    );
    if (!rowCount) {
      throw new HttpError(404, 'Không tìm thấy nghĩa vụ cần xóa.', 'OBLIGATION_NOT_FOUND');
    }
    res.json({ ok: true });
  }));

  // ==========================================
  // WF12: Cảnh báo & Báo cáo (Alerts with description)
  // ==========================================
  router.get('/api/alerts', requireAuth, asyncRoute(async (req, res) => {
    const userId = getScopeUserId(req);
    const { contractId, status, severity } = req.query;
    const conditions = ['($1::text IS NULL OR a.user_id = $1 OR c.user_id = $1)'];
    const params = [userId];

    if (contractId) {
      params.push(String(contractId));
      conditions.push(`a.contract_id = $${params.length}`);
    }
    if (status && ['new', 'in_progress', 'resolved', 'dismissed'].includes(String(status))) {
      params.push(String(status));
      conditions.push(`a.status = $${params.length}`);
    }
    if (severity && ['critical', 'warning', 'info'].includes(String(severity))) {
      params.push(String(severity));
      conditions.push(`a.severity = $${params.length}`);
    }

    const query = `
      SELECT a.id, a.alert_id AS "alertId", a.contract_id AS "contractId",
             c.title AS "contractTitle", c.partner,
             a.source, a.severity, a.title, a.description,
             a.financial_risk AS "financialRisk", a.legal_basis AS "legalBasis",
             a.recommendation, a.assigned_to AS "assignedTo",
             a.status, TO_CHAR(a.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD HH24:MI') AS "createdAt"
      FROM contract_alerts a
      LEFT JOIN contracts c ON a.contract_id = c.id
      WHERE ${conditions.join(' AND ')}
      ORDER BY a.created_at DESC, a.id DESC
    `;

    const { rows } = await pool.query(query, params);
    res.json(rows);
  }));

  router.post('/api/alerts', requireAuth, requireRole('admin', 'user'), asyncRoute(async (req, res) => {
    const userId = getScopeUserId(req);
    const {
      alertId, contractId, source, severity, title, description,
      financialRisk, legalBasis, recommendation, assignedTo, status, preserveResolvedStatus,
    } = req.body ?? {};

    if (!String(title || '').trim()) {
      throw new HttpError(400, 'Thiếu tiêu đề cảnh báo.', 'ALERT_TITLE_REQUIRED');
    }

    let resolvedOwnerId = userId;
    if (contractId) {
      const cCheck = await pool.query('SELECT id, user_id FROM contracts WHERE id = $1 AND ($2::text IS NULL OR user_id = $2)', [contractId, userId]);
      if (!cCheck.rows.length) {
        throw new HttpError(404, 'Hợp đồng liên kết cảnh báo không tồn tại.', 'CONTRACT_NOT_FOUND');
      }
      resolvedOwnerId = cCheck.rows[0].user_id || userId;
    }

    const idCode = String(alertId || '').trim() || `ALT-${randomUUID().slice(0, 8).toUpperCase()}`;
    const sev = ['critical', 'warning', 'info'].includes(severity) ? severity : 'warning';
    const stat = ['new', 'in_progress', 'resolved', 'dismissed'].includes(status) ? status : 'new';
    const src = String(source || '').trim() || 'compliance';

    const statusUpdateSql = preserveResolvedStatus
      ? `CASE WHEN contract_alerts.status IN ('in_progress', 'resolved', 'dismissed') THEN contract_alerts.status ELSE EXCLUDED.status END`
      : 'EXCLUDED.status';

    const { rows } = await pool.query(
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
           status = ${statusUpdateSql}
       RETURNING id, alert_id AS "alertId", contract_id AS "contractId",
                 source, severity, title, description, financial_risk AS "financialRisk",
                 legal_basis AS "legalBasis", recommendation, assigned_to AS "assignedTo",
                 status, TO_CHAR(created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD HH24:MI') AS "createdAt"`,
      [
        idCode, resolvedOwnerId, contractId || null, src, sev, String(title).trim().slice(0, 255),
        String(description || '').trim(),
        String(financialRisk || '').trim(), String(legalBasis || '').trim(),
        String(recommendation || '').trim(),
        String(assignedTo || '').trim() || req.user.username,
        stat,
      ],
    );

    await writeAuditLog(pool, 'WF12', 'ALERT_SAVED', 'SUCCESS', `Tạo/cập nhật cảnh báo [${sev}] ${rows[0].title}`, {
      alertId: rows[0].alertId,
      contractId: rows[0].contractId,
      by: req.user.username,
    }, resolvedOwnerId);

    res.status(201).json(rows[0]);
  }));

  async function handleAlertUpdate(req, res) {
    const { id } = req.params;
    const { status, assignedTo, recommendation, severity, title, description, financialRisk, legalBasis } = req.body ?? {};

    const isNumeric = /^\d+$/.test(String(id));
    const updates = [];
    const params = [isNumeric ? parseInt(id, 10) : String(id)];

    if (status && ['new', 'in_progress', 'resolved', 'dismissed'].includes(status)) {
      params.push(status);
      updates.push(`status = $${params.length}`);
    }
    if (severity && ['critical', 'warning', 'info'].includes(severity)) {
      params.push(severity);
      updates.push(`severity = $${params.length}`);
    }
    if (typeof title === 'string' && title.trim()) {
      params.push(title.trim().slice(0, 255));
      updates.push(`title = $${params.length}`);
    }
    if (typeof description === 'string') {
      params.push(description.trim());
      updates.push(`description = $${params.length}`);
    }
    if (typeof financialRisk === 'string') {
      params.push(financialRisk.trim());
      updates.push(`financial_risk = $${params.length}`);
    }
    if (typeof legalBasis === 'string') {
      params.push(legalBasis.trim());
      updates.push(`legal_basis = $${params.length}`);
    }
    if (typeof assignedTo === 'string') {
      params.push(assignedTo.trim().slice(0, 100));
      updates.push(`assigned_to = $${params.length}`);
    }
    if (typeof recommendation === 'string') {
      params.push(recommendation.trim());
      updates.push(`recommendation = $${params.length}`);
    }

    if (!updates.length) {
      throw new HttpError(400, 'Không có thông tin cần cập nhật.', 'NO_UPDATES');
    }

    const userId = getScopeUserId(req);
    params.push(userId);
    const idCondition = isNumeric ? '(contract_alerts.id = $1 OR contract_alerts.alert_id = $1::text)' : 'contract_alerts.alert_id = $1';
    const { rows } = await pool.query(
      `UPDATE contract_alerts
       SET ${updates.join(', ')}
       WHERE ${idCondition}
         AND (
           $${params.length}::text IS NULL
           OR contract_alerts.user_id = $${params.length}
           OR EXISTS (
             SELECT 1 FROM contracts c
             WHERE c.id = contract_alerts.contract_id AND c.user_id = $${params.length}
           )
         )
       RETURNING id, alert_id AS "alertId", contract_id AS "contractId",
                 source, severity, title, description,
                 financial_risk AS "financialRisk", legal_basis AS "legalBasis",
                 recommendation, assigned_to AS "assignedTo", status,
                 TO_CHAR(created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD HH24:MI') AS "createdAt"`,
      params,
    );

    if (!rows.length) {
      throw new HttpError(404, 'Không tìm thấy cảnh báo.', 'ALERT_NOT_FOUND');
    }

    res.json(rows[0]);
  }

  router.patch('/api/alerts/:id', requireAuth, requireRole('admin', 'user'), asyncRoute(handleAlertUpdate));
  router.put('/api/alerts/:id', requireAuth, requireRole('admin', 'user'), asyncRoute(handleAlertUpdate));

  router.delete('/api/alerts/:id', requireAuth, requireRole('admin', 'user'), asyncRoute(async (req, res) => {
    const { id } = req.params;
    const userId = getScopeUserId(req);
    const isNumeric = /^\d+$/.test(String(id));
    const { rowCount } = await pool.query(
      isNumeric
        ? `DELETE FROM contract_alerts
           WHERE (contract_alerts.id = $1 OR contract_alerts.alert_id = $1::text)
             AND ($2::text IS NULL OR contract_alerts.user_id = $2 OR EXISTS (SELECT 1 FROM contracts c WHERE c.id = contract_alerts.contract_id AND c.user_id = $2))`
        : `DELETE FROM contract_alerts
           WHERE contract_alerts.alert_id = $1
             AND ($2::text IS NULL OR contract_alerts.user_id = $2 OR EXISTS (SELECT 1 FROM contracts c WHERE c.id = contract_alerts.contract_id AND c.user_id = $2))`,
      [isNumeric ? parseInt(id, 10) : String(id), userId],
    );
    if (!rowCount) {
      throw new HttpError(404, 'Không tìm thấy cảnh báo cần xóa.', 'ALERT_NOT_FOUND');
    }
    res.json({ ok: true });
  }));

  router.get('/api/reports/summary', requireAuth, asyncRoute(async (req, res) => {
    const userId = getScopeUserId(req);
    const todayVnSql = "(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Ho_Chi_Minh')::date";
    const [contractsRes, alertsRes, obligationsRes, declarationsRes] = await Promise.all([
      pool.query(
        'SELECT COUNT(*)::int AS total FROM contracts WHERE ($1::text IS NULL OR user_id = $1)',
        [userId],
      ),
      pool.query(
        `SELECT a.severity, a.status, a.contract_id
         FROM contract_alerts a
         LEFT JOIN contracts c ON c.id = a.contract_id
         WHERE ($1::text IS NULL OR a.user_id = $1 OR c.user_id = $1)`,
        [userId],
      ),
      pool.query(
        `SELECT COUNT(*) FILTER (WHERE o.status = 'pending')::int AS pending,
                COUNT(*) FILTER (WHERE o.status = 'pending' AND o.due_date < ${todayVnSql})::int AS overdue
         FROM contract_obligations o
         JOIN contracts c ON c.id = o.contract_id
         WHERE ($1::text IS NULL OR c.user_id = $1)`,
        [userId],
      ),
      pool.query(
        `SELECT COUNT(*) FILTER (WHERE status IN ('pending', 'ready'))::int AS pending,
                COUNT(*) FILTER (WHERE status IN ('pending', 'ready') AND due_date < ${todayVnSql})::int AS overdue
         FROM mandatory_declarations
         WHERE ($1::text IS NULL OR user_id = $1)`,
        [userId],
      ),
    ]);

    const rows = alertsRes.rows;
    const active = rows.filter((a) => !['resolved', 'dismissed'].includes(String(a.status || 'new')));
    const criticalCount = active.filter((a) => a.severity === 'critical').length;
    const warningCount = active.filter((a) => a.severity === 'warning').length;
    const inProgressCount = rows.filter((a) => a.status === 'in_progress').length;
    const resolvedCount = rows.filter((a) => a.status === 'resolved').length;
    const dismissedCount = rows.filter((a) => a.status === 'dismissed').length;
    const healthScore = Math.max(10, Math.min(100, Math.round(100 - (criticalCount * 15 + warningCount * 5))));
    const healthStatus = (criticalCount > 0 || healthScore < 70)
      ? 'Rủi ro cao — Cần hành động khẩn cấp'
      : ((warningCount > 0 || healthScore < 85) ? 'Cần chú ý theo dõi & rà soát' : 'An toàn cao');
    const affectedContractIds = new Set(active.map((a) => a.contract_id).filter(Boolean));
    const totalContracts = contractsRes.rows[0]?.total || 0;

    res.json({
      totalContracts,
      totalAlerts: rows.length,
      openAlerts: active.length,
      criticalCount,
      warningCount,
      inProgressCount,
      resolvedCount,
      dismissedCount,
      healthScore,
      healthStatus,
      affectedContractsCount: affectedContractIds.size,
      safeContractsCount: Math.max(0, totalContracts - affectedContractIds.size),
      obligationsPending: obligationsRes.rows[0]?.pending || 0,
      obligationsOverdue: obligationsRes.rows[0]?.overdue || 0,
      declarationsPending: declarationsRes.rows[0]?.pending || 0,
      declarationsOverdue: declarationsRes.rows[0]?.overdue || 0,
    });
  }));

  // ==========================================
  // WF14: Kê khai Bắt buộc (Mandatory Declarations & Attachments)
  // ==========================================
  router.get('/api/declarations', requireAuth, asyncRoute(async (req, res) => {
    const userId = getScopeUserId(req);
    const { year, status, category, period, archivedOnly } = req.query;
    const conditions = ['($1::text IS NULL OR user_id = $1)'];
    const params = [userId];

    if (year && /^\d{4}$/.test(String(year))) {
      params.push(parseInt(String(year), 10));
      conditions.push(`declaration_year = $${params.length}`);
    }
    if (status && ['pending', 'ready', 'submitted', 'archived'].includes(String(status))) {
      params.push(String(status));
      conditions.push(`status = $${params.length}`);
    }
    if (category && ['tax', 'labor', 'insurance', 'finance', 'regulatory'].includes(String(category))) {
      params.push(String(category));
      conditions.push(`category = $${params.length}`);
    }
    if (period && String(period).trim()) {
      params.push(`%${String(period).trim()}%`);
      conditions.push(`period_label ILIKE $${params.length}`);
    }
    if (archivedOnly === 'true') {
      conditions.push(`status IN ('submitted', 'archived')`);
    }

    const query = `
      SELECT ${DECLARATION_SELECT_FIELDS}
      FROM mandatory_declarations
      WHERE ${conditions.join(' AND ')}
      ORDER BY due_date ASC, id DESC
    `;

    const { rows } = await pool.query(query, params);
    res.json(rows.map(mapDeclaration));
  }));

  router.post('/api/declarations/reset-demo', requireAuth, requireRole('admin', 'user'), asyncRoute(async (req, res) => {
    const userId = getScopeUserId(req) || req.user.id;
    await seedDemoDeclarations(true, userId);
    const { rows } = await pool.query(
      `SELECT ${DECLARATION_SELECT_FIELDS} FROM mandatory_declarations WHERE ($1::text IS NULL OR user_id = $1) ORDER BY due_date ASC, id DESC`,
      [userId],
    );
    await writeAuditLog(pool, 'WF14', 'DECLARATIONS_DEMO_RESTORED', 'SUCCESS', 'Khôi phục dữ liệu mẫu hồ sơ kê khai', {
      by: req.user.username,
    }, userId);
    res.json(rows.map(mapDeclaration));
  }));

  router.get('/api/declarations/:id', requireAuth, asyncRoute(async (req, res) => {
    const { id } = req.params;
    const userId = getScopeUserId(req);
    const isNumeric = /^\d+$/.test(String(id));
    const { rows } = await pool.query(
      `SELECT ${DECLARATION_SELECT_FIELDS}
       FROM mandatory_declarations
       WHERE ${isNumeric ? 'id = $1' : 'declaration_code = $1'} AND ($2::text IS NULL OR user_id = $2)`,
      [isNumeric ? parseInt(id, 10) : String(id), userId],
    );
    if (!rows.length) {
      throw new HttpError(404, 'Không tìm thấy tờ khai bắt buộc.', 'DECLARATION_NOT_FOUND');
    }
    res.json(mapDeclaration(rows[0]));
  }));

  router.post('/api/declarations', requireAuth, requireRole('admin', 'user'), asyncRoute(async (req, res) => {
    const {
      declarationCode, title, category, authority, frequency,
      periodLabel, declarationYear, dueDate, responsibleDepartment,
      legalBasis, estimatedPenalty, requiredDocuments, status, notes,
    } = req.body ?? {};

    if (!String(title || '').trim() || !String(authority || '').trim() || !dueDate) {
      throw new HttpError(400, 'Thiếu tên tờ khai, cơ quan tiếp nhận hoặc hạn nộp.', 'DECLARATION_REQUIRED_FIELDS');
    }

    const validCategories = ['tax', 'labor', 'insurance', 'finance', 'regulatory'];
    const validFrequencies = ['monthly', 'quarterly', 'annual', 'one_time'];
    const validStatuses = ['pending', 'ready', 'submitted', 'archived'];

    const cleanDate = assertIsoDate(dueDate, 'Hạn nộp');
    const yearNum = Number.isFinite(Number(declarationYear)) && Number(declarationYear) > 2000
      ? parseInt(String(declarationYear), 10)
      : parseInt(cleanDate.slice(0, 4), 10);

    const docs = normalizeRequiredDocuments(requiredDocuments);
    const checklistPassed = docs.length > 0 && docs.every((d) => d.ready);
    const cat = validCategories.includes(category) ? category : 'tax';
    const freq = validFrequencies.includes(frequency) ? frequency : 'quarterly';
    const period = String(periodLabel || `Năm ${yearNum}`).trim();
    const code = String(declarationCode || `DEC-${yearNum}-${randomUUID().slice(0, 6).toUpperCase()}`).trim();

    let finalStatus = validStatuses.includes(status) ? status : (checklistPassed ? 'ready' : 'pending');
    if (finalStatus === 'pending' && checklistPassed) finalStatus = 'ready';

    const userId = getScopeUserId(req);
    const { rows } = await pool.query(
      `INSERT INTO mandatory_declarations (
         user_id, declaration_code, title, category, authority, frequency, period_label, declaration_year,
         due_date, responsible_department, legal_basis, estimated_penalty, required_documents,
         checklist_passed, status, notes
       )
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::date,$10,$11,$12,$13::jsonb,$14,$15,$16)
       ON CONFLICT (COALESCE(user_id, ''), declaration_code) DO UPDATE
       SET title = EXCLUDED.title,
           category = EXCLUDED.category,
           authority = EXCLUDED.authority,
           frequency = EXCLUDED.frequency,
           period_label = EXCLUDED.period_label,
           declaration_year = EXCLUDED.declaration_year,
           due_date = EXCLUDED.due_date,
           responsible_department = EXCLUDED.responsible_department,
           legal_basis = EXCLUDED.legal_basis,
           estimated_penalty = EXCLUDED.estimated_penalty,
           required_documents = EXCLUDED.required_documents,
           checklist_passed = EXCLUDED.checklist_passed,
           status = CASE
             WHEN mandatory_declarations.status IN ('submitted', 'archived') THEN mandatory_declarations.status
             ELSE EXCLUDED.status
           END,
           notes = EXCLUDED.notes,
           updated_at = CURRENT_TIMESTAMP
       RETURNING ${DECLARATION_SELECT_FIELDS}`,
      [
        userId || null,
        code,
        String(title).trim(),
        cat,
        String(authority).trim(),
        freq,
        period,
        yearNum,
        cleanDate,
        String(responsibleDepartment || '').trim() || 'Cá nhân',
        String(legalBasis || '').trim(),
        String(estimatedPenalty || '').trim(),
        JSON.stringify(docs),
        checklistPassed,
        finalStatus,
        String(notes || '').trim(),
      ],
    );

    await writeAuditLog(pool, 'WF14', 'DECLARATION_SAVED', 'SUCCESS', `Tạo/cập nhật tờ khai "${rows[0].title}"`, {
      declarationCode: rows[0].declaration_code,
      by: req.user.username,
    }, userId);

    res.status(201).json(mapDeclaration(rows[0]));
  }));

  async function handleDeclarationUpdate(req, res) {
    const { id } = req.params;
    const userId = getScopeUserId(req);
    const isNumeric = /^\d+$/.test(String(id));
    const idCondition = isNumeric ? 'id = $1' : 'declaration_code = $1';
    const idParam = isNumeric ? parseInt(id, 10) : String(id);

    const existing = await pool.query(
      `SELECT status FROM mandatory_declarations WHERE ${idCondition} AND ($2::text IS NULL OR user_id = $2)`,
      [idParam, userId],
    );
    if (!existing.rows.length) {
      throw new HttpError(404, 'Không tìm thấy tờ khai cần cập nhật.', 'DECLARATION_NOT_FOUND');
    }
    const currentStatus = existing.rows[0].status;

    const {
      title, category, authority, frequency, periodLabel, declarationYear,
      dueDate, responsibleDepartment, legalBasis, estimatedPenalty,
      requiredDocuments, status, notes, submissionReceipt, archiveFolder,
    } = req.body ?? {};

    const updates = [];
    const params = [idParam];

    if (typeof title === 'string' && title.trim()) {
      params.push(title.trim());
      updates.push(`title = $${params.length}`);
    }
    if (category && ['tax', 'labor', 'insurance', 'finance', 'regulatory'].includes(category)) {
      params.push(category);
      updates.push(`category = $${params.length}`);
    }
    if (typeof authority === 'string' && authority.trim()) {
      params.push(authority.trim());
      updates.push(`authority = $${params.length}`);
    }
    if (frequency && ['monthly', 'quarterly', 'annual', 'one_time'].includes(frequency)) {
      params.push(frequency);
      updates.push(`frequency = $${params.length}`);
    }
    if (typeof periodLabel === 'string' && periodLabel.trim()) {
      params.push(periodLabel.trim());
      updates.push(`period_label = $${params.length}`);
    }
    if (declarationYear !== undefined && Number.isFinite(Number(declarationYear))) {
      params.push(parseInt(String(declarationYear), 10));
      updates.push(`declaration_year = $${params.length}`);
    }
    if (dueDate !== undefined) {
      const cleanDate = assertIsoDate(dueDate, 'Hạn nộp');
      params.push(cleanDate);
      updates.push(`due_date = $${params.length}::date`);
    }
    if (typeof responsibleDepartment === 'string') {
      params.push(responsibleDepartment.trim());
      updates.push(`responsible_department = $${params.length}`);
    }
    if (typeof legalBasis === 'string') {
      params.push(legalBasis.trim());
      updates.push(`legal_basis = $${params.length}`);
    }
    if (typeof estimatedPenalty === 'string') {
      params.push(estimatedPenalty.trim());
      updates.push(`estimated_penalty = $${params.length}`);
    }

    let computedChecklistPassed = null;
    if (requiredDocuments !== undefined) {
      const docs = normalizeRequiredDocuments(requiredDocuments);
      computedChecklistPassed = docs.length > 0 && docs.every((d) => d.ready);
      params.push(JSON.stringify(docs));
      updates.push(`required_documents = $${params.length}::jsonb`);
      params.push(computedChecklistPassed);
      updates.push(`checklist_passed = $${params.length}`);
    }

    if (status && ['pending', 'ready', 'submitted', 'archived'].includes(status)) {
      params.push(status);
      updates.push(`status = $${params.length}`);
    } else if (computedChecklistPassed !== null && ['pending', 'ready'].includes(currentStatus)) {
      params.push(computedChecklistPassed ? 'ready' : 'pending');
      updates.push(`status = $${params.length}`);
    }

    if (typeof notes === 'string') {
      params.push(notes);
      updates.push(`notes = $${params.length}`);
    }
    if (typeof submissionReceipt === 'string') {
      params.push(submissionReceipt.trim());
      updates.push(`submission_receipt = $${params.length}`);
    }
    if (typeof archiveFolder === 'string') {
      params.push(archiveFolder.trim());
      updates.push(`archive_folder = $${params.length}`);
    }

    if (!updates.length) {
      throw new HttpError(400, 'Không có trường dữ liệu nào cần cập nhật.', 'NO_UPDATES');
    }

    updates.push('updated_at = CURRENT_TIMESTAMP');
    params.push(userId);
    const userParamIdx = params.length;

    const { rows } = await pool.query(
      `UPDATE mandatory_declarations
       SET ${updates.join(', ')}
       WHERE ${idCondition} AND ($${userParamIdx}::text IS NULL OR user_id = $${userParamIdx})
       RETURNING ${DECLARATION_SELECT_FIELDS}`,
      params,
    );

    res.json(mapDeclaration(rows[0]));
  }

  router.patch('/api/declarations/:id', requireAuth, requireRole('admin', 'user'), asyncRoute(handleDeclarationUpdate));
  router.put('/api/declarations/:id', requireAuth, requireRole('admin', 'user'), asyncRoute(handleDeclarationUpdate));

  async function handleDeclarationSubmit(req, res) {
    const { id } = req.params;
    const userId = getScopeUserId(req);
    const { submissionReceipt, submittedAt, archiveImmediately, archiveFolder, notes } = req.body ?? {};
    const isNumeric = /^\d+$/.test(String(id));
    const idCondition = isNumeric ? 'id = $1' : 'declaration_code = $1';
    const idParam = isNumeric ? parseInt(id, 10) : String(id);

    const existing = await pool.query(
      `SELECT id, user_id, declaration_code, title, declaration_year, period_label, required_documents
       FROM mandatory_declarations WHERE ${idCondition} AND ($2::text IS NULL OR user_id = $2)`,
      [idParam, userId],
    );
    if (!existing.rows.length) {
      throw new HttpError(404, 'Không tìm thấy tờ khai để đánh dấu đã nộp.', 'DECLARATION_NOT_FOUND');
    }

    const row = existing.rows[0];
    const receipt = String(submissionReceipt || '').trim()
      || `RCPT-${row.declaration_year}-${String(row.id).padStart(4, '0')}`;
    const shouldArchive = Boolean(archiveImmediately);
    const folder = String(archiveFolder || `${row.declaration_year}/${row.period_label}`).trim();
    const submittedTs = submittedAt ? String(submittedAt).trim() : null;
    const docs = parseJson(row.required_documents, []).map((d) => ({ ...d, ready: true }));

    const { rows } = await pool.query(
      `UPDATE mandatory_declarations
       SET status = $2,
           checklist_passed = true,
           required_documents = $3::jsonb,
           submission_receipt = $4,
           submitted_at = COALESCE($5::timestamptz, CURRENT_TIMESTAMP),
           archived_at = CASE WHEN $6 THEN CURRENT_TIMESTAMP ELSE archived_at END,
           archive_folder = CASE WHEN $6 THEN $7 ELSE archive_folder END,
           notes = CASE WHEN LENGTH(COALESCE($8, '')) > 0 THEN $8 ELSE notes END,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $1
       RETURNING ${DECLARATION_SELECT_FIELDS}`,
      [
        row.id,
        shouldArchive ? 'archived' : 'submitted',
        JSON.stringify(docs),
        receipt,
        submittedTs,
        shouldArchive,
        folder,
        typeof notes === 'string' ? notes.trim() : '',
      ],
    );

    await writeAuditLog(
      pool,
      'WF14',
      shouldArchive ? 'DECLARATION_SUBMITTED_AND_ARCHIVED' : 'DECLARATION_SUBMITTED',
      'SUCCESS',
      `${shouldArchive ? 'Đã nộp & lưu trữ' : 'Đã nộp'} tờ khai ${row.title} (Biên nhận: ${receipt})`,
      { declarationCode: row.declaration_code, receipt, archiveFolder: shouldArchive ? folder : null, by: req.user.username },
      row.user_id || userId,
    );

    res.json(mapDeclaration(rows[0]));
  }

  router.post('/api/declarations/:id/submit', requireAuth, requireRole('admin', 'user'), asyncRoute(handleDeclarationSubmit));
  router.patch('/api/declarations/:id/submit', requireAuth, requireRole('admin', 'user'), asyncRoute(handleDeclarationSubmit));

  async function handleDeclarationArchive(req, res) {
    const { id } = req.params;
    const userId = getScopeUserId(req);
    const { archiveFolder, notes } = req.body ?? {};
    const isNumeric = /^\d+$/.test(String(id));
    const idCondition = isNumeric ? 'id = $1' : 'declaration_code = $1';
    const idParam = isNumeric ? parseInt(id, 10) : String(id);

    const existing = await pool.query(
      `SELECT id, user_id, declaration_code, title, declaration_year, period_label, submission_receipt
       FROM mandatory_declarations WHERE ${idCondition} AND ($2::text IS NULL OR user_id = $2)`,
      [idParam, userId],
    );
    if (!existing.rows.length) {
      throw new HttpError(404, 'Không tìm thấy tờ khai để lưu trữ.', 'DECLARATION_NOT_FOUND');
    }

    const row = existing.rows[0];
    const folder = String(archiveFolder || `${row.declaration_year}/${row.period_label}`).trim();
    const receipt = row.submission_receipt || `RCPT-${row.declaration_year}-${String(row.id).padStart(4, '0')}`;

    const { rows } = await pool.query(
      `UPDATE mandatory_declarations
       SET status = 'archived',
           checklist_passed = true,
           submitted_at = COALESCE(submitted_at, CURRENT_TIMESTAMP),
           submission_receipt = COALESCE(NULLIF(submission_receipt, ''), $2),
           archived_at = CURRENT_TIMESTAMP,
           archive_folder = $3,
           notes = CASE WHEN LENGTH(COALESCE($4, '')) > 0 THEN $4 ELSE notes END,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $1
       RETURNING ${DECLARATION_SELECT_FIELDS}`,
      [row.id, receipt, folder, typeof notes === 'string' ? notes.trim() : ''],
    );

    await writeAuditLog(pool, 'WF14', 'DECLARATION_ARCHIVED', 'SUCCESS', `Lưu trữ hồ sơ ${row.title} vào kho ${folder}`, {
      declarationCode: row.declaration_code,
      archiveFolder: folder,
      by: req.user.username,
    }, row.user_id || userId);

    res.json(mapDeclaration(rows[0]));
  }

  router.post('/api/declarations/:id/archive', requireAuth, requireRole('admin', 'user'), asyncRoute(handleDeclarationArchive));
  router.patch('/api/declarations/:id/archive', requireAuth, requireRole('admin', 'user'), asyncRoute(handleDeclarationArchive));

  router.delete('/api/declarations/:id', requireAuth, requireRole('admin', 'user'), asyncRoute(async (req, res) => {
    const { id } = req.params;
    const userId = getScopeUserId(req);
    const isNumeric = /^\d+$/.test(String(id));
    const { rowCount } = await pool.query(
      isNumeric
        ? 'DELETE FROM mandatory_declarations WHERE id = $1 AND ($2::text IS NULL OR user_id = $2)'
        : 'DELETE FROM mandatory_declarations WHERE declaration_code = $1 AND ($2::text IS NULL OR user_id = $2)',
      [isNumeric ? parseInt(id, 10) : String(id), userId],
    );
    if (!rowCount) {
      throw new HttpError(404, 'Không tìm thấy tờ khai cần xóa.', 'DECLARATION_NOT_FOUND');
    }
    res.json({ ok: true });
  }));

  // Attachments for mandatory declarations
  router.get('/api/declarations/:id/attachments', requireAuth, asyncRoute(async (req, res) => {
    const userId = getScopeUserId(req);
    const isNumeric = /^\d+$/.test(String(req.params.id));
    const decRes = await pool.query(
      `SELECT id FROM mandatory_declarations WHERE ${isNumeric ? 'id = $1' : 'declaration_code = $1'} AND ($2::text IS NULL OR user_id = $2)`,
      [isNumeric ? parseInt(req.params.id, 10) : String(req.params.id), userId],
    );
    if (!decRes.rows.length) {
      throw new HttpError(404, 'Không tìm thấy tờ khai.', 'DECLARATION_NOT_FOUND');
    }
    const { rows } = await pool.query(
      `SELECT id, declaration_id AS "declarationId", file_name AS "fileName", mime_type AS "mimeType",
              file_size AS "fileSize", content_text AS "contentText", uploaded_by AS "uploadedBy",
              created_at AS "createdAt"
       FROM declaration_attachments
       WHERE declaration_id = $1
       ORDER BY created_at DESC`,
      [decRes.rows[0].id],
    );
    res.json(rows.map((r) => ({ ...r, fileSize: Number(r.fileSize) || 0 })));
  }));

  router.post('/api/declarations/:id/attachments', requireAuth, requireRole('admin', 'user'), asyncRoute(async (req, res) => {
    const userId = getScopeUserId(req);
    const isNumeric = /^\d+$/.test(String(req.params.id));
    const decRes = await pool.query(
      `SELECT id, user_id, title FROM mandatory_declarations WHERE ${isNumeric ? 'id = $1' : 'declaration_code = $1'} AND ($2::text IS NULL OR user_id = $2)`,
      [isNumeric ? parseInt(req.params.id, 10) : String(req.params.id), userId],
    );
    if (!decRes.rows.length) {
      throw new HttpError(404, 'Không tìm thấy tờ khai.', 'DECLARATION_NOT_FOUND');
    }

    const fileName = String(req.body?.fileName || '').trim();
    const mimeType = String(req.body?.mimeType || 'application/octet-stream').trim().slice(0, 150);
    const fileSize = Number(req.body?.fileSize) || 0;
    const contentText = typeof req.body?.contentText === 'string' ? req.body.contentText.slice(0, 2000000) : '';

    if (!fileName || fileName.length > 255) {
      throw new HttpError(400, 'Tên file đính kèm không hợp lệ.', 'INVALID_ATTACHMENT');
    }

    const attId = `att-${randomUUID().slice(0, 12)}`;
    const { rows } = await pool.query(
      `INSERT INTO declaration_attachments (id, declaration_id, file_name, mime_type, file_size, content_text, uploaded_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, declaration_id AS "declarationId", file_name AS "fileName", mime_type AS "mimeType",
                 file_size AS "fileSize", content_text AS "contentText", uploaded_by AS "uploadedBy", created_at AS "createdAt"`,
      [attId, decRes.rows[0].id, fileName, mimeType, fileSize, contentText, req.user.username],
    );

    await writeAuditLog(pool, 'WF14', 'DECLARATION_ATTACHMENT_ADDED', 'SUCCESS', `Đính kèm "${fileName}" vào hồ sơ ${decRes.rows[0].title}`, {
      declarationId: decRes.rows[0].id,
      attachmentId: attId,
      by: req.user.username,
    }, decRes.rows[0].user_id || userId);

    res.status(201).json({ ...rows[0], fileSize: Number(rows[0].fileSize) || 0 });
  }));

  router.delete('/api/declarations/:id/attachments/:attId', requireAuth, requireRole('admin', 'user'), asyncRoute(async (req, res) => {
    const userId = getScopeUserId(req);
    const { rowCount } = await pool.query(
      `DELETE FROM declaration_attachments a
       USING mandatory_declarations d
       WHERE a.id = $1 AND d.id = a.declaration_id AND ($2::text IS NULL OR d.user_id = $2)`,
      [req.params.attId, userId],
    );
    if (!rowCount) {
      throw new HttpError(404, 'Không tìm thấy tài liệu đính kèm.', 'ATTACHMENT_NOT_FOUND');
    }
    res.json({ ok: true });
  }));

  return router;
}

module.exports = { createComplianceRouter };
