const express = require('express');
const { randomUUID } = require('node:crypto');
const { pool, HttpError, asyncRoute, parseJson, optionalIsoDate, writeAuditLog } = require('../db');
const { requireAuth, requireRole, getScopeUserId } = require('../auth');

function createStudioRouter() {
  const router = express.Router();

  // Templates (WF04)
  router.get('/api/templates', requireAuth, asyncRoute(async (req, res) => {
    const userId = getScopeUserId(req);
    const { rows } = await pool.query(
      `SELECT id, name, contract_type AS "contractType", template_content AS "templateContent",
              version, status, placeholders, required_fields AS "requiredFields", created_at AS "createdAt"
       FROM contract_templates
       WHERE user_id IS NULL OR ($1::text IS NOT NULL AND user_id = $1)
       ORDER BY id ASC`,
      [userId],
    );
    res.json(rows.map((r) => ({
      ...r,
      placeholders: parseJson(r.placeholders, []),
      requiredFields: parseJson(r.requiredFields, []),
    })));
  }));

  // Drafts (WF04)
  router.get('/api/drafts', requireAuth, asyncRoute(async (req, res) => {
    const userId = getScopeUserId(req);
    const { rows } = await pool.query(
      `SELECT id, template_id AS "templateId", contract_type AS "contractType", title,
              party_a AS "partyA", party_b AS "partyB",
              TO_CHAR(start_date, 'YYYY-MM-DD') AS "startDate",
              TO_CHAR(end_date, 'YYYY-MM-DD') AS "endDate",
              contract_value AS "contractValue", currency, preview_content AS "previewContent",
              input_data AS "inputData", status, created_by AS "createdBy", created_at AS "createdAt"
       FROM contract_drafts
       WHERE ($1::text IS NULL OR user_id = $1)
       ORDER BY created_at DESC LIMIT 50`,
      [userId],
    );
    res.json(rows.map((r) => ({
      ...r,
      contractValue: r.contractValue != null ? Number(r.contractValue) : null,
      inputData: parseJson(r.inputData, {}),
    })));
  }));

  router.post('/api/drafts', requireAuth, requireRole('admin', 'user'), asyncRoute(async (req, res) => {
    const body = req.body ?? {};
    const title = String(body.title || '').trim();
    const previewContent = String(body.previewContent || body.draftText || '').trim();
    if (!title || !previewContent) {
      throw new HttpError(400, 'Cần nhập đầy đủ tiêu đề và nội dung bản nháp.', 'MISSING_DRAFT_FIELDS');
    }

    const id = String(body.id || `DFT-${randomUUID().slice(0, 8).toUpperCase()}`);
    const contractType = String(body.contractType || 'SERVICE').trim().slice(0, 100);
    const partyA = String(body.partyA || 'Bên A').trim().slice(0, 255);
    const partyB = String(body.partyB || body.partner || 'Bên B').trim().slice(0, 255);
    const startDate = optionalIsoDate(body.startDate, 'startDate') || null;
    const endDate = optionalIsoDate(body.endDate, 'endDate') || null;
    const contractValue = body.contractValue !== undefined && body.contractValue !== null && body.contractValue !== ''
      ? Number(body.contractValue)
      : null;
    const currency = String(body.currency || 'VND').slice(0, 10);

    const userId = getScopeUserId(req);
    const { rows } = await pool.query(
      `INSERT INTO contract_drafts
         (id, user_id, template_id, contract_type, title, party_a, party_b, start_date, end_date,
          contract_value, currency, preview_content, input_data, status, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb, 'DRAFT', $14)
       RETURNING id, template_id AS "templateId", contract_type AS "contractType", title,
                 party_a AS "partyA", party_b AS "partyB",
                 TO_CHAR(start_date, 'YYYY-MM-DD') AS "startDate",
                 TO_CHAR(end_date, 'YYYY-MM-DD') AS "endDate",
                 contract_value AS "contractValue", currency, preview_content AS "previewContent",
                 input_data AS "inputData", status, created_by AS "createdBy", created_at AS "createdAt"`,
      [
        id,
        userId,
        body.templateId || null,
        contractType,
        title.slice(0, 255),
        partyA,
        partyB,
        startDate,
        endDate,
        Number.isFinite(contractValue) ? contractValue : null,
        currency,
        previewContent,
        JSON.stringify(body.inputData && typeof body.inputData === 'object' ? body.inputData : {}),
        req.user.username,
      ],
    );
    await writeAuditLog(pool, 'WF04', 'DRAFT_CREATED', 'SUCCESS', `Tạo bản nháp ${title}`, { draftId: id, by: req.user.username }, userId);
    res.status(201).json({
      ...rows[0],
      contractValue: rows[0].contractValue != null ? Number(rows[0].contractValue) : null,
      inputData: parseJson(rows[0].inputData, {}),
    });
  }));

  router.patch('/api/drafts/:id', requireAuth, requireRole('admin', 'user'), asyncRoute(async (req, res) => {
    const { id } = req.params;
    const { title, previewContent, status } = req.body ?? {};
    const updates = [];
    const params = [id];

    if (typeof title === 'string' && title.trim()) {
      params.push(title.trim().slice(0, 255));
      updates.push(`title = $${params.length}`);
    }
    if (typeof previewContent === 'string' && previewContent.trim()) {
      params.push(previewContent);
      updates.push(`preview_content = $${params.length}`);
    }
    if (status && ['DRAFT', 'REVIEWED', 'PROMOTED'].includes(String(status).toUpperCase())) {
      params.push(String(status).toUpperCase());
      updates.push(`status = $${params.length}`);
    }

    if (!updates.length) throw new HttpError(400, 'Không có trường dữ liệu cần cập nhật.', 'NO_UPDATES');

    const userId = getScopeUserId(req);
    params.push(userId);
    const { rows } = await pool.query(
      `UPDATE contract_drafts SET ${updates.join(', ')} WHERE id = $1 AND ($${params.length}::text IS NULL OR user_id = $${params.length})
       RETURNING id, template_id AS "templateId", contract_type AS "contractType", title,
                 party_a AS "partyA", party_b AS "partyB",
                 TO_CHAR(start_date, 'YYYY-MM-DD') AS "startDate",
                 TO_CHAR(end_date, 'YYYY-MM-DD') AS "endDate",
                 contract_value AS "contractValue", currency, preview_content AS "previewContent",
                 status, created_by AS "createdBy", created_at AS "createdAt"`,
      params,
    );
    if (!rows.length) throw new HttpError(404, 'Không tìm thấy bản nháp.', 'DRAFT_NOT_FOUND');
    res.json(rows[0]);
  }));

  router.post('/api/drafts/:id/promote', requireAuth, requireRole('admin', 'user'), asyncRoute(async (req, res) => {
    const { id } = req.params;
    const userId = getScopeUserId(req);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows: drafts } = await client.query(
        'SELECT * FROM contract_drafts WHERE id = $1 AND ($2::text IS NULL OR user_id = $2) FOR UPDATE',
        [id, userId],
      );
      if (!drafts.length) throw new HttpError(404, 'Không tìm thấy bản nháp.', 'DRAFT_NOT_FOUND');
      const d = drafts[0];

      if (String(d.status || '').toUpperCase() === 'PROMOTED') {
        throw new HttpError(409, 'Bản nháp này đã được chuyển thành hợp đồng chính thức trước đó.', 'DRAFT_ALREADY_PROMOTED');
      }

      const toYmd = (val) => {
        if (!val) return null;
        if (val instanceof Date) return val.toISOString().slice(0, 10);
        return String(val).slice(0, 10);
      };
      const startYmd = toYmd(d.start_date);
      const endYmd = toYmd(d.end_date);
      if (startYmd && endYmd && endYmd < startYmd) {
        throw new HttpError(400, 'Ngày kết thúc của bản nháp không hợp lệ (nhỏ hơn ngày bắt đầu).', 'INVALID_DATE_RANGE');
      }
      if (d.contract_value !== null && d.contract_value !== undefined && Number(d.contract_value) < 0) {
        throw new HttpError(400, 'Giá trị hợp đồng không được nhỏ hơn 0.', 'INVALID_CONTRACT_VALUE');
      }

      const contractId = req.body?.contractId || `hd-${randomUUID().slice(0, 8)}`;
      const typeLabelMap = { SERVICE: 'Dịch vụ', NDA: 'Dân sự', LABOR: 'Lao động' };
      const title = String(req.body?.title || d.title || `Hợp đồng ${d.contract_type} - ${d.party_b || 'Đối tác'}`).trim().slice(0, 255);
      const partner = String(req.body?.partner || d.party_b || 'Đối tác').trim().slice(0, 255);
      const type = String(req.body?.type || typeLabelMap[d.contract_type] || 'Dịch vụ').slice(0, 100);
      const content = String(req.body?.content || d.preview_content || '');

      const { rows: inserted } = await client.query(
        `INSERT INTO contracts (id, user_id, title, partner, type, stage, start_date, end_date, content, contract_value, currency, created_by, updated_by)
         VALUES ($1, $2, $3, $4, $5, 'draft', $6, $7, $8, $9, $10, $11, $11)
         RETURNING id, title, partner, type, stage,
                   TO_CHAR(start_date, 'YYYY-MM-DD') AS start,
                   TO_CHAR(end_date, 'YYYY-MM-DD') AS end, content`,
        [contractId, d.user_id || userId, title, partner, type, d.start_date || null, d.end_date || null, content, d.contract_value || null, d.currency || 'VND', req.user.username],
      );

      await client.query(
        `INSERT INTO contract_versions (id, contract_id, version_number, title, partner, type, stage, start_date, end_date, content, change_note, changed_by)
         VALUES ($1, $2, 1, $3, $4, $5, 'draft', $6, $7, $8, $9, $10)`,
        [`ver-${randomUUID().slice(0, 12)}`, contractId, title, partner, type, d.start_date || null, d.end_date || null, content, `Chuyển từ bản nháp ${id}`, req.user.username],
      );

      await client.query(`UPDATE contract_drafts SET status = 'PROMOTED' WHERE id = $1`, [id]);
      await writeAuditLog(client, 'WF04', 'DRAFT_PROMOTED', 'SUCCESS', `Chuyển bản nháp ${id} thành hợp đồng ${contractId}`, {
        draftId: id,
        contractId,
        by: req.user.username,
      }, d.user_id || userId);
      await client.query('COMMIT');
      res.status(201).json(inserted[0]);
    } catch (err) {
      await client.query('ROLLBACK');
      if (err?.code === '23505') {
        throw new HttpError(409, 'Mã hợp đồng đã tồn tại trong hệ thống.', 'CONTRACT_ALREADY_EXISTS');
      }
      throw err;
    } finally {
      client.release();
    }
  }));

  router.delete('/api/drafts/:id', requireAuth, requireRole('admin', 'user'), asyncRoute(async (req, res) => {
    const userId = getScopeUserId(req);
    const { rowCount } = await pool.query(
      'DELETE FROM contract_drafts WHERE id = $1 AND ($2::text IS NULL OR user_id = $2)',
      [req.params.id, userId],
    );
    if (!rowCount) throw new HttpError(404, 'Không tìm thấy bản nháp.', 'DRAFT_NOT_FOUND');
    res.json({ ok: true });
  }));

  // Summaries (WF05)
  router.get('/api/summaries', requireAuth, asyncRoute(async (req, res) => {
    const userId = getScopeUserId(req);
    const contractId = req.query.contractId ? String(req.query.contractId).trim() : null;
    const { rows } = await pool.query(
      `SELECT id, contract_id AS "contractId", contract_type AS "contractType", summary,
              key_points AS "keyPoints", classification, tags, risk_level AS "riskLevel",
              model_name AS "modelName", created_by AS "createdBy", created_at AS "createdAt"
       FROM contract_summaries
       WHERE ($1::text IS NULL OR user_id = $1)
         AND ($2::text IS NULL OR contract_id = $2)
       ORDER BY created_at DESC LIMIT 50`,
      [userId, contractId],
    );
    res.json(rows.map((r) => ({
      ...r,
      keyPoints: parseJson(r.keyPoints, {}),
      tags: parseJson(r.tags, []),
    })));
  }));

  router.patch('/api/summaries/:id', requireAuth, requireRole('admin', 'user'), asyncRoute(async (req, res) => {
    const { id } = req.params;
    const { summary, classification, tags, riskLevel, keyPoints } = req.body ?? {};
    const updates = [];
    const params = [id];

    if (typeof summary === 'string' && summary.trim()) {
      params.push(summary.trim());
      updates.push(`summary = $${params.length}`);
    }
    if (typeof classification === 'string' && classification.trim()) {
      params.push(classification.trim().slice(0, 150));
      updates.push(`classification = $${params.length}`);
    }
    if (Array.isArray(tags)) {
      params.push(JSON.stringify(tags));
      updates.push(`tags = $${params.length}::jsonb`);
    }
    if (riskLevel && ['LOW', 'MEDIUM', 'HIGH'].includes(String(riskLevel).toUpperCase())) {
      params.push(String(riskLevel).toUpperCase());
      updates.push(`risk_level = $${params.length}`);
    }
    if (keyPoints && typeof keyPoints === 'object') {
      params.push(JSON.stringify(keyPoints));
      updates.push(`key_points = $${params.length}::jsonb`);
    }

    if (!updates.length) throw new HttpError(400, 'Không có dữ liệu cần cập nhật.', 'NO_UPDATES');

    const userId = getScopeUserId(req);
    params.push(userId);
    const { rows } = await pool.query(
      `UPDATE contract_summaries SET ${updates.join(', ')} WHERE id = $1 AND ($${params.length}::text IS NULL OR user_id = $${params.length})
       RETURNING id, contract_id AS "contractId", contract_type AS "contractType", summary,
                 key_points AS "keyPoints", classification, tags, risk_level AS "riskLevel",
                 model_name AS "modelName", created_by AS "createdBy", created_at AS "createdAt"`,
      params,
    );
    if (!rows.length) throw new HttpError(404, 'Không tìm thấy bản tóm tắt.', 'SUMMARY_NOT_FOUND');
    await writeAuditLog(pool, 'WF05', 'SUMMARY_EDITED', 'SUCCESS', `Chuyên viên hiệu chỉnh kết quả tóm tắt ${id}`, {
      summaryId: id,
      by: req.user.username,
    }, userId);
    res.json({
      ...rows[0],
      keyPoints: parseJson(rows[0].keyPoints, {}),
      tags: parseJson(rows[0].tags, []),
    });
  }));

  router.delete('/api/summaries/:id', requireAuth, requireRole('admin', 'user'), asyncRoute(async (req, res) => {
    const userId = getScopeUserId(req);
    const { rowCount } = await pool.query(
      'DELETE FROM contract_summaries WHERE id = $1 AND ($2::text IS NULL OR user_id = $2)',
      [req.params.id, userId],
    );
    if (!rowCount) throw new HttpError(404, 'Không tìm thấy bản tóm tắt.', 'SUMMARY_NOT_FOUND');
    res.json({ ok: true });
  }));

  // Comparisons (WF06)
  router.get('/api/comparisons', requireAuth, asyncRoute(async (req, res) => {
    const userId = getScopeUserId(req);
    const contractId = req.query.contractId ? String(req.query.contractId).trim() : null;
    const { rows } = await pool.query(
      `SELECT id, contract_id_v1 AS "contractIdV1", contract_id_v2 AS "contractIdV2",
              summary_changes AS "summaryChanges", added_clauses AS "addedClauses",
              removed_clauses AS "removedClauses", modified_clauses AS "modifiedClauses",
              risk_impact AS "riskImpact", legal_recommendation AS "legalRecommendation",
              diff_stats AS "diffStats", model_name AS "modelName",
              created_by AS "createdBy", created_at AS "createdAt"
       FROM contract_comparisons
       WHERE ($1::text IS NULL OR user_id = $1)
         AND ($2::text IS NULL OR contract_id_v1 = $2 OR contract_id_v2 = $2)
       ORDER BY created_at DESC LIMIT 50`,
      [userId, contractId],
    );
    res.json(rows.map((r) => ({
      ...r,
      addedClauses: parseJson(r.addedClauses, []),
      removedClauses: parseJson(r.removedClauses, []),
      modifiedClauses: parseJson(r.modifiedClauses, []),
      diffStats: parseJson(r.diffStats, {}),
    })));
  }));

  router.patch('/api/comparisons/:id', requireAuth, requireRole('admin', 'user'), asyncRoute(async (req, res) => {
    const { id } = req.params;
    const { summaryChanges, riskImpact, legalRecommendation, addedClauses, removedClauses, modifiedClauses } = req.body ?? {};
    const updates = [];
    const params = [id];

    if (typeof summaryChanges === 'string' && summaryChanges.trim()) {
      params.push(summaryChanges.trim());
      updates.push(`summary_changes = $${params.length}`);
    }
    if (riskImpact && ['LOW', 'MEDIUM', 'HIGH'].includes(String(riskImpact).toUpperCase())) {
      params.push(String(riskImpact).toUpperCase());
      updates.push(`risk_impact = $${params.length}`);
    }
    if (typeof legalRecommendation === 'string' && legalRecommendation.trim()) {
      params.push(legalRecommendation.trim());
      updates.push(`legal_recommendation = $${params.length}`);
    }
    if (Array.isArray(addedClauses)) {
      params.push(JSON.stringify(addedClauses));
      updates.push(`added_clauses = $${params.length}::jsonb`);
    }
    if (Array.isArray(removedClauses)) {
      params.push(JSON.stringify(removedClauses));
      updates.push(`removed_clauses = $${params.length}::jsonb`);
    }
    if (Array.isArray(modifiedClauses)) {
      params.push(JSON.stringify(modifiedClauses));
      updates.push(`modified_clauses = $${params.length}::jsonb`);
    }

    if (!updates.length) throw new HttpError(400, 'Không có dữ liệu cần cập nhật.', 'NO_UPDATES');

    const userId = getScopeUserId(req);
    params.push(userId);
    const { rows } = await pool.query(
      `UPDATE contract_comparisons SET ${updates.join(', ')} WHERE id = $1 AND ($${params.length}::text IS NULL OR user_id = $${params.length})
       RETURNING id, contract_id_v1 AS "contractIdV1", contract_id_v2 AS "contractIdV2",
                 summary_changes AS "summaryChanges", added_clauses AS "addedClauses",
                 removed_clauses AS "removedClauses", modified_clauses AS "modifiedClauses",
                 risk_impact AS "riskImpact", legal_recommendation AS "legalRecommendation",
                 diff_stats AS "diffStats", model_name AS "modelName",
                 created_by AS "createdBy", created_at AS "createdAt"`,
      params,
    );
    if (!rows.length) throw new HttpError(404, 'Không tìm thấy bản đối chiếu.', 'COMPARISON_NOT_FOUND');
    res.json({
      ...rows[0],
      addedClauses: parseJson(rows[0].addedClauses, []),
      removedClauses: parseJson(rows[0].removedClauses, []),
      modifiedClauses: parseJson(rows[0].modifiedClauses, []),
      diffStats: parseJson(rows[0].diffStats, {}),
    });
  }));

  router.delete('/api/comparisons/:id', requireAuth, requireRole('admin', 'user'), asyncRoute(async (req, res) => {
    const userId = getScopeUserId(req);
    const { rowCount } = await pool.query(
      'DELETE FROM contract_comparisons WHERE id = $1 AND ($2::text IS NULL OR user_id = $2)',
      [req.params.id, userId],
    );
    if (!rowCount) throw new HttpError(404, 'Không tìm thấy bản đối chiếu.', 'COMPARISON_NOT_FOUND');
    res.json({ ok: true });
  }));

  return router;
}

module.exports = { createStudioRouter };
