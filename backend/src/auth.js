const crypto = require('node:crypto');
const express = require('express');
const { pool, HttpError, asyncRoute, writeAuditLog } = require('./db');
const { hashPassword, verifyPassword } = require('./schema');
const { normalizeRole, hasRoleAccess } = require('./roles');

const SESSION_TTL_MS = 24 * 60 * 60 * 1000 * 7; // 7 days

function hashSessionToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

let rateLimitRequestCount = 0;

function authRateLimit(action, limit, windowMs) {
  return asyncRoute(async (req, res, next) => {
    const remoteAddress = req.ip || req.socket?.remoteAddress || 'unknown';
    const bucketKey = crypto.createHash('sha256').update(`${action}:${remoteAddress}`).digest('hex');
    const { rows } = await pool.query(
      `INSERT INTO auth_rate_limits (bucket_key, attempts, window_started_at, expires_at)
       VALUES ($1, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP + ($2::double precision * INTERVAL '1 millisecond'))
       ON CONFLICT (bucket_key) DO UPDATE SET
         attempts = CASE
           WHEN auth_rate_limits.window_started_at <= CURRENT_TIMESTAMP - ($2::double precision * INTERVAL '1 millisecond') THEN 1
           ELSE auth_rate_limits.attempts + 1
         END,
         window_started_at = CASE
           WHEN auth_rate_limits.window_started_at <= CURRENT_TIMESTAMP - ($2::double precision * INTERVAL '1 millisecond') THEN CURRENT_TIMESTAMP
           ELSE auth_rate_limits.window_started_at
         END,
         expires_at = CASE
           WHEN auth_rate_limits.window_started_at <= CURRENT_TIMESTAMP - ($2::double precision * INTERVAL '1 millisecond')
             THEN CURRENT_TIMESTAMP + ($2::double precision * INTERVAL '1 millisecond')
           ELSE auth_rate_limits.expires_at
         END
       RETURNING attempts, window_started_at`,
      [bucketKey, windowMs],
    );

    rateLimitRequestCount += 1;
    if (rateLimitRequestCount % 100 === 0) {
      await pool.query('DELETE FROM auth_rate_limits WHERE expires_at <= CURRENT_TIMESTAMP');
    }

    const attemptCount = Number(rows[0]?.attempts || 0);
    res.setHeader('RateLimit-Limit', String(limit));
    res.setHeader('RateLimit-Remaining', String(Math.max(0, limit - attemptCount)));
    if (attemptCount > limit) {
      const windowStartedAt = new Date(rows[0].window_started_at).getTime();
      const retryAfterSeconds = Math.max(1, Math.ceil((windowStartedAt + windowMs - Date.now()) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      throw new HttpError(429, 'Bạn đã thử quá nhiều lần. Vui lòng chờ trước khi thử lại.', 'AUTH_RATE_LIMITED');
    }
    next();
  });
}

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (!bufA.length || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function isInternalServiceRequest(req) {
  const configuredSecret = process.env.INTERNAL_API_SECRET?.trim();
  const headerKey = req.get('x-legalflow-internal-key')?.trim();

  if (configuredSecret) {
    return Boolean(headerKey && safeEqual(headerKey, configuredSecret));
  }

  // Fallback only when explicitly invoked from n8n service header on local/internal Docker network
  const serviceMarker = req.get('x-legalflow-service')?.trim();
  const remoteIp = req.ip || req.socket?.remoteAddress || '';
  const isLocalOrPrivate =
    remoteIp === '127.0.0.1' ||
    remoteIp === '::1' ||
    remoteIp === '::ffff:127.0.0.1' ||
    remoteIp.startsWith('172.') ||
    remoteIp.startsWith('::ffff:172.') ||
    remoteIp.startsWith('10.') ||
    remoteIp.startsWith('::ffff:10.') ||
    remoteIp.startsWith('192.168.') ||
    remoteIp.startsWith('::ffff:192.168.');
  return serviceMarker === 'n8n-internal' && isLocalOrPrivate;
}

function mapUser(row) {
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    fullName: row.full_name,
    role: normalizeRole(row.role) || 'user',
    department: row.department || '',
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
  };
}

async function attachAuth(req, _res, next) {
  try {
    if (isInternalServiceRequest(req)) {
      req.user = {
        id: 'system-n8n',
        username: 'n8n-engine',
        fullName: 'n8n Automation Engine',
        role: 'admin',
        department: 'Automation',
        isService: true,
      };
      return next();
    }

    const authHeader = req.get('authorization') || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match) {
      req.user = null;
      return next();
    }

    const token = match[1].trim();
    if (!token) {
      req.user = null;
      return next();
    }

    const tokenHash = hashSessionToken(token);
    const { rows } = await pool.query(
      `SELECT u.id, u.username, u.email, u.full_name, u.role, u.department, u.is_active, s.expires_at
       FROM user_sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = $1 AND s.expires_at > CURRENT_TIMESTAMP`,
      [tokenHash],
    );

    if (!rows.length || !rows[0].is_active) {
      req.user = null;
      return next();
    }

    req.user = mapUser(rows[0]);
    req.sessionTokenHash = tokenHash;
    next();
  } catch (err) {
    next(err);
  }
}

function getScopeUserId(req) {
  if (req.user?.isService) {
    const explicit = req.get('x-legalflow-user-id')?.trim() || req.body?.userId || req.query?.userId;
    return explicit ? String(explicit).trim() : null;
  }
  return req.user?.id || null;
}

function requireAuth(req, _res, next) {
  if (!req.user) {
    return next(new HttpError(401, 'Vui lòng đăng nhập để sử dụng chức năng này.', 'AUTH_REQUIRED'));
  }
  next();
}

function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new HttpError(401, 'Vui lòng đăng nhập để thực hiện thao tác.', 'AUTH_REQUIRED'));
    }
    if (!hasRoleAccess(req.user.role, roles)) {
      return next(
        new HttpError(
          403,
          `Tài khoản vai trò "${req.user.role === 'admin' ? 'Quản trị viên' : 'Người dùng'}" không có quyền thực hiện thao tác này.`,
          'FORBIDDEN_ROLE',
        ),
      );
    }
    next();
  };
}

