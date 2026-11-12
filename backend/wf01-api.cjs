const express = require('express');
const { Pool } = require('pg');
const { randomUUID } = require('node:crypto');

const app = express();
const db = new Pool({ connectionTimeoutMillis: 3000 });

app.use(express.json({ limit: '12mb' }));

app.post('/api/contracts', async (req, res, next) => {
  const { title, partner, type, content } = req.body ?? {};
  const fields = [[title, 255], [partner, 255], [type, 100]];

  if (
    fields.some(([value, max]) =>
      typeof value !== 'string' ||
      !value.trim() ||
      value.includes('\0') ||
      Array.from(value.trim()).length > max
    ) ||
    typeof content !== 'string' ||
    !content.trim() ||
    content.includes('\0') ||
    Buffer.byteLength(content, 'utf8') > 10 * 1024 * 1024
  ) {
    return res.status(400).json({
      error: 'Tiêu đề, đối tác, loại hợp đồng hoặc nội dung không hợp lệ.'
    });
  }

  try {
    const id = randomUUID();
    await db.query(
      `INSERT INTO public.contracts (id, title, partner, type, content)
       VALUES ($1, $2, $3, $4, $5)`,
      [id, title.trim(), partner.trim(), type.trim(), content]
    );
    res.status(201).json({ id });
  } catch (err) {
    next(err);
  }
});

app.get('/api/contracts/:id', async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT id, title, partner, type, content
       FROM public.contracts WHERE id = $1`,
      [req.params.id]
    );

    if (!rows.length) {
      return res.status(404).json({ error: 'Không tìm thấy hợp đồng.' });
    }

    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'JSON không hợp lệ.' });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Dữ liệu gửi lên quá lớn.' });
  }
  console.error('WF01:', err.code || err.name);
  res.status(500).json({ error: 'Không thể xử lý yêu cầu.' });
});

app.listen(3001, '127.0.0.1', () => {
  console.log('WF01 API: http://127.0.0.1:3001');
});