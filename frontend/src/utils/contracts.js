export const todayVN = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());

export function statusOf(c, today = todayVN()) {
  if (c.stage === 'draft') return { label: 'Bản nháp', tone: 'neutral' };
  if (!c.end) return { label: 'Chưa xác định hạn', tone: 'neutral' };
  const days = Math.round((Date.parse(c.end) - Date.parse(today)) / 86400000);
  if (days < 0) return { label: 'Đã hết hạn', tone: 'danger' };
  if (c.start && c.start > today) return { label: 'Chưa hiệu lực', tone: 'neutral' };
  return days <= 30 ? { label: `Còn ${days} ngày`, tone: 'warning' } : { label: 'Còn hiệu lực', tone: 'success' };
}

export function dateLabel(d) {
  if (!d) return 'Chưa xác định';
  const isoDay = String(d).slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoDay)) {
    return isoDay.split('-').reverse().join('/');
  }
  return String(d);
}

export function dateTimeLabel(val) {
  if (!val) return 'Chưa cập nhật';
  const raw = String(val).trim();
  const normalized = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$/.test(raw) && !raw.endsWith('Z')
    ? raw.replace(' ', 'T')
    : raw;
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) return raw;
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(parsed);
}

export function stageLabel(stage) {
  const map = {
    draft: 'Bản nháp',
    in_progress: 'Đang xử lý',
    pending_review: 'Chờ duyệt',
    signed: 'Đã ký',
    archived: 'Lưu trữ',
    terminated: 'Đã chấm dứt',
  };
  return map[String(stage || '').toLowerCase()] || stage || 'Bản nháp';
}

export function riskLabel(level) {
  const map = {
    CRITICAL: 'Khẩn cấp',
    HIGH: 'Cao',
    MEDIUM: 'Trung bình',
    LOW: 'Thấp',
  };
  return map[String(level || '').toUpperCase()] || 'Thấp';
}

export function riskTone(level) {
  const key = String(level || '').toUpperCase();
  if (key === 'HIGH' || key === 'CRITICAL') return 'danger';
  if (key === 'MEDIUM') return 'warning';
  if (key === 'LOW') return 'success';
  return 'neutral';
}

export function complianceStatusLabel(status) {
  const map = {
    pass: 'Đạt',
    warning: 'Cần lưu ý',
    fail: 'Không đạt',
    pending: 'Chưa kiểm tra',
  };
  return map[String(status || '').toLowerCase()] || status || 'Chưa kiểm tra';
}

export function complianceStatusTone(status) {
  const key = String(status || '').toLowerCase();
  if (key === 'pass') return 'success';
  if (key === 'warning') return 'warning';
  if (key === 'fail') return 'danger';
  return 'neutral';
}

export function issueCategoryLabel(category) {
  const map = {
    inconsistency: 'Mâu thuẫn nội dung',
    commercial_risk: 'Rủi ro thương mại',
    verification: 'Cần xác minh',
  };
  return map[String(category || '').toLowerCase()] || category || 'Lưu ý';
}

export function shortRefCode(id) {
  const s = String(id || '').trim();
  if (!s) return '';
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(s)) {
    return `#${s.slice(0, 8).toUpperCase()}`;
  }
  return s;
}

export function friendlyReviewSource(reviewer) {
  const r = String(reviewer || '').trim();
  if (!r || /^(n8n-engine|system|ai)$/i.test(r)) return 'Trợ lý phân tích AI';
  return r;
}