function createAuthRouter() {
  const router = express.Router();

  router.post('/api/auth/login', authRateLimit('login', 10, 15 * 60 * 1000), asyncRoute(async (req, res) => {
    const usernameOrEmail = String(req.body?.username || req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!usernameOrEmail || !password) {
      throw new HttpError(400, 'Vui lòng nhập tên đăng nhập và mật khẩu.', 'CREDENTIALS_REQUIRED');
    }
    if (usernameOrEmail.length > 255 || password.length > 128) {
      throw new HttpError(400, 'Tên đăng nhập, email hoặc mật khẩu vượt quá giới hạn cho phép.', 'INVALID_CREDENTIALS_FORMAT');
    }

    const { rows } = await pool.query(
      `SELECT * FROM users
       WHERE LOWER(username) = $1 OR LOWER(email) = $1
       LIMIT 1`,
      [usernameOrEmail],
    );

    if (!rows.length || !verifyPassword(password, rows[0].password_hash)) {
      throw new HttpError(401, 'Tên đăng nhập hoặc mật khẩu không chính xác.', 'INVALID_CREDENTIALS');
    }

    const user = rows[0];
    if (!user.is_active) {
      throw new HttpError(403, 'Tài khoản này đã bị tạm khóa. Liên hệ Admin.', 'USER_DISABLED');
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashSessionToken(rawToken);
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

    await pool.query(
      `INSERT INTO user_sessions (token_hash, user_id, expires_at, user_agent)
       VALUES ($1, $2, $3, $4)`,
      [tokenHash, user.id, expiresAt, String(req.get('user-agent') || '').slice(0, 255)],
    );

    await pool.query('DELETE FROM user_sessions WHERE expires_at <= CURRENT_TIMESTAMP');

    res.json({
      token: rawToken,
      expiresAt: expiresAt.toISOString(),
      user: mapUser(user),
    });
  }));

  router.post('/api/auth/register', authRateLimit('register', 5, 60 * 60 * 1000), asyncRoute(async (req, res) => {
    const username = String(req.body?.username || '').trim().toLowerCase();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const fullName = String(req.body?.fullName || '').trim();
    const department = String(req.body?.department || 'Cá nhân').trim();
    const password = String(req.body?.password || '');

    if (!/^[a-z0-9._-]{3,50}$/.test(username)) {
      throw new HttpError(400, 'Tên đăng nhập phải dài 3-50 ký tự (chữ thường, số, ., _, -).', 'INVALID_USERNAME');
    }
    if (email.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new HttpError(400, 'Email không hợp lệ.', 'INVALID_EMAIL');
    }
    if (!fullName || fullName.length < 2 || fullName.length > 255) {
      throw new HttpError(400, 'Họ tên không hợp lệ.', 'INVALID_NAME');
    }
    if (department.length > 150) {
      throw new HttpError(400, 'Tên đơn vị/phòng ban tối đa 150 ký tự.', 'INVALID_DEPARTMENT');
    }
    if (password.length < 8 || password.length > 128) {
      throw new HttpError(400, 'Mật khẩu phải dài từ 8 đến 128 ký tự.', 'WEAK_PASSWORD');
    }

    const id = `usr-${crypto.randomUUID().slice(0, 8)}`;
    let rows;
    try {
      ({ rows } = await pool.query(
        `INSERT INTO users (id, username, email, full_name, role, department, password_hash, is_active)
         VALUES ($1, $2, $3, $4, 'user', $5, $6, true)
         RETURNING *`,
        [id, username, email, fullName, department || 'Phòng Pháp chế', hashPassword(password)],
      ));
    } catch (err) {
      if (err.code === '23505') {
        throw new HttpError(409, 'Tên đăng nhập hoặc email đã được sử dụng.', 'ACCOUNT_EXISTS');
      }
      throw err;
    }

    res.status(201).json({ user: mapUser(rows[0]) });
  }));

  router.get('/api/auth/me', requireAuth, asyncRoute(async (req, res) => {
    res.json({ user: req.user });
  }));

  router.post('/api/auth/logout', requireAuth, asyncRoute(async (req, res) => {
    if (req.sessionTokenHash) {
      await pool.query('DELETE FROM user_sessions WHERE token_hash = $1', [req.sessionTokenHash]);
    }
    res.json({ ok: true });
  }));

  router.post('/api/auth/change-password', requireAuth, asyncRoute(async (req, res) => {
    if (req.user.isService) {
      throw new HttpError(400, 'Tài khoản dịch vụ không hỗ trợ đổi mật khẩu.', 'INVALID_OPERATION');
    }
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');
    if (newPassword.length < 8 || newPassword.length > 128) {
      throw new HttpError(400, 'Mật khẩu mới phải dài từ 8 đến 128 ký tự.', 'WEAK_PASSWORD');
    }

    const { rows } = await pool.query('SELECT * FROM users WHERE id = $1', [req.user.id]);
    if (!rows.length || !verifyPassword(currentPassword, rows[0].password_hash)) {
      throw new HttpError(400, 'Mật khẩu hiện tại không đúng.', 'INVALID_CURRENT_PASSWORD');
    }

    await pool.query(
      'UPDATE users SET password_hash = $2, updated_at = CURRENT_TIMESTAMP WHERE id = $1',
      [req.user.id, hashPassword(newPassword)],
    );
    res.json({ ok: true });
  }));

  // Admin: User management
  router.get('/api/users', requireAuth, requireRole('admin'), asyncRoute(async (_req, res) => {
    const { rows } = await pool.query('SELECT * FROM users ORDER BY created_at ASC');
    res.json(rows.map(mapUser));
  }));

  router.post('/api/users', requireAuth, requireRole('admin'), asyncRoute(async (req, res) => {
    const username = String(req.body?.username || '').trim().toLowerCase();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const fullName = String(req.body?.fullName || '').trim();
    const role = req.body?.role === 'admin' ? 'admin' : 'user';
    const department = String(req.body?.department || 'Phòng Pháp chế').trim();
    const password = String(req.body?.password || '');

    if (!/^[a-z0-9._-]{3,50}$/.test(username) || !email || !fullName || password.length < 8) {
      throw new HttpError(400, 'Thông tin người dùng không hợp lệ (mật khẩu tối thiểu 8 ký tự).', 'INVALID_USER_PAYLOAD');
    }

    const id = `usr-${crypto.randomUUID().slice(0, 8)}`;
    let rows;
    try {
      ({ rows } = await pool.query(
        `INSERT INTO users (id, username, email, full_name, role, department, password_hash, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, true)
         RETURNING *`,
        [id, username, email, fullName, role, department, hashPassword(password)],
      ));
    } catch (err) {
      if (err.code === '23505') {
        throw new HttpError(409, 'Tên đăng nhập hoặc email đã được sử dụng.', 'ACCOUNT_EXISTS');
      }
      throw err;
    }
    await writeAuditLog(pool, 'ADMIN', 'USER_CREATED', 'SUCCESS', `Admin tạo tài khoản ${username} (${role})`, {
      createdBy: req.user.username,
      targetUser: username,
    });
    res.status(201).json(mapUser(rows[0]));
  }));

  router.patch('/api/users/:id', requireAuth, requireRole('admin'), asyncRoute(async (req, res) => {
    const { id } = req.params;
    const { fullName, role, department, isActive, password } = req.body ?? {};
    const updates = [];
    const params = [id];

    if (typeof fullName === 'string' && fullName.trim()) {
      params.push(fullName.trim());
      updates.push(`full_name = $${params.length}`);
    }
    if (role) {
      const normalizedRole = role === 'admin'
        ? 'admin'
        : ['user', 'legal', 'finance', 'viewer'].includes(role) ? 'user' : null;
      if (!normalizedRole) {
        throw new HttpError(400, 'Vai trò chỉ được là Admin hoặc Người dùng.', 'INVALID_ROLE');
      }
      if (id === req.user.id && normalizedRole !== 'admin') {
        throw new HttpError(400, 'Không thể tự hạ quyền Admin của chính mình.', 'CANNOT_DEMOTE_SELF');
      }
      params.push(normalizedRole);
      updates.push(`role = $${params.length}`);
    }
    if (typeof department === 'string') {
      params.push(department.trim());
      updates.push(`department = $${params.length}`);
    }
    if (typeof isActive === 'boolean') {
      if (id === req.user.id && !isActive) {
        throw new HttpError(400, 'Không thể tự khóa tài khoản đang đăng nhập.', 'CANNOT_DISABLE_SELF');
      }
      params.push(isActive);
      updates.push(`is_active = $${params.length}`);
    }
    if (typeof password === 'string' && password.length > 0) {
      if (password.length < 8) {
        throw new HttpError(400, 'Mật khẩu mới tối thiểu 8 ký tự.', 'WEAK_PASSWORD');
      }
      params.push(hashPassword(password));
      updates.push(`password_hash = $${params.length}`);
    }

    if (!updates.length) {
      throw new HttpError(400, 'Không có trường dữ liệu nào cần cập nhật.', 'NO_UPDATES');
    }

    updates.push('updated_at = CURRENT_TIMESTAMP');
    const { rows } = await pool.query(
      `UPDATE users SET ${updates.join(', ')} WHERE id = $1 RETURNING *`,
      params,
    );
    if (!rows.length) {
      throw new HttpError(404, 'Không tìm thấy người dùng.', 'USER_NOT_FOUND');
    }
    if (isActive === false) {
      await pool.query('DELETE FROM user_sessions WHERE user_id = $1', [id]);
    }
    res.json(mapUser(rows[0]));
  }));

  // Admin: Database Backup & Restore
  router.get('/api/admin/backup', requireAuth, requireRole('admin'), asyncRoute(async (req, res) => {
    const tables = [
      'contracts',
      'contract_documents',
      'contract_clauses',
      'contract_versions',
      'contract_risk_reviews',
      'laws',
      'contract_law_impacts',
      'compliance_criteria',
      'contract_compliance_checks',
      'contract_compliance_meta',
      'contract_obligations',
      'contract_alerts',
      'contract_templates',
      'contract_drafts',
      'contract_summaries',
      'contract_comparisons',
      'mandatory_declarations',
      'declaration_attachments',
      'system_audit_logs',
      'workflow_runs',
    ];

    const snapshot = {
      exportedAt: new Date().toISOString(),
      exportedBy: req.user.username,
      version: 'legalflow-backup-v2',
      tables: {},
    };

    for (const table of tables) {
      const { rows } = await pool.query(`SELECT * FROM ${table}`);
      snapshot.tables[table] = rows;
    }

    await writeAuditLog(pool, 'ADMIN', 'DATABASE_BACKUP', 'SUCCESS', `Sao lưu toàn bộ cơ sở dữ liệu (${Object.keys(snapshot.tables).length} bảng)`, {
      exportedBy: req.user.username,
    });

    res.setHeader('Content-Disposition', `attachment; filename="legalflow-backup-${new Date().toISOString().slice(0, 10)}.json"`);
    res.json(snapshot);
  }));

  router.post('/api/admin/restore', requireAuth, requireRole('admin'), asyncRoute(async (req, res) => {
    const tables = req.body?.tables;
    if (!tables || typeof tables !== 'object' || Array.isArray(tables)) {
      throw new HttpError(400, 'File sao lưu không đúng định dạng (thiếu object tables).', 'INVALID_BACKUP');
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // Delete in dependency-safe order
      await client.query(`
        TRUNCATE TABLE
          declaration_attachments,
          mandatory_declarations,
          contract_comparisons,
          contract_summaries,
          contract_drafts,
          contract_alerts,
          contract_obligations,
          contract_compliance_meta,
          contract_compliance_checks,
          contract_law_impacts,
          contract_risk_reviews,
          contract_versions,
          contract_clauses,
          contract_documents,
          contracts,
          laws,
          workflow_runs,
          system_audit_logs
        RESTART IDENTITY CASCADE
      `);

      const usersRes = await client.query('SELECT id FROM users');
      const validUserIds = new Set(usersRes.rows.map((u) => u.id));
      const resolveOwnerId = (rawUserId, allowNull = false) => {
        if (rawUserId && validUserIds.has(rawUserId)) return rawUserId;
        if (allowNull && (rawUserId == null || rawUserId === '')) return null;
        return req.user.id;
      };

      const insertRows = async (table, cols, jsonCols = new Set(), { ownerMode = null } = {}) => {
        const rows = Array.isArray(tables[table]) ? tables[table] : [];
        if (!rows.length) return 0;
        const BATCH_SIZE = 100;
        for (let offset = 0; offset < rows.length; offset += BATCH_SIZE) {
          const chunk = rows.slice(offset, offset + BATCH_SIZE);
          const valueGroups = [];
          const flatValues = [];
          let paramIdx = 1;
          for (const r of chunk) {
            const placeholders = cols.map((c) => {
              const placeholder = jsonCols.has(c) ? `$${paramIdx}::jsonb` : `$${paramIdx}`;
              paramIdx += 1;
              const val = c === 'user_id' && ownerMode
                ? resolveOwnerId(r[c], ownerMode === 'allow-null')
                : r[c];
              flatValues.push(
                jsonCols.has(c) ? JSON.stringify(val ?? (c === 'api_payload' ? null : [])) : (val ?? null),
              );
              return placeholder;
            });
            valueGroups.push(`(${placeholders.join(', ')})`);
          }
          await client.query(
            `INSERT INTO ${table} (${cols.join(', ')}) VALUES ${valueGroups.join(', ')} ON CONFLICT DO NOTHING`,
            flatValues,
          );
        }
        return rows.length;
      };

      const counts = {};
      counts.laws = await insertRows('laws', [
        'id', 'user_id', 'code', 'title', 'issuer', 'issue_date', 'effective_date', 'field', 'source', 'source_url',
        'status', 'summary', 'key_changes', 'summary_status', 'summary_updated_at', 'research_summary',
        'research_content', 'research_sources', 'content_status', 'content', 'impact_level', 'action_required',
        'affected_contract_types', 'affected_demo_contract_ids', 'impact_assessment', 'api_payload', 'created_at', 'updated_at',
      ], new Set(['key_changes', 'research_sources', 'affected_contract_types', 'affected_demo_contract_ids', 'api_payload']), { ownerMode: 'require-owner' });

      counts.contracts = await insertRows('contracts', [
        'id', 'user_id', 'title', 'partner', 'type', 'stage', 'start_date', 'end_date', 'content',
        'contract_value', 'currency', 'risk_level', 'summary', 'created_by', 'updated_by', 'created_at', 'updated_at',
      ], new Set(), { ownerMode: 'require-owner' });

      counts.contract_documents = await insertRows('contract_documents', [
        'id', 'contract_id', 'file_name', 'file_ext', 'mime_type', 'file_size', 'line_count', 'extracted_text', 'uploaded_by', 'created_at',
      ]);

      counts.contract_clauses = await insertRows('contract_clauses', [
        'contract_id', 'clause_number', 'clause_title', 'clause_content', 'start_line', 'end_line', 'risk_level', 'notes', 'created_at',
      ]);

      counts.contract_versions = await insertRows('contract_versions', [
        'id', 'contract_id', 'version_number', 'title', 'partner', 'type', 'stage', 'start_date', 'end_date', 'content', 'change_note', 'changed_by', 'created_at',
      ]);

      counts.contract_risk_reviews = await insertRows('contract_risk_reviews', [
        'id', 'contract_id', 'issues', 'summary', 'overall_risk', 'model_name', 'notes', 'reviewed_by', 'created_at', 'updated_at',
      ], new Set(['issues', 'summary']));

      counts.contract_law_impacts = await insertRows('contract_law_impacts', [
        'law_id', 'contract_id', 'risk_level', 'matched_clause', 'impact_assessment', 'action_required', 'addendum_sample', 'status', 'scanned_at',
      ]);

      if (Array.isArray(tables.compliance_criteria) && tables.compliance_criteria.length) {
        await insertRows('compliance_criteria', [
          'id', 'user_id', 'category_id', 'title', 'law_reference', 'importance', 'description', 'keywords', 'is_custom', 'created_at',
        ], new Set(['keywords']), { ownerMode: 'allow-null' });
      }

      counts.contract_compliance_checks = await insertRows('contract_compliance_checks', [
        'contract_id', 'criteria_id', 'category', 'title', 'status', 'evidence', 'law_reference', 'notes', 'created_at',
      ]);

      counts.contract_compliance_meta = await insertRows('contract_compliance_meta', [
        'contract_id', 'general_note', 'updated_by', 'updated_at',
      ]);

      counts.contract_obligations = await insertRows('contract_obligations', [
        'contract_id', 'type', 'title', 'due_date', 'responsible_party', 'responsible_party_name', 'amount', 'clause_ref', 'urgency', 'status', 'completed_at', 'notes', 'created_at',
      ]);

      counts.contract_alerts = await insertRows('contract_alerts', [
        'alert_id', 'user_id', 'contract_id', 'source', 'severity', 'title', 'description', 'financial_risk', 'legal_basis', 'recommendation', 'assigned_to', 'status', 'created_at',
      ], new Set(), { ownerMode: 'require-owner' });

      if (Array.isArray(tables.contract_templates) && tables.contract_templates.length) {
        await insertRows('contract_templates', [
          'id', 'user_id', 'name', 'contract_type', 'template_content', 'version', 'status', 'placeholders', 'required_fields', 'created_at',
        ], new Set(['placeholders', 'required_fields']), { ownerMode: 'allow-null' });
      }

      counts.contract_drafts = await insertRows('contract_drafts', [
        'id', 'user_id', 'template_id', 'contract_type', 'title', 'party_a', 'party_b', 'start_date', 'end_date', 'contract_value', 'currency', 'preview_content', 'input_data', 'status', 'created_by', 'created_at',
      ], new Set(['input_data']), { ownerMode: 'require-owner' });

      counts.contract_summaries = await insertRows('contract_summaries', [
        'id', 'user_id', 'contract_id', 'contract_type', 'summary', 'key_points', 'classification', 'tags', 'risk_level', 'model_name', 'created_by', 'created_at',
      ], new Set(['key_points', 'tags']), { ownerMode: 'require-owner' });

      counts.contract_comparisons = await insertRows('contract_comparisons', [
        'id', 'user_id', 'contract_id_v1', 'contract_id_v2', 'summary_changes', 'added_clauses', 'removed_clauses', 'modified_clauses', 'risk_impact', 'diff_stats', 'model_name', 'created_by', 'created_at',
      ], new Set(['added_clauses', 'removed_clauses', 'modified_clauses', 'diff_stats']), { ownerMode: 'require-owner' });

      const decRows = Array.isArray(tables.mandatory_declarations) ? tables.mandatory_declarations : [];
      const decIdMap = new Map();
      for (const r of decRows) {
        const { rows: insertedDec } = await client.query(
          `INSERT INTO mandatory_declarations (
             user_id, declaration_code, title, category, authority, frequency, period_label, declaration_year,
             due_date, responsible_department, legal_basis, estimated_penalty, required_documents,
             checklist_passed, status, submitted_at, submission_receipt, archived_at, archive_folder, notes, created_at, updated_at
           )
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14,$15,$16,$17,$18,$19,$20,$21,$22)
           ON CONFLICT (COALESCE(user_id, ''), declaration_code) DO NOTHING
           RETURNING id`,
          [
            resolveOwnerId(r.user_id), r.declaration_code, r.title, r.category || 'tax', r.authority, r.frequency || 'quarterly',
            r.period_label, r.declaration_year || 2026, r.due_date, r.responsible_department,
            r.legal_basis, r.estimated_penalty, JSON.stringify(r.required_documents ?? []),
            Boolean(r.checklist_passed), r.status || 'pending', r.submitted_at || null, r.submission_receipt || null,
            r.archived_at || null, r.archive_folder || null, r.notes || null,
            r.created_at || new Date().toISOString(), r.updated_at || new Date().toISOString(),
          ],
        );
        if (r.id != null && insertedDec[0]?.id) {
          decIdMap.set(r.id, insertedDec[0].id);
        }
      }
      counts.mandatory_declarations = decRows.length;

      const attRows = Array.isArray(tables.declaration_attachments) ? tables.declaration_attachments : [];
      let attInserted = 0;
      for (const a of attRows) {
        const mappedDecId = decIdMap.get(a.declaration_id);
        if (!mappedDecId) continue;
        await client.query(
          `INSERT INTO declaration_attachments (id, declaration_id, file_name, mime_type, file_size, content_text, uploaded_by, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           ON CONFLICT DO NOTHING`,
          [
            a.id, mappedDecId, a.file_name, a.mime_type || null, a.file_size || 0,
            a.content_text || null, a.uploaded_by || null, a.created_at || new Date().toISOString(),
          ],
        );
        attInserted++;
      }
      counts.declaration_attachments = attInserted;

      counts.workflow_runs = await insertRows('workflow_runs', [
        'id', 'user_id', 'workflow_code', 'trigger_source', 'status', 'input_summary', 'output_summary',
        'error_message', 'duration_ms', 'executed_by', 'started_at', 'finished_at',
      ], new Set(['input_summary', 'output_summary']), { ownerMode: 'require-owner' });

      counts.system_audit_logs = await insertRows('system_audit_logs', [
        'user_id', 'workflow_code', 'event_type', 'status', 'message', 'payload', 'created_at',
      ], new Set(['payload']), { ownerMode: 'require-owner' });

      await writeAuditLog(client, 'ADMIN', 'DATABASE_RESTORE', 'SUCCESS', 'Khôi phục dữ liệu từ bản sao lưu JSON', {
        restoredBy: req.user.username,
        counts,
      }, req.user.id);

      await client.query('COMMIT');
      res.json({ ok: true, restoredCounts: counts });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }));

  return router;
}

module.exports = {
  attachAuth,
  requireAuth,
  requireRole,
  getScopeUserId,
  createAuthRouter,
};
