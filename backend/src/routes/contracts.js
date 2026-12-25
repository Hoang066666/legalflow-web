const express = require('express');
const { randomUUID } = require('node:crypto');
const { pool, HttpError, asyncRoute, parseJson, optionalIsoDate, writeAuditLog } = require('../db');
const { requireAuth, requireRole, getScopeUserId } = require('../auth');

const VALID_STAGES = ['draft', 'in_progress', 'signed', 'archived', 'terminated'];

function mapContract(row) {
  return {
    id: row.id,
    title: row.title,
    partner: row.partner,
    type: row.type,
    stage: row.stage,
    start: row.start || '',
    end: row.end || '',
    content: row.content || '',
    contractValue: row.contract_value != null ? Number(row.contract_value) : null,
    currency: row.currency || 'VND',
    riskLevel: row.risk_level || 'LOW',
    summary: row.summary || '',
    createdBy: row.created_by || '',
    updatedBy: row.updated_by || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function validateContractPayload(body, { partial = false } = {}) {
  const data = body ?? {};
  const out = {};

  if (!partial || data.title !== undefined) {
    const title = typeof data.title === 'string' ? data.title.trim() : '';
    if (!title || title.includes('\0') || Array.from(title).length > 255) {
      throw new HttpError(400, 'Tên hợp đồng không hợp lệ (1-255 ký tự).', 'INVALID_TITLE');
    }
    out.title = title;
  }

  if (!partial || data.partner !== undefined) {
    const partner = typeof data.partner === 'string' ? data.partner.trim() : '';
    if (!partner || partner.includes('\0') || Array.from(partner).length > 255) {
      throw new HttpError(400, 'Đối tác không hợp lệ (1-255 ký tự).', 'INVALID_PARTNER');
    }
    out.partner = partner;
  }

  if (!partial || data.type !== undefined) {
    const type = typeof data.type === 'string' ? data.type.trim() : '';
    if (!type || type.includes('\0') || Array.from(type).length > 100) {
      throw new HttpError(400, 'Loại hợp đồng không hợp lệ (1-100 ký tự).', 'INVALID_TYPE');
    }
    out.type = type;
  }

  if (!partial || data.content !== undefined) {
    const content = typeof data.content === 'string' ? data.content : '';
    if ((!partial && !content.trim()) || content.includes('\0') || Buffer.byteLength(content, 'utf8') > 10 * 1024 * 1024) {
      throw new HttpError(400, 'Nội dung hợp đồng không hợp lệ hoặc vượt quá 10 MiB.', 'INVALID_CONTENT');
    }
    out.content = content;
  }

  if (data.stage !== undefined) {
    const stage = String(data.stage || '').trim();
    if (!VALID_STAGES.includes(stage)) {
      throw new HttpError(400, `Giai đoạn không hợp lệ (${VALID_STAGES.join(', ')}).`, 'INVALID_STAGE');
    }
    out.stage = stage;
  } else if (!partial) {
    out.stage = 'draft';
  }

  if (data.start !== undefined) {
    out.start = optionalIsoDate(data.start, 'Ngày bắt đầu');
  } else if (!partial) {
    out.start = null;
  }

  if (data.end !== undefined) {
    out.end = optionalIsoDate(data.end, 'Ngày kết thúc');
  } else if (!partial) {
    out.end = null;
  }

  if (out.start && out.end && out.end < out.start) {
    throw new HttpError(400, 'Ngày kết thúc phải từ ngày bắt đầu trở đi.', 'INVALID_DATE_RANGE');
  }

  if (data.contractValue !== undefined) {
    if (data.contractValue === null || data.contractValue === '') {
      out.contractValue = null;
    } else {
      const num = Number(data.contractValue);
      if (!Number.isFinite(num) || num < 0) {
        throw new HttpError(400, 'Giá trị hợp đồng phải là số không âm.', 'INVALID_VALUE');
      }
      out.contractValue = num;
    }
  }

  if (data.currency !== undefined) {
    out.currency = String(data.currency || 'VND').trim().slice(0, 20) || 'VND';
  }
  if (data.summary !== undefined) {
    out.summary = typeof data.summary === 'string' ? data.summary.trim() : '';
  }
  if (data.riskLevel !== undefined) {
    const rl = String(data.riskLevel || '').trim().toUpperCase();
    out.riskLevel = ['LOW', 'MEDIUM', 'HIGH'].includes(rl) ? rl : 'LOW';
  }

  return out;
}

async function createVersionSnapshot(client, contractRow, changeNote, changedBy) {
  const { rows: verRows } = await client.query(
    'SELECT COALESCE(MAX(version_number), 0)::int AS max_ver FROM contract_versions WHERE contract_id = $1',
    [contractRow.id],
  );
  const nextVer = (verRows[0]?.max_ver || 0) + 1;
  await client.query(
    `INSERT INTO contract_versions (
       id, contract_id, version_number, title, partner, type, stage, start_date, end_date, content, change_note, changed_by
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
    [
      `ver-${randomUUID().slice(0, 12)}`,
      contractRow.id,
      nextVer,
      contractRow.title,
      contractRow.partner,
      contractRow.type,
      contractRow.stage,
      contractRow.start_date || null,
      contractRow.end_date || null,
      contractRow.content || '',
      changeNote || `Phiên bản v${nextVer}`,
      changedBy || 'system',
    ],
  );
  return nextVer;
}

const DEMO_CONTRACTS_SEED = [
  {
    id: 'demo-1',
    title: 'Hợp đồng thiết kế website',
    partner: 'Công ty Minh Họa A',
    type: 'Dịch vụ',
    stage: 'draft',
    start: '2026-11-01',
    end: '2027-04-30',
    content:
      'HỢP ĐỒNG DỊCH VỤ THIẾT KẾ WEBSITE\n\nĐiều 1: Phạm vi công việc\nThiết kế giao diện website thương mại điện tử, thu thập thông tin người dùng qua form đăng ký tài khoản.\n\nĐiều 2: Thanh toán\nThanh toán chia làm 3 đợt gắn liền với nghiệm thu tính năng. Đợt 1 tạm ứng 144.000.000 VNĐ trước ngày 08/11/2026.\n\nĐiều 3: Bảo mật & SHTT\nBên B cam kết giữ bí mật thông tin mã nguồn dự án trong thời hạn 2 năm.\n\nĐiều 4: Phạt vi phạm\nTrường hợp Bên B chậm tiến độ bàn giao, mức phạt vi phạm là 10% tổng giá trị hợp đồng.\n\nĐiều 5: Giải quyết tranh chấp\nMọi tranh chấp phát sinh được đưa ra Trung tâm Trọng tài Quốc tế Việt Nam (VIAC).',
  },
  {
    id: 'demo-2',
    title: 'Hợp đồng cung cấp thiết bị',
    partner: 'Đối tác Minh Họa B',
    type: 'Thương mại',
    stage: 'signed',
    start: '2026-01-01',
    end: '2026-11-15',
    content:
      'HỢP ĐỒNG THƯƠNG MẠI MUA BÁN THIẾT BỊ\n\nĐiều 1: Bên B bàn giao máy chủ và thiết bị phần cứng theo danh mục phê duyệt.\nĐiều 2: Bảo hành thiết bị 24 tháng kể từ ngày ký biên bản bàn giao.\nĐiều 3: Phí bảo trì hàng tháng là 25.000.000 VNĐ, thanh toán vào ngày 04 hàng tháng.\nĐiều 4: Gia hạn hợp đồng phải thông báo bằng văn bản trước ít nhất 30 ngày.',
  },
  {
    id: 'demo-3',
    title: 'Thỏa thuận bảo mật thông tin (NDA)',
    partner: 'Đối tác Minh Họa C',
    type: 'Dân sự',
    stage: 'signed',
    start: '2026-01-01',
    end: '2026-09-30',
    content:
      'THỎA THUẬN BẢO MẬT THÔNG TIN VÀ DỮ LIỆU\n\nĐiều 1: Phạm vi thông tin bảo mật\nThông tin kỹ thuật, bí mật kinh doanh và danh sách khách hàng của các bên.\n\nĐiều 2: Nghĩa vụ bảo mật\nKhông tiết lộ cho bên thứ ba khi chưa có văn bản đồng ý trong thời hạn 24 tháng sau thanh lý.',
  },
];

function createContractsRouter() {
  const router = express.Router();

  router.get('/api/contracts', requireAuth, asyncRoute(async (req, res) => {
    const userId = getScopeUserId(req);
    const { rows } = await pool.query(
      `SELECT c.id, c.title, c.partner, c.type, c.stage,
              TO_CHAR(c.start_date, 'YYYY-MM-DD') AS start,
              TO_CHAR(c.end_date, 'YYYY-MM-DD') AS end,
              c.content, c.contract_value, c.currency, c.risk_level, c.summary,
              c.created_by, c.updated_by, c.created_at, c.updated_at,
              (SELECT COUNT(*)::int FROM contract_clauses cc WHERE cc.contract_id = c.id) AS clause_count,
              (SELECT COUNT(*)::int FROM contract_alerts ca WHERE ca.contract_id = c.id AND ca.status NOT IN ('resolved', 'dismissed')) AS open_alert_count,
              (SELECT COUNT(*)::int FROM contract_obligations co WHERE co.contract_id = c.id AND co.status = 'pending') AS pending_obligation_count
       FROM contracts c
       WHERE ($1::text IS NULL OR c.user_id = $1)
       ORDER BY c.updated_at DESC, c.created_at DESC`,
      [userId],
    );
    res.json(rows.map((r) => ({
      ...mapContract(r),
      clauseCount: r.clause_count || 0,
      openAlertCount: r.open_alert_count || 0,
      pendingObligationCount: r.pending_obligation_count || 0,
    })));
  }));

  router.post('/api/contracts', requireAuth, requireRole('admin', 'user'), asyncRoute(async (req, res) => {
    const parsed = validateContractPayload(req.body, { partial: false });
    const reqId = typeof req.body?.id === 'string' && req.body.id.trim() ? req.body.id.trim() : null;
    const id = reqId || randomUUID();
    const changeNote = typeof req.body?.changeNote === 'string' ? req.body.changeNote.trim() : 'Khởi tạo / lưu hợp đồng';
    const actor = req.user.username;
    const userId = getScopeUserId(req);

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const { rows: existing } = await client.query('SELECT * FROM contracts WHERE id = $1 FOR UPDATE', [id]);
      let savedRow;
      if (existing.length) {
        const cur = existing[0];
        if (userId && cur.user_id !== userId) {
          throw new HttpError(403, 'Bạn không có quyền chỉnh sửa hợp đồng này.', 'FORBIDDEN');
        }
        const toIsoDateOnly = (val) => {
          if (!val) return '';
          if (val instanceof Date) return val.toISOString().slice(0, 10);
          return String(val).slice(0, 10);
        };
        const nextStart = parsed.start !== undefined ? parsed.start : toIsoDateOnly(cur.start_date);
        const nextEnd = parsed.end !== undefined ? parsed.end : toIsoDateOnly(cur.end_date);
        if (nextStart && nextEnd && nextEnd < nextStart) {
          throw new HttpError(400, 'Ngày kết thúc phải từ ngày bắt đầu trở đi.', 'INVALID_DATE_RANGE');
        }
        const hasContractValue = parsed.contractValue !== undefined;
        const { rows } = await client.query(
          `UPDATE contracts
           SET title = $2, partner = $3, type = $4, stage = $5,
               start_date = $6, end_date = $7, content = $8,
               contract_value = CASE WHEN $14 THEN $9 ELSE contract_value END,
               currency = COALESCE($10, currency),
               summary = COALESCE($11, summary),
               risk_level = COALESCE($12, risk_level),
               updated_by = $13,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = $1
           RETURNING *, TO_CHAR(start_date, 'YYYY-MM-DD') AS start, TO_CHAR(end_date, 'YYYY-MM-DD') AS end`,
          [
            id, parsed.title, parsed.partner, parsed.type, parsed.stage,
            parsed.start, parsed.end, parsed.content,
            parsed.contractValue ?? null, parsed.currency || null,
            parsed.summary ?? null, parsed.riskLevel || null, actor, hasContractValue,
          ],
        );
        savedRow = rows[0];
        await createVersionSnapshot(client, savedRow, changeNote || 'Cập nhật hợp đồng', actor);
      } else {
        const { rows } = await client.query(
          `INSERT INTO contracts (
             id, user_id, title, partner, type, stage, start_date, end_date, content,
             contract_value, currency, summary, risk_level, created_by, updated_by
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $14)
           RETURNING *, TO_CHAR(start_date, 'YYYY-MM-DD') AS start, TO_CHAR(end_date, 'YYYY-MM-DD') AS end`,
          [
            id, userId, parsed.title, parsed.partner, parsed.type, parsed.stage,
            parsed.start, parsed.end, parsed.content,
            parsed.contractValue ?? null, parsed.currency || 'VND',
            parsed.summary || null, parsed.riskLevel || 'LOW', actor,
          ],
        );
        savedRow = rows[0];
        await createVersionSnapshot(client, savedRow, changeNote, actor);
      }

      await writeAuditLog(client, 'CONTRACT', existing.length ? 'CONTRACT_UPDATED' : 'CONTRACT_CREATED', 'SUCCESS',
        `${existing.length ? 'Cập nhật' : 'Tạo'} hợp đồng "${savedRow.title}"`, { contractId: savedRow.id, by: actor }, savedRow.user_id || userId);
      await client.query('COMMIT');
      res.status(existing.length ? 200 : 201).json(mapContract(savedRow));
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }));

  async function handleContractUpdate(req, res) {
    const { id } = req.params;
    const isPatch = req.method === 'PATCH';
    const parsed = validateContractPayload(req.body, { partial: isPatch });
    const actor = req.user.username;
    const userId = getScopeUserId(req);
    const changeNote = typeof req.body?.changeNote === 'string' && req.body.changeNote.trim()
      ? req.body.changeNote.trim()
      : 'Chỉnh sửa thông tin hợp đồng';

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows: existing } = await client.query(
        `SELECT *, TO_CHAR(start_date, 'YYYY-MM-DD') AS start_str, TO_CHAR(end_date, 'YYYY-MM-DD') AS end_str
         FROM contracts WHERE id = $1 AND ($2::text IS NULL OR user_id = $2) FOR UPDATE`,
        [id, userId],
      );
      if (!existing.length) {
        throw new HttpError(404, 'Không tìm thấy hợp đồng.', 'CONTRACT_NOT_FOUND');
      }
      const cur = existing[0];
      const nextTitle = parsed.title !== undefined ? parsed.title : cur.title;
      const nextPartner = parsed.partner !== undefined ? parsed.partner : cur.partner;
      const nextType = parsed.type !== undefined ? parsed.type : cur.type;
      const nextStage = parsed.stage !== undefined ? parsed.stage : cur.stage;
      const nextStart = parsed.start !== undefined ? parsed.start : cur.start_str;
      const nextEnd = parsed.end !== undefined ? parsed.end : cur.end_str;
      const nextContent = parsed.content !== undefined ? parsed.content : cur.content;
      const nextValue = parsed.contractValue !== undefined ? parsed.contractValue : cur.contract_value;
      const nextCurrency = parsed.currency !== undefined ? parsed.currency : cur.currency;
      const nextSummary = parsed.summary !== undefined ? parsed.summary : cur.summary;
      const nextRisk = parsed.riskLevel !== undefined ? parsed.riskLevel : cur.risk_level;

      if (nextStart && nextEnd && nextEnd < nextStart) {
        throw new HttpError(400, 'Ngày kết thúc phải từ ngày bắt đầu trở đi.', 'INVALID_DATE_RANGE');
      }

      const { rows } = await client.query(
        `UPDATE contracts
         SET title = $2, partner = $3, type = $4, stage = $5,
             start_date = $6, end_date = $7, content = $8,
             contract_value = $9, currency = $10, summary = $11, risk_level = $12,
             updated_by = $13, updated_at = CURRENT_TIMESTAMP
         WHERE id = $1
         RETURNING *, TO_CHAR(start_date, 'YYYY-MM-DD') AS start, TO_CHAR(end_date, 'YYYY-MM-DD') AS end`,
        [
          id, nextTitle, nextPartner, nextType, nextStage,
          nextStart, nextEnd, nextContent, nextValue, nextCurrency, nextSummary, nextRisk, actor,
        ],
      );

      const updated = rows[0];
      const contentChanged = nextContent !== cur.content || nextTitle !== cur.title || nextStage !== cur.stage;
      if (contentChanged || req.body?.saveVersion) {
        await createVersionSnapshot(client, updated, changeNote, actor);
      }

      await writeAuditLog(client, 'CONTRACT', 'CONTRACT_UPDATED', 'SUCCESS', `Cập nhật hợp đồng "${updated.title}"`, {
        contractId: id,
        by: actor,
      }, updated.user_id || userId);
      await client.query('COMMIT');
      res.json(mapContract(updated));
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  router.put('/api/contracts/:id', requireAuth, requireRole('admin', 'user'), asyncRoute(handleContractUpdate));
  router.patch('/api/contracts/:id', requireAuth, requireRole('admin', 'user'), asyncRoute(handleContractUpdate));

  router.post('/api/contracts/reset-demo', requireAuth, requireRole('admin', 'user'), asyncRoute(async (req, res) => {
    const userId = getScopeUserId(req) || req.user.id;
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (const item of DEMO_CONTRACTS_SEED) {
        const scopedId = `${userId}-${item.id}`;
        await client.query(
          `INSERT INTO contracts (id, user_id, title, partner, type, stage, start_date, end_date, content, created_by, updated_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10)
           ON CONFLICT (id) DO UPDATE
           SET title = EXCLUDED.title, partner = EXCLUDED.partner, type = EXCLUDED.type,
               stage = EXCLUDED.stage, start_date = EXCLUDED.start_date, end_date = EXCLUDED.end_date,
               content = EXCLUDED.content, updated_by = $10, updated_at = CURRENT_TIMESTAMP`,
          [scopedId, userId, item.title, item.partner, item.type, item.stage, item.start, item.end, item.content, req.user.username],
        );
      }
      await writeAuditLog(client, 'CONTRACT', 'DEMO_RESET', 'SUCCESS', 'Khôi phục 3 hợp đồng mẫu vào PostgreSQL', {
        by: req.user.username,
      }, userId);
      await client.query('COMMIT');
      res.json({ ok: true });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }));

  router.get('/api/contracts/:id', requireAuth, asyncRoute(async (req, res) => {
    const userId = getScopeUserId(req);
    const { rows } = await pool.query(
      `SELECT *, TO_CHAR(start_date, 'YYYY-MM-DD') AS start, TO_CHAR(end_date, 'YYYY-MM-DD') AS end
       FROM contracts WHERE id = $1 AND ($2::text IS NULL OR user_id = $2)`,
      [req.params.id, userId],
    );
    if (!rows.length) {
      throw new HttpError(404, 'Không tìm thấy hợp đồng.', 'CONTRACT_NOT_FOUND');
    }
    res.json(mapContract(rows[0]));
  }));

  router.delete('/api/contracts/:id', requireAuth, requireRole('admin', 'user'), asyncRoute(async (req, res) => {
    const userId = getScopeUserId(req);
    const { rows } = await pool.query(
      'DELETE FROM contracts WHERE id = $1 AND ($2::text IS NULL OR user_id = $2) RETURNING id, title, user_id',
      [req.params.id, userId],
    );
    if (!rows.length) {
      throw new HttpError(404, 'Không tìm thấy hợp đồng.', 'CONTRACT_NOT_FOUND');
    }
    await writeAuditLog(pool, 'CONTRACT', 'CONTRACT_DELETED', 'WARNING', `Đã xóa hợp đồng "${rows[0].title}"`, {
      contractId: rows[0].id,
      by: req.user.username,
    }, rows[0].user_id || userId);
    res.json({ ok: true, id: rows[0].id });
  }));

  // Documents linked to a contract (WF01)
  router.get('/api/contracts/:id/documents', requireAuth, asyncRoute(async (req, res) => {
    const userId = getScopeUserId(req);
    const { rows } = await pool.query(
      `SELECT d.id, d.contract_id AS "contractId", d.file_name AS "fileName", d.file_ext AS "fileExt",
              d.mime_type AS "mimeType", d.file_size AS "fileSize", d.line_count AS "lineCount",
              d.extracted_text AS "extractedText", d.uploaded_by AS "uploadedBy", d.created_at AS "createdAt"
       FROM contract_documents d
       JOIN contracts c ON c.id = d.contract_id
       WHERE d.contract_id = $1 AND ($2::text IS NULL OR c.user_id = $2)
       ORDER BY d.created_at DESC`,
      [req.params.id, userId],
    );
    res.json(rows);
  }));

  router.post('/api/contracts/:id/documents', requireAuth, requireRole('admin', 'user'), asyncRoute(async (req, res) => {
    const { id: contractId } = req.params;
    const { fileName, fileExt, mimeType, fileSize, lineCount, extractedText } = req.body ?? {};
    if (!fileName || typeof extractedText !== 'string' || !extractedText.trim()) {
      throw new HttpError(400, 'Thiếu tên file hoặc nội dung đã trích xuất.', 'INVALID_DOCUMENT');
    }

    const userId = getScopeUserId(req);
    const exists = await pool.query('SELECT id, user_id FROM contracts WHERE id = $1 AND ($2::text IS NULL OR user_id = $2)', [contractId, userId]);
    if (!exists.rowCount) {
      throw new HttpError(404, 'Không tìm thấy hợp đồng để liên kết tài liệu.', 'CONTRACT_NOT_FOUND');
    }

    const docId = `doc-${randomUUID().slice(0, 12)}`;
    const { rows } = await pool.query(
      `INSERT INTO contract_documents (
         id, contract_id, file_name, file_ext, mime_type, file_size, line_count, extracted_text, uploaded_by
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING id, contract_id AS "contractId", file_name AS "fileName", file_ext AS "fileExt",
                 mime_type AS "mimeType", file_size AS "fileSize", line_count AS "lineCount",
                 extracted_text AS "extractedText", uploaded_by AS "uploadedBy", created_at AS "createdAt"`,
      [
        docId,
        contractId,
        String(fileName).trim().slice(0, 255),
        String(fileExt || '').trim().slice(0, 20),
        String(mimeType || '').trim().slice(0, 150),
        Number(fileSize) || 0,
        Number(lineCount) || extractedText.split(/\r\n|\n|\r/).length,
        extractedText,
        req.user.username,
      ],
    );

    await writeAuditLog(pool, 'WF01', 'DOCUMENT_ATTACHED', 'SUCCESS', `Liên kết tài liệu "${fileName}" với hợp đồng ${contractId}`, {
      contractId,
      docId,
      by: req.user.username,
    }, exists.rows[0].user_id || userId);
    res.status(201).json(rows[0]);
  }));

  // Clauses linked to a contract (WF02)
  router.get('/api/contracts/:id/clauses', requireAuth, asyncRoute(async (req, res) => {
    const userId = getScopeUserId(req);
    const { rows } = await pool.query(
      `SELECT cc.id, cc.contract_id AS "contractId", cc.clause_number AS "clauseNumber",
              cc.clause_title AS "clauseTitle", cc.clause_content AS "clauseContent",
              cc.start_line AS "startLine", cc.end_line AS "endLine", cc.risk_level AS "riskLevel",
              cc.notes, cc.created_at AS "createdAt"
       FROM contract_clauses cc
       JOIN contracts c ON c.id = cc.contract_id
       WHERE cc.contract_id = $1 AND ($2::text IS NULL OR c.user_id = $2)
       ORDER BY cc.id ASC`,
      [req.params.id, userId],
    );
    res.json(rows);
  }));

  router.post('/api/contracts/:id/clauses', requireAuth, requireRole('admin', 'user'), asyncRoute(async (req, res) => {
    const { id: contractId } = req.params;
    const { clauses, replaceAll = false } = req.body ?? {};
    const list = Array.isArray(clauses) ? clauses : [req.body];

    if (!list.length || list.some((c) => !c || !String(c.clauseTitle || c.title || '').trim() || !String(c.clauseContent || c.text || c.content || '').trim())) {
      throw new HttpError(400, 'Danh sách điều khoản không hợp lệ (thiếu tiêu đề hoặc nội dung).', 'INVALID_CLAUSES');
    }

    const userId = getScopeUserId(req);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const exists = await client.query('SELECT id, user_id FROM contracts WHERE id = $1 AND ($2::text IS NULL OR user_id = $2)', [contractId, userId]);
      if (!exists.rowCount) {
        throw new HttpError(404, 'Không tìm thấy hợp đồng.', 'CONTRACT_NOT_FOUND');
      }

      if (replaceAll) {
        await client.query('DELETE FROM contract_clauses WHERE contract_id = $1', [contractId]);
      }

      const saved = [];
      for (const item of list) {
        const clauseNumber = String(item.clauseNumber || item.label || '').trim().slice(0, 50) || null;
        const clauseTitle = String(item.clauseTitle || item.title || '').trim().slice(0, 255);
        const clauseContent = String(item.clauseContent || item.text || item.content || '').trim();
        const startLine = Number.isInteger(item.startLine || item.start_line) ? (item.startLine || item.start_line) : null;
        const endLine = Number.isInteger(item.endLine || item.end_line) ? (item.endLine || item.end_line) : null;
        const riskLevel = ['LOW', 'MEDIUM', 'HIGH'].includes(String(item.riskLevel || '').toUpperCase())
          ? String(item.riskLevel).toUpperCase()
          : 'LOW';
        const notes = typeof item.notes === 'string' ? item.notes.trim() : null;

        const { rows } = await client.query(
          `INSERT INTO contract_clauses (
             contract_id, clause_number, clause_title, clause_content, start_line, end_line, risk_level, notes
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           RETURNING id, contract_id AS "contractId", clause_number AS "clauseNumber",
                     clause_title AS "clauseTitle", clause_content AS "clauseContent",
                     start_line AS "startLine", end_line AS "endLine", risk_level AS "riskLevel",
                     notes, created_at AS "createdAt"`,
          [contractId, clauseNumber, clauseTitle, clauseContent, startLine, endLine, riskLevel, notes],
        );
        saved.push(rows[0]);
      }

      await writeAuditLog(client, 'WF02', 'CLAUSES_SAVED', 'SUCCESS', `Lưu ${saved.length} điều khoản cho hợp đồng ${contractId}`, {
        contractId,
        count: saved.length,
        by: req.user.username,
      }, exists.rows[0].user_id || userId);
      await client.query('COMMIT');
      res.status(201).json(saved);
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }));

  router.delete('/api/contracts/:id/clauses/:clauseId', requireAuth, requireRole('admin', 'user'), asyncRoute(async (req, res) => {
    const userId = getScopeUserId(req);
    const { rowCount } = await pool.query(
      `DELETE FROM contract_clauses cc
       USING contracts c
       WHERE cc.id = $1 AND cc.contract_id = $2 AND c.id = cc.contract_id AND ($3::text IS NULL OR c.user_id = $3)`,
      [parseInt(req.params.clauseId, 10) || 0, req.params.id, userId],
    );
    if (!rowCount) throw new HttpError(404, 'Không tìm thấy điều khoản.', 'CLAUSE_NOT_FOUND');
    res.json({ ok: true });
  }));

  // Versions (contract_versions)
  router.get('/api/contracts/:id/versions', requireAuth, asyncRoute(async (req, res) => {
    const userId = getScopeUserId(req);
    const { rows } = await pool.query(
      `SELECT v.id, v.contract_id AS "contractId", v.version_number AS "versionNumber",
              v.title, v.partner, v.type, v.stage,
              TO_CHAR(v.start_date, 'YYYY-MM-DD') AS start,
              TO_CHAR(v.end_date, 'YYYY-MM-DD') AS end,
              v.content, v.change_note AS "changeNote", v.changed_by AS "changedBy", v.created_at AS "createdAt"
       FROM contract_versions v
       JOIN contracts c ON c.id = v.contract_id
       WHERE v.contract_id = $1 AND ($2::text IS NULL OR c.user_id = $2)
       ORDER BY v.version_number DESC`,
      [req.params.id, userId],
    );
    res.json(rows);
  }));

  router.post('/api/contracts/:id/versions', requireAuth, requireRole('admin', 'user'), asyncRoute(async (req, res) => {
    const { id } = req.params;
    const userId = getScopeUserId(req);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query('SELECT * FROM contracts WHERE id = $1 AND ($2::text IS NULL OR user_id = $2)', [id, userId]);
      if (!rows.length) throw new HttpError(404, 'Không tìm thấy hợp đồng.', 'CONTRACT_NOT_FOUND');
      const cur = rows[0];
      const snapshotRow = {
        ...cur,
        content: typeof req.body?.content === 'string' ? req.body.content : cur.content,
        title: typeof req.body?.title === 'string' && req.body.title.trim() ? req.body.title.trim() : cur.title,
      };
      const verNum = await createVersionSnapshot(
        client,
        snapshotRow,
        String(req.body?.changeNote || 'Lưu phiên bản thủ công').trim(),
        req.user.username,
      );
      await client.query('COMMIT');
      res.status(201).json({ ok: true, versionNumber: verNum });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }));

  // Risk reviews (WF03)
  router.get('/api/contracts/:id/risk-reviews', requireAuth, asyncRoute(async (req, res) => {
    const userId = getScopeUserId(req);
    const { rows } = await pool.query(
      `SELECT r.id, r.contract_id AS "contractId", r.issues, r.summary, r.overall_risk AS "overallRisk",
              r.model_name AS "modelName", r.notes, r.reviewed_by AS "reviewedBy",
              r.created_at AS "createdAt", r.updated_at AS "updatedAt"
       FROM contract_risk_reviews r
       JOIN contracts c ON c.id = r.contract_id
       WHERE r.contract_id = $1 AND ($2::text IS NULL OR c.user_id = $2)
       ORDER BY r.created_at DESC`,
      [req.params.id, userId],
    );
    res.json(rows.map((r) => ({
      ...r,
      issues: parseJson(r.issues, []),
      summary: parseJson(r.summary, {}),
    })));
  }));

  router.post('/api/contracts/:id/risk-reviews', requireAuth, requireRole('admin', 'user'), asyncRoute(async (req, res) => {
    const { id: contractId } = req.params;
    const issues = Array.isArray(req.body?.issues) ? req.body.issues : [];
    const summary = req.body?.summary && typeof req.body.summary === 'object' ? req.body.summary : {
      low: issues.filter((i) => i.severity === 'low').length,
      medium: issues.filter((i) => i.severity === 'medium').length,
      high: issues.filter((i) => i.severity === 'high').length,
    };
    const overallRisk = summary.high > 0 ? 'HIGH' : summary.medium > 0 ? 'MEDIUM' : 'LOW';
    const reviewId = req.body?.id || `rev-${randomUUID().slice(0, 12)}`;
    const modelName = String(req.body?.modelName || 'openai/gpt-oss-20b').slice(0, 100);
    const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : '';

    const userId = getScopeUserId(req);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const exists = await client.query('SELECT id, user_id FROM contracts WHERE id = $1 AND ($2::text IS NULL OR user_id = $2)', [contractId, userId]);
      if (!exists.rowCount) throw new HttpError(404, 'Không tìm thấy hợp đồng.', 'CONTRACT_NOT_FOUND');

      const { rows } = await client.query(
        `INSERT INTO contract_risk_reviews (id, contract_id, issues, summary, overall_risk, model_name, notes, reviewed_by)
         VALUES ($1, $2, $3::jsonb, $4::jsonb, $5, $6, $7, $8)
         ON CONFLICT (id) DO UPDATE
         SET issues = EXCLUDED.issues, summary = EXCLUDED.summary, overall_risk = EXCLUDED.overall_risk,
             notes = EXCLUDED.notes, reviewed_by = EXCLUDED.reviewed_by, updated_at = CURRENT_TIMESTAMP
         RETURNING id, contract_id AS "contractId", issues, summary, overall_risk AS "overallRisk",
                   model_name AS "modelName", notes, reviewed_by AS "reviewedBy",
                   created_at AS "createdAt", updated_at AS "updatedAt"`,
        [reviewId, contractId, JSON.stringify(issues), JSON.stringify(summary), overallRisk, modelName, notes, req.user.username],
      );

      await client.query(
        'UPDATE contracts SET risk_level = $2, updated_at = CURRENT_TIMESTAMP WHERE id = $1',
        [contractId, overallRisk],
      );

      await writeAuditLog(client, 'WF03', 'RISK_REVIEW_SAVED', 'SUCCESS', `Lưu kết quả rà soát rủi ro cho hợp đồng ${contractId} (${overallRisk})`, {
        contractId,
        reviewId,
        overallRisk,
        issueCount: issues.length,
        by: req.user.username,
      }, exists.rows[0].user_id || userId);

      await client.query('COMMIT');
      const saved = rows[0];
      res.status(201).json({
        ...saved,
        issues: parseJson(saved.issues, []),
        summary: parseJson(saved.summary, {}),
      });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }));

  // Unified Contract Workspace endpoint (13 domains in one view)
  router.get('/api/contracts/:id/workspace', requireAuth, asyncRoute(async (req, res) => {
    const { id } = req.params;
    const userId = getScopeUserId(req);
    const contractRes = await pool.query(
      `SELECT *, TO_CHAR(start_date, 'YYYY-MM-DD') AS start, TO_CHAR(end_date, 'YYYY-MM-DD') AS end
       FROM contracts WHERE id = $1 AND ($2::text IS NULL OR user_id = $2)`,
      [id, userId],
    );
    if (!contractRes.rows.length) {
      throw new HttpError(404, 'Không tìm thấy hợp đồng.', 'CONTRACT_NOT_FOUND');
    }

    const [
      docsRes,
      clausesRes,
      versionsRes,
      reviewsRes,
      summariesRes,
      comparisonsRes,
      draftsRes,
      impactsRes,
      complianceRes,
      complianceMetaRes,
      obligationsRes,
      alertsRes,
    ] = await Promise.all([
      pool.query(
        `SELECT id, file_name AS "fileName", file_ext AS "fileExt", mime_type AS "mimeType",
                file_size AS "fileSize", line_count AS "lineCount", uploaded_by AS "uploadedBy", created_at AS "createdAt"
         FROM contract_documents WHERE contract_id = $1 ORDER BY created_at DESC`,
        [id],
      ),
      pool.query(
        `SELECT id, clause_number AS "clauseNumber", clause_title AS "clauseTitle", clause_content AS "clauseContent",
                start_line AS "startLine", end_line AS "endLine", risk_level AS "riskLevel", notes, created_at AS "createdAt"
         FROM contract_clauses WHERE contract_id = $1 ORDER BY id ASC`,
        [id],
      ),
      pool.query(
        `SELECT id, version_number AS "versionNumber", title, partner, type, stage,
                TO_CHAR(start_date, 'YYYY-MM-DD') AS start, TO_CHAR(end_date, 'YYYY-MM-DD') AS end,
                content, change_note AS "changeNote", changed_by AS "changedBy", created_at AS "createdAt"
         FROM contract_versions WHERE contract_id = $1 ORDER BY version_number DESC`,
        [id],
      ),
      pool.query(
        `SELECT id, issues, summary, overall_risk AS "overallRisk", model_name AS "modelName",
                notes, reviewed_by AS "reviewedBy", created_at AS "createdAt", updated_at AS "updatedAt"
         FROM contract_risk_reviews WHERE contract_id = $1 ORDER BY created_at DESC`,
        [id],
      ),
      pool.query(
        `SELECT id, contract_id AS "contractId", contract_type AS "contractType", summary,
                key_points AS "keyPoints", classification, tags, risk_level AS "riskLevel",
                model_name AS "modelName", created_by AS "createdBy", created_at AS "createdAt"
         FROM contract_summaries WHERE contract_id = $1 ORDER BY created_at DESC`,
        [id],
      ),
      pool.query(
        `SELECT id, contract_id_v1 AS "contractIdV1", contract_id_v2 AS "contractIdV2",
                summary_changes AS "summaryChanges", added_clauses AS "addedClauses",
                removed_clauses AS "removedClauses", modified_clauses AS "modifiedClauses",
                risk_impact AS "riskImpact", legal_recommendation AS "legalRecommendation",
                diff_stats AS "diffStats", model_name AS "modelName",
                created_by AS "createdBy", created_at AS "createdAt"
         FROM contract_comparisons
         WHERE (
           contract_id_v1 = $1
           OR contract_id_v2 = $1
           OR contract_id_v1 IN (SELECT id FROM contract_versions WHERE contract_id = $1)
           OR contract_id_v2 IN (SELECT id FROM contract_versions WHERE contract_id = $1)
         )
         AND ($2::text IS NULL OR user_id = $2)
         ORDER BY created_at DESC`,
        [id, userId],
      ),
      pool.query(
        `SELECT id, template_id AS "templateId", contract_type AS "contractType", title,
                party_a AS "partyA", party_b AS "partyB",
                TO_CHAR(start_date, 'YYYY-MM-DD') AS "startDate",
                TO_CHAR(end_date, 'YYYY-MM-DD') AS "endDate",
                contract_value AS "contractValue", currency, preview_content AS "previewContent",
                status, created_by AS "createdBy", created_at AS "createdAt"
         FROM contract_drafts
         WHERE (id = $1 OR input_data->>'linkedContractId' = $1)
           AND ($2::text IS NULL OR user_id = $2)
         ORDER BY created_at DESC`,
        [id, userId],
      ),
      pool.query(
        `SELECT i.law_id AS "lawId", l.code AS "lawCode", l.title AS "lawTitle", l.field AS "lawField",
                TO_CHAR(l.effective_date, 'YYYY-MM-DD') AS "effectiveDate",
                i.risk_level AS "riskLevel", i.matched_clause AS "matchedClause",
                i.impact_assessment AS "impactAssessment", i.action_required AS "actionRequired",
                i.addendum_sample AS "addendumSample", i.status, i.scanned_at AS "scannedAt"
         FROM contract_law_impacts i
         JOIN laws l ON l.id = i.law_id
         WHERE i.contract_id = $1
         ORDER BY CASE i.risk_level WHEN 'HIGH' THEN 0 WHEN 'MEDIUM' THEN 1 ELSE 2 END, i.scanned_at DESC`,
        [id],
      ),
      pool.query(
        `SELECT criteria_id AS "criteriaId", category, title, status, evidence, law_reference AS "lawReference", notes, created_at AS "createdAt"
         FROM contract_compliance_checks WHERE contract_id = $1 ORDER BY criteria_id`,
        [id],
      ),
      pool.query(
        'SELECT general_note AS "generalNote", updated_by AS "updatedBy", updated_at AS "updatedAt" FROM contract_compliance_meta WHERE contract_id = $1',
        [id],
      ),
      pool.query(
        `SELECT id, contract_id AS "contractId", type, title,
                TO_CHAR(due_date, 'YYYY-MM-DD') AS "dueDate",
                responsible_party AS "responsibleParty", responsible_party_name AS "responsiblePartyName",
                amount, clause_ref AS "clauseRef",
                CASE
                  WHEN status = 'completed' THEN 'completed'
                  WHEN due_date < (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Ho_Chi_Minh')::date THEN 'overdue'
                  WHEN due_date = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Ho_Chi_Minh')::date THEN 'due_today'
                  WHEN due_date <= ((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Ho_Chi_Minh')::date + INTERVAL '7 days') THEN 'due_soon'
                  ELSE 'upcoming'
                END AS urgency,
                status,
                TO_CHAR(completed_at, 'YYYY-MM-DD') AS "completedAt", notes, created_at AS "createdAt"
         FROM contract_obligations WHERE contract_id = $1 ORDER BY due_date ASC, id DESC`,
        [id],
      ),
      pool.query(
        `SELECT id, alert_id AS "alertId", contract_id AS "contractId", source, severity, title,
                COALESCE(description, '') AS description, financial_risk AS "financialRisk",
                legal_basis AS "legalBasis", recommendation, assigned_to AS "assignedTo",
                status, TO_CHAR(created_at, 'YYYY-MM-DD HH24:MI') AS "createdAt"
         FROM contract_alerts WHERE contract_id = $1 ORDER BY created_at DESC, id DESC`,
        [id],
      ),
    ]);

    res.json({
      contract: mapContract(contractRes.rows[0]),
      documents: docsRes.rows,
      clauses: clausesRes.rows,
      versions: versionsRes.rows,
      riskReviews: reviewsRes.rows.map((r) => ({
        ...r,
        issues: parseJson(r.issues, []),
        summary: parseJson(r.summary, {}),
      })),
      summaries: summariesRes.rows.map((s) => ({
        ...s,
        keyPoints: parseJson(s.keyPoints, {}),
        tags: parseJson(s.tags, []),
      })),
      comparisons: comparisonsRes.rows.map((c) => ({
        ...c,
        addedClauses: parseJson(c.addedClauses, []),
        removedClauses: parseJson(c.removedClauses, []),
        modifiedClauses: parseJson(c.modifiedClauses, []),
        diffStats: parseJson(c.diffStats, {}),
      })),
      drafts: draftsRes.rows,
      lawImpacts: impactsRes.rows,
      compliance: {
        checks: complianceRes.rows,
        generalNote: complianceMetaRes.rows[0]?.generalNote || '',
      },
      obligations: obligationsRes.rows,
      alerts: alertsRes.rows,
    });
  }));

  // Real DB-driven Dashboard Summary (no fake numbers!)
  router.get('/api/dashboard/summary', requireAuth, asyncRoute(async (req, res) => {
    const userId = getScopeUserId(req);
    const todayVnSql = `(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Ho_Chi_Minh')::date`;
    const [
      contractsAgg,
      riskyContractsRes,
      obligationsAgg,
      declarationsAgg,
      alertsAgg,
      complianceAgg,
      lawsAgg,
      contractPipelineRes,
      lawPipelineRes,
      recentActivityRes,
      attentionContractsRes,
    ] = await Promise.all([
      pool.query(`
        SELECT
          COUNT(*)::int AS total,
          COUNT(*) FILTER (WHERE stage IN ('draft', 'in_progress'))::int AS processing,
          COUNT(*) FILTER (WHERE stage = 'draft')::int AS draft,
          COUNT(*) FILTER (WHERE stage = 'in_progress')::int AS in_progress,
          COUNT(*) FILTER (WHERE stage = 'signed')::int AS signed,
          COUNT(*) FILTER (
            WHERE stage != 'draft' AND end_date IS NOT NULL AND end_date <= (${todayVnSql} + INTERVAL '30 days')
          )::int AS expiring_or_expired,
          COUNT(*) FILTER (
            WHERE stage != 'draft' AND end_date IS NOT NULL AND end_date < ${todayVnSql}
          )::int AS expired
        FROM contracts
        WHERE ($1::text IS NULL OR user_id = $1)
      `, [userId]),
      pool.query(`
        SELECT COUNT(DISTINCT risky.id)::int AS cnt FROM (
          SELECT ca.contract_id AS id FROM contract_alerts ca
          JOIN contracts c ON c.id = ca.contract_id
          WHERE ca.contract_id IS NOT NULL AND ca.severity = 'critical' AND ca.status NOT IN ('resolved', 'dismissed') AND ($1::text IS NULL OR c.user_id = $1)
          UNION
          SELECT cc.contract_id AS id FROM contract_compliance_checks cc
          JOIN contracts c ON c.id = cc.contract_id
          WHERE cc.status IN ('fail', 'warning') AND ($1::text IS NULL OR c.user_id = $1)
          UNION
          SELECT cli.contract_id AS id FROM contract_law_impacts cli
          JOIN contracts c ON c.id = cli.contract_id
          WHERE cli.risk_level = 'HIGH' AND ($1::text IS NULL OR c.user_id = $1)
          UNION
          SELECT rr.contract_id AS id FROM contract_risk_reviews rr
          JOIN contracts c ON c.id = rr.contract_id
          WHERE rr.overall_risk = 'HIGH' AND ($1::text IS NULL OR c.user_id = $1)
        ) risky
      `, [userId]),
      pool.query(`
        SELECT
          COUNT(*) FILTER (WHERE o.status = 'pending')::int AS pending,
          COUNT(*) FILTER (WHERE o.status = 'pending' AND o.due_date < ${todayVnSql})::int AS overdue,
          COUNT(*) FILTER (WHERE o.status = 'pending' AND o.due_date >= ${todayVnSql} AND o.due_date <= (${todayVnSql} + INTERVAL '7 days'))::int AS due_soon,
          COUNT(*) FILTER (WHERE o.status = 'completed')::int AS completed
        FROM contract_obligations o
        JOIN contracts c ON c.id = o.contract_id
        WHERE ($1::text IS NULL OR c.user_id = $1)
      `, [userId]),
      pool.query(`
        SELECT
          COUNT(*) FILTER (WHERE status IN ('pending', 'ready'))::int AS pending,
          COUNT(*) FILTER (WHERE status IN ('pending', 'ready') AND due_date < ${todayVnSql})::int AS overdue,
          COUNT(*) FILTER (WHERE status IN ('pending', 'ready') AND due_date >= ${todayVnSql} AND due_date <= (${todayVnSql} + INTERVAL '7 days'))::int AS due_soon,
          COUNT(*) FILTER (WHERE status IN ('submitted', 'archived'))::int AS completed
        FROM mandatory_declarations
        WHERE ($1::text IS NULL OR user_id = $1)
      `, [userId]),
      pool.query(`
        SELECT
          COUNT(*)::int AS total,
          COUNT(*) FILTER (WHERE a.status NOT IN ('resolved', 'dismissed'))::int AS active,
          COUNT(*) FILTER (WHERE a.severity = 'critical' AND a.status NOT IN ('resolved', 'dismissed'))::int AS critical,
          COUNT(*) FILTER (WHERE a.severity = 'warning' AND a.status NOT IN ('resolved', 'dismissed'))::int AS warning,
          COUNT(*) FILTER (WHERE a.severity = 'info' AND a.status NOT IN ('resolved', 'dismissed'))::int AS info,
          COUNT(*) FILTER (WHERE a.status = 'resolved')::int AS resolved
        FROM contract_alerts a
        LEFT JOIN contracts c ON c.id = a.contract_id
        WHERE ($1::text IS NULL OR a.user_id = $1 OR c.user_id = $1)
      `, [userId]),
      pool.query(`
        SELECT
          COUNT(DISTINCT cc.contract_id)::int AS evaluated_contracts,
          COUNT(*)::int AS total_checks,
          COUNT(*) FILTER (WHERE cc.status = 'pass')::int AS pass_count,
          COUNT(*) FILTER (WHERE cc.status = 'warning')::int AS warning_count,
          COUNT(*) FILTER (WHERE cc.status = 'fail')::int AS fail_count
        FROM contract_compliance_checks cc
        JOIN contracts c ON c.id = cc.contract_id
        WHERE ($1::text IS NULL OR c.user_id = $1)
      `, [userId]),
      pool.query(`
        SELECT
          COUNT(*)::int AS total,
          COUNT(*) FILTER (WHERE summary_status = 'SUMMARIZED')::int AS summarized,
          COUNT(*) FILTER (
            WHERE EXISTS (
              SELECT 1
              FROM system_audit_logs a
              WHERE a.workflow_code = 'WF09'
                AND a.event_type = 'IMPACT_ANALYSIS_COMPLETED'
                AND a.status = 'SUCCESS'
                AND a.payload->>'lawId' = l.id
            )
          )::int AS scanned
        FROM laws l
        WHERE ($1::text IS NULL OR l.user_id = $1)
      `, [userId]),
      pool.query(`
        SELECT
          COUNT(*) FILTER (WHERE COALESCE(BTRIM(c.content), '') = '')::int AS "needsContent",
          COUNT(*) FILTER (
            WHERE COALESCE(BTRIM(c.content), '') <> ''
              AND NOT EXISTS (SELECT 1 FROM contract_clauses cc WHERE cc.contract_id = c.id)
          )::int AS "needsClauses",
          COUNT(*) FILTER (
            WHERE COALESCE(BTRIM(c.content), '') <> ''
              AND EXISTS (SELECT 1 FROM contract_clauses cc WHERE cc.contract_id = c.id)
              AND NOT EXISTS (SELECT 1 FROM contract_risk_reviews rr WHERE rr.contract_id = c.id)
          )::int AS "needsRiskReview",
          COUNT(*) FILTER (
            WHERE COALESCE(BTRIM(c.content), '') <> ''
              AND NOT EXISTS (SELECT 1 FROM contract_summaries cs WHERE cs.contract_id = c.id)
          )::int AS "needsSummary",
          COUNT(*) FILTER (
            WHERE NOT EXISTS (SELECT 1 FROM contract_compliance_checks cc WHERE cc.contract_id = c.id)
          )::int AS "needsCompliance",
          COUNT(*) FILTER (WHERE c.stage = 'draft')::int AS drafts
        FROM contracts c
        WHERE ($1::text IS NULL OR c.user_id = $1)
      `, [userId]),
      pool.query(`
        SELECT
          COUNT(*)::int AS total,
          COUNT(*) FILTER (
            WHERE COALESCE(NULLIF(BTRIM(research_content), ''), NULLIF(BTRIM(content), ''), '') = ''
          )::int AS "needsSource",
          COUNT(*) FILTER (WHERE summary_status <> 'SUMMARIZED')::int AS "needsSummary",
          COUNT(*) FILTER (
            WHERE NOT EXISTS (
              SELECT 1
              FROM system_audit_logs a
              WHERE a.workflow_code = 'WF09'
                AND a.event_type = 'IMPACT_ANALYSIS_COMPLETED'
                AND a.status = 'SUCCESS'
                AND a.payload->>'lawId' = laws.id
            )
          )::int AS "needsImpactScan"
        FROM laws
        WHERE ($1::text IS NULL OR user_id = $1)
      `, [userId]),
      pool.query(`
        SELECT id, workflow_code AS "workflowCode", event_type AS "eventType",
               status, message, TO_CHAR(created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD HH24:MI') AS time
        FROM system_audit_logs
        WHERE ($1::text IS NULL OR user_id = $1)
        ORDER BY id DESC
        LIMIT 12
      `, [userId]),
      pool.query(`
        SELECT c.id, c.title, c.partner, c.type, c.stage,
               TO_CHAR(c.end_date, 'YYYY-MM-DD') AS end,
               (SELECT COUNT(*)::int FROM contract_alerts ca WHERE ca.contract_id = c.id AND ca.status NOT IN ('resolved', 'dismissed')) AS open_alerts,
               (SELECT COUNT(*)::int FROM contract_compliance_checks cc WHERE cc.contract_id = c.id AND cc.status = 'fail') AS compliance_fails,
               (SELECT COUNT(*)::int FROM contract_law_impacts cli WHERE cli.contract_id = c.id AND cli.risk_level = 'HIGH') AS high_law_impacts,
               (SELECT COUNT(*)::int FROM contract_obligations co WHERE co.contract_id = c.id AND co.status = 'pending' AND co.due_date <= (${todayVnSql} + INTERVAL '7 days')) AS urgent_obligations
        FROM contracts c
        WHERE ($1::text IS NULL OR c.user_id = $1)
        ORDER BY open_alerts DESC, compliance_fails DESC, urgent_obligations DESC, c.end_date ASC NULLS LAST
        LIMIT 6
      `, [userId]),
    ]);

    const cRow = contractsAgg.rows[0];
    const oRow = obligationsAgg.rows[0];
    const dRow = declarationsAgg.rows[0];
    const aRow = alertsAgg.rows[0];
    const cmpRow = complianceAgg.rows[0];
    const lRow = lawsAgg.rows[0];
    const cpRow = contractPipelineRes.rows[0];
    const lpRow = lawPipelineRes.rows[0];

    const totalChecks = cmpRow.total_checks || 0;
    const complianceRate = totalChecks > 0
      ? Math.round(((cmpRow.pass_count + cmpRow.warning_count * 0.5) / totalChecks) * 100)
      : null;

    res.json({
      contracts: {
        total: cRow.total,
        processing: cRow.processing,
        draft: cRow.draft,
        inProgress: cRow.in_progress,
        signed: cRow.signed,
        risky: riskyContractsRes.rows[0]?.cnt || 0,
        expiringOrExpired: cRow.expiring_or_expired,
        expired: cRow.expired,
      },
      tasks: {
        totalPending: (oRow.pending || 0) + (dRow.pending || 0),
        obligationsPending: oRow.pending,
        obligationsOverdue: oRow.overdue,
        obligationsDueSoon: oRow.due_soon,
        obligationsCompleted: oRow.completed,
        declarationsPending: dRow.pending,
        declarationsOverdue: dRow.overdue,
        declarationsDueSoon: dRow.due_soon,
        declarationsCompleted: dRow.completed,
      },
      alerts: aRow,
      compliance: {
        evaluatedContracts: cmpRow.evaluated_contracts,
        totalChecks,
        passCount: cmpRow.pass_count,
        warningCount: cmpRow.warning_count,
        failCount: cmpRow.fail_count,
        averageScore: complianceRate,
      },
      laws: lRow,
      pipeline: {
        intake: {
          needsContent: cpRow.needsContent,
          needsClauses: cpRow.needsClauses,
          needsRiskReview: cpRow.needsRiskReview,
        },
        lifecycle: {
          drafts: cpRow.drafts,
          needsSummary: cpRow.needsSummary,
        },
        legalMonitoring: {
          total: lpRow.total,
          needsSource: lpRow.needsSource,
          needsSummary: lpRow.needsSummary,
          needsImpactScan: lpRow.needsImpactScan,
        },
        compliance: {
          needsReview: cpRow.needsCompliance,
          overdueObligations: oRow.overdue,
          overdueDeclarations: dRow.overdue,
          activeAlerts: aRow.active,
        },
      },
      recentActivity: recentActivityRes.rows,
      attentionContracts: attentionContractsRes.rows.map((r) => ({
        id: r.id,
        title: r.title,
        partner: r.partner,
        type: r.type,
        stage: r.stage,
        end: r.end || '',
        openAlerts: r.open_alerts,
        complianceFails: r.compliance_fails,
        highLawImpacts: r.high_law_impacts,
        urgentObligations: r.urgent_obligations,
      })),
    });
  }));

  return router;
}

module.exports = { createContractsRouter };
