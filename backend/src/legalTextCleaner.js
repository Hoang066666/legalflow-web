/**
 * Shared cleaner for law content scraped from official portals (WF07).
 *
 * The scraper can return whole HTML/markdown portal pages: navigation menus,
 * metadata tables, related-document lists, footer boilerplate, etc.  This
 * module strips that noise while keeping genuine legal text untouched (in
 * particular, short clean previews stored by older WF07 versions).
 */

const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  laquo: '«',
  raquo: '»',
  copy: '©',
  reg: '®',
  trade: '™',
  bull: '•',
  middot: '·',
  times: '×',
  divide: '÷',
  deg: '°',
  plusmn: '±',
  frac12: '½',
  frac14: '¼',
  frac34: '¾',
  shy: '',
};

const BLOCK_TAGS = new Set([
  'address', 'article', 'aside', 'blockquote', 'br', 'caption', 'dd', 'div',
  'dl', 'dt', 'fieldset', 'figcaption', 'figure', 'footer', 'form', 'h1', 'h2',
  'h3', 'h4', 'h5', 'h6', 'header', 'hr', 'li', 'main', 'nav', 'ol', 'p', 'pre',
  'section', 'table', 'tbody', 'td', 'tfoot', 'th', 'thead', 'tr', 'ul',
]);

function decodeHtmlEntities(value) {
  return String(value || '').replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]+);/gi, (match, entity) => {
    const lower = entity.toLowerCase();
    if (lower.startsWith('#x')) {
      const codePoint = Number.parseInt(lower.slice(2), 16);
      return Number.isFinite(codePoint) && codePoint > 0 && codePoint <= 0x10ffff
        ? String.fromCodePoint(codePoint)
        : match;
    }
    if (lower.startsWith('#')) {
      const codePoint = Number.parseInt(lower.slice(1), 10);
      return Number.isFinite(codePoint) && codePoint > 0 && codePoint <= 0x10ffff
        ? String.fromCodePoint(codePoint)
        : match;
    }
    if (Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, lower)) {
      return NAMED_ENTITIES[lower];
    }
    return match;
  });
}

function normalizeWhitespaceLines(value) {
  return String(value || '')
    .replace(/^\ufeff/, '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/\u00a0/g, ' ').replace(/[ \t\f\v]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function stripHtmlAndDecode(input) {
  let text = String(input ?? '').replace(/^\ufeff/, '');
  if (!text.trim()) return '';
  text = text.replace(/<!--[\s\S]*?-->/g, ' ');
  text = text.replace(/<(script|style|noscript|svg|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ');
  text = text.replace(/<br\s*\/?>/gi, '\n');
  text = text.replace(/<\/?([a-z][a-z0-9:-]*)\b([^>]*)>/gi, (match, rawTag) => {
    const tag = String(rawTag || '').toLowerCase();
    if (BLOCK_TAGS.has(tag)) return '\n';
    return ' ';
  });
  text = decodeHtmlEntities(text);
  // Decode twice for double-encoded portals (e.g. &amp;nbsp;).
  if (/&[a-z#]/i.test(text)) text = decodeHtmlEntities(text);
  return normalizeWhitespaceLines(text);
}

const PORTAL_DIRTY_PATTERNS = [
  /trang\s*chủ/i,
  /\bgiới\s*thiệu\b/i,
  /\bđăng\s*nhập\b/i,
  /\bđăng\s*ký\b/i,
  /cổng\s*thông\s*tin\s*điện\s*tử/i,
  /bản\s*quyền\s*thuộc\s*về/i,
  /lượt\s*xem/i,
  /chia\s*sẻ\s*lên/i,
  /công\s*báo\s*điện\s*tử/i,
  /\bmục\s*lục\b/i,
  /\blược\s*đồ\b/i,
  /\bthuộc\s*tính\b/i,
  /!\[[^\]]*\]\([^)]*\)/,
  /\bImage\s+\d+\s*:/i,
  /\bImage\s+\d+\b/i,
  /https?:\/\//i,
  /^\s*NGUỒN\s*:/im,
  /^\s*URL\s*:/im,
  /\|\s*---+\s*\|/,
  /(?:^|\n)\s*\|?\s*---+\s*\|/,
  /đã sao chép thành công/i,
  /văn\s*bản\s*liên quan/i,
  /sơ\s*đồ\s*văn\s*bản/i,
  /\bvăn\s*bản\s*khác\b/i,
  /hãy\s*nhập\s*email/i,
  /gửi\s*thông\s*tin\s*góp\s*ý/i,
  /văn\s*phòng\s*chính\s*phủ\s*xuất\s*bản/i,
  /cục\s*thông\s*tin\s*và\s*truyền\s*thông/i,
  /menu\s*đóng/i,
  /skip\s*to\s*(?:main\s*)?content/i,
  /\bcaptcha\b/i,
  /\blược\s*đồ\s*thuộc\s*tính\b/i,
  /\bthông\s*tin\s*của\s*bạn\b/i,
  /\bxem\s*thêm\s*bình\s*luận\b/i,
  /(?:^|\n)\s*(?:\|\s*)?(?:số\s*ký\s*hiệu|ngày\s*ban\s*hành|ngày\s*(?:có\s*)?hiệu\s*lực|loại\s*văn\s*bản|cơ\s*quan\s*ban\s*hành|người\s*ký|trích\s*yếu|tài\s*liệu\s*đính\s*kèm|tình\s*trạng)\s*\|/i,
];

const METADATA_LINE_PATTERNS = [
  /^(?:\|\s*)?(?:số\s*ký\s*hiệu|số,\s*ký\s*hiệu|ngày\s*ban\s*hành|ngày\s*(?:có\s*)?hiệu\s*lực|ngày\s*hết\s*hiệu\s*lực|loại\s*văn\s*bản|cơ\s*quan\s*ban\s*hành|người\s*ký|trích\s*yếu|tài\s*liệu\s*đính\s*kèm|tình\s*trạng|công\s*báo|lĩnh\s*vực|chuyên\s*đề|cơ\s*quan)\b\s*[:|]/i,
  /^nguồn\s*:/i,
  /^url\s*:/i,
  /^https?:\/\/\S+$/i,
  /^image\s*\d+\s*:?/i,
  /^\[?\s*image\s*\d+\b/i,
  /^đã\s*sao\s*chép\s*thành\s*công[.!]?$/i,
];

const BOILERPLATE_LINE_PATTERNS = [
  /^cơ\s*sở\s*dữ\s*liệu\s*quốc\s*gia\s*về\s*pháp\s*luật$/i,
  /^đơn\s*vị\s*chủ\s*quản\s*:?$/i,
  /^điện\s*thoại\s*:/i,
  /^fax\s*:/i,
  /^địa\s*chỉ\s*:/i,
  /^số\s*60\s*trần\s*phú\b/i,
  /^in\s*bài\s*viết$/i,
  /^các\s*bài\s*viết\s*khác$/i,
  /^trang\s*chủ$/i,
  /^giới\s*thiệu$/i,
  /^tin\s*tức(?:\s*[-–]\s*sự\s*kiện)?$/i,
  /^hỏi\s*đáp(?:\s*pháp\s*luật)?$/i,
  /^liên\s*hệ(?:\s*với\s*chúng\s*tôi)?$/i,
  /^tìm\s*kiếm(?:\s*nâng\s*cao|\s*văn\s*bản)?$/i,
  /^đăng\s*nhập(?:\s*tài\s*khoản)?$/i,
  /^đăng\s*ký(?:\s*tài\s*khoản)?$/i,
  /^chia\s*sẻ(?:\s*lên|\s*qua)?\s*(?:facebook|zalo|twitter|linkedin|email)?$/i,
  /^(?:facebook|zalo|twitter|youtube|rss)$/i,
  /^danh\s*sách\s*các\s*bộ(?:\s*,\s*cơ\s*quan\s*ngang\s*bộ)?$/i,
  /^cổng\s*thông\s*tin\s*điện\s*tử\b/i,
  /^cơ\s*quan\s*ban\s*hành\s*:?$/i,
  /^(?:văn\s*bản\s*liên\s*quan|văn\s*bản\s*hết\s*hiệu\s*lực|văn\s*bản\s*cùng\s*loại|tài\s*liệu\s*đính\s*kèm)$/i,
  /^(?:tải\s*về|tải\s*file\s*đính\s*kèm|tiếng\s*việt|english|xem\s*nhanh|thu\s*gọn|mở\s*rộng|lưu\s*văn\s*bản|theo\s*dõi\s*văn\s*bản)$/i,
  /^(?:hỗ\s*trợ\s*trực\s*tuyến|bản\s*quyền\s*thuộc\s*về|ghi\s*rõ\s*nguồn|văn\s*phòng\s*chính\s*phủ)$/i,
  /^\[?(?:trang\s*chủ|công\s*báo|văn\s*bản|tin\s*tức|liên\s*hệ|đăng\s*nhập|chia\s*sẻ)\]?(?:\([^)]*\))?(?:\s*[\|•»›-]+\s*\[?(?:trang\s*chủ|công\s*báo|văn\s*bản|tin\s*tức|liên\s*hệ|đăng\s*nhập|chia\s*sẻ)\]?(?:\([^)]*\))?)+$/i,
  /^(?:xem\s*cỡ\s*chữ|đọc\s*bài\s*viết|in\s*trang|cỡ\s*chữ|tin\s*tức\s*liên\s*quan|thông\s*báo|liên\s*kết\s*website|cùng\s*chuyên\s*mục)/i,
  /^(?:bình\s*luận|xem\s*thêm\s*bình\s*luận|gửi\s*bình\s*luận|hủy\s*gửi\s*bình\s*luận)$/i,
  /^hãy\s*nhập\s*email$/i,
  /^mã\s*xác\s*nhận\s*:?$/i,
  /^captcha$/i,
  /^vcp$/i,
  /^văn\s*phòng\s*chính\s*phủ\s*xuất\s*bản$/i,
  /^cục\s*thông\s*tin\s*và\s*truyền\s*thông\s*chính\s*phủ$/i,
  /^cục\s*trưởng\s*:/i,
  /^địa\s*chỉ\s*:/i,
  /^email\s*:/i,
  /^giới\s*thiệu$/i,
  /^công\s*báo\s*điện\s*tử(?:\s*thư\s*điện\s*tử)?$/i,
  /^công\s*vụ\s*chính\s*phủ/i,
  /^trang\s*chủ$/i,
  /^văn\s*bản$/i,
  /^menu$/i,
  /^menu\s*đóng$/i,
  /^skip\s*to\s*(?:main\s*)?content$/i,
  /^(?:bộ\s*tư\s*pháp|bộ\s*công\s*thương|bộ\s*tài\s*chính|bộ\s*nội\s*vụ|bộ\s*xây\s*dựng|bộ\s*giao\s*thông\s*vận\s*tải|bộ\s*thông\s*tin\s*và\s*truyền\s*thông|bộ\s*lao\s*động(?:\s*-\s*thương\s*binh\s*và\s*xã\s*hội)?)$/i,
  /^văn\s*bản\s*đăng\s*công\s*báo$/i,
  /^văn\s*bản\s*chỉ\s*đạo\s*điều\s*hành$/i,
  /^ghi\s*rõ\s*nguồn\b/i,
  /^lược\s*đồ$/i,
  /^thuộc\s*tính$/i,
  /^sơ\s*đồ\s*văn\s*bản$/i,
  /^văn\s*bản\s*ban\s*hành\s*được\s*đăng\s*công\s*báo$/i,
  /^xem\s*thêm$/i,
  /^tất\s*cả(?:\s|$)/i,
  /^lỗi?\s*chính\s*tả$/i,
  /^tìm\s*kiếm$/i,
  /^tóm\s*tắt$/i,
];

const NAV_KEYWORDS_RE = /(?:trang\s*chủ|giới\s*thiệu|tin\s*tức|liên\s*hệ|hỏi\s*đáp|sơ\s*đồ|đăng\s*nhập|đăng\s*ký|tìm\s*kiếm|văn\s*bản\s*mới|văn\s*bản\s*liên\s*quan|công\s*báo|bản\s*quyền|lượt\s*xem|tải\s*về|in\s*trang|chia\s*sẻ|quay\s*lại|skip\s*to\s*(?:main\s*)?content|cổng\s*thông\s*tin|bộ\s*công\s*thương|bộ\s*tư\s*pháp|bộ\s*tài\s*chính|bộ\s*nội\s*vụ|bộ\s*lao\s*động|bộ\s*thông\s*tin|chính\s*sách\s*bảo\s*mật|điều\s*khoản\s*sử\s*dụng|cookie|rss)/gi;

const LEGAL_KEEP_RE = /(?:^\s*(?:điều|khoản|chương|mục|phần|luật|nghị\s*định|thông\s*tư|quyết\s*định|nghị\s*quyết|chỉ\s*thị)\b|\d+\/\d{4}\/[A-ZĐ-]+|có\s+hiệu\s+lực|ban\s+hành\s+kèm|quy\s+định\s+(?:về|chi\s+tiết)|phạm\s+vi\s+điều\s+chỉnh)/i;

const LEGAL_BODY_RE = /(?:^|\n)\s*(?:\|\s*)?(?:Điều\s+\d+[a-z]?\b|Chương\s+(?:[IVXLCDM]+|\d+)\b)/i;

function looksLikePortalLine(line) {
  const s = String(line || '').trim();
  if (!s) return true;
  if (/^[\s|:\-–—=*_•·.]+$/.test(s)) return true;
  if (METADATA_LINE_PATTERNS.some((re) => re.test(s))) return true;
  if (BOILERPLATE_LINE_PATTERNS.some((re) => re.test(s))) return true;
  if (/^(?:!\[[^\]]*\]\([^)]*\)|\[[^\]]*\]\(https?:\/\/[^)]*\))$/.test(s)) return true;
  if (/^https?:\/\/\S+$/i.test(s)) return true;

  const navHits = (s.match(NAV_KEYWORDS_RE) || []).length;
  if (navHits >= 2 && s.length < 260 && !LEGAL_KEEP_RE.test(s)) return true;
  if (navHits >= 1 && s.length <= 110 && !LEGAL_KEEP_RE.test(s) && !/[.;].{15,}/.test(s)) {
    // Short nav labels are noise unless they are clearly a legal citation/meta header.
    if (/(?:trang\s*chủ|giới\s*thiệu|đăng\s*nhập|đăng\s*ký|liên\s*hệ|tin\s*tức|tìm\s*kiếm|lượt\s*xem|tải\s*về|in\s*trang|chia\s*sẻ|bản\s*quyền|menu|rss|cookie)/i.test(s)) {
      return true;
    }
  }
  return false;
}

function isDirtyLegalText(rawInput, strippedText = '') {
  const raw = String(rawInput ?? '');
  const stripped = String(strippedText ?? '');
  const haystack = `${raw}\n${stripped}`;
  return PORTAL_DIRTY_PATTERNS.some((re) => re.test(haystack));
}

function findLegalHeaderPosition(lines) {
  const headerRe = /CỘNG\s+HÒA\s+XÃ\s+HỘI\s+CHỦ\s+NGHĨA\s+VIỆT\s+NAM/i;
  for (let i = 0; i < lines.length; i += 1) {
    const match = headerRe.exec(lines[i]);
    if (match) return { lineIndex: i, charIndex: match.index };
  }
  // Fallback for unaccented scraped pages.
  const asciiHeaderRe = /CONG\s+HOA\s+XA\s+HOI\s+CHU\s+NGHIA\s+VIET\s+NAM/i;
  for (let i = 0; i < lines.length; i += 1) {
    const match = asciiHeaderRe.exec(lines[i]);
    if (match) return { lineIndex: i, charIndex: match.index };
  }
  return null;
}

function stripTablePipes(line) {
  let out = String(line || '').trim();
  if (out.includes('|')) {
    out = out
      .replace(/^\s*\|\s*/, '')
      .replace(/\s*\|\s*$/, '')
      .replace(/\s*\|\s*/g, ' | ')
      .trim();
  }
  return out;
}

function hasLegalBody(text) {
  const value = String(text || '');
  if (!value.trim()) return false;
  if (LEGAL_BODY_RE.test(value)) return true;
  const lines = value.split('\n').map((line) => line.trim());
  const hasCanCu = lines.some((line) => /^(?:\|\s*)?Căn\s*cứ\b/.test(line));
  if (!hasCanCu) return false;
  return lines.some((line) => /^(?:\|\s*)?(?:QUYẾT\s*ĐỊNH|NGHỊ\s*ĐỊNH|THÔNG\s*TƯ|LUẬT|NGHỊ\s*QUYẾT|CHỈ\s*THỊ|PHÁP\s*LỆNH)\b/.test(line));
}

function cleanLines(lines, { filterPortalNoise }) {
  const cleaned = [];
  const seen = new Set();
  let removed = 0;

  for (const rawLine of lines) {
    let line = stripTablePipes(String(rawLine || ''));
    line = line
      .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/\bImage\s+\d+\s*:?\s*/gi, ' ')
      .replace(/[ \t\f\v]+/g, ' ')
      .trim();
    if (!line) {
      removed += 1;
      continue;
    }
    if (filterPortalNoise && looksLikePortalLine(line)) {
      removed += 1;
      continue;
    }
    const dedupKey = line.toLocaleLowerCase('vi');
    if (seen.has(dedupKey)) {
      removed += 1;
      continue;
    }
    seen.add(dedupKey);
    cleaned.push(line);
  }
  return { lines: cleaned, removedNoiseLines: removed };
}

function hasSubstantiveLegalProse(text, lines = []) {
  const value = String(text || '').trim();
  if (value.length < 70) return false;
  const substantiveLines = lines.filter((line) => line.length >= 40 && !looksLikePortalLine(line));
  if (!substantiveLines.length) return false;
  return /(?:quy\s+định|luật\s+|nghị\s+định|thông\s+tư|quyết\s+định|nghĩa\s+vụ|trách\s+nhiệm|doanh\s+nghiệp|hợp\s+đồng|dữ\s+liệu|thuế|lao\s+động|mức\s+phạt|bảo\s+vệ|hiệu\s+lực)/i.test(value);
}

function analyzeLegalText(input, options = {}) {
  const raw = String(input ?? '');
  const preserveManualProse = Boolean(options?.preserveManualProse);
  if (!raw.trim()) {
    return {
      text: '',
      dirty: false,
      strippedHtml: false,
      hasLegalBody: false,
      movedToLegalStart: false,
      removedNoiseLines: 0,
    };
  }

  const wasHtml = /<\/?[a-z][^>]*>/i.test(raw);
  const stripped = wasHtml ? stripHtmlAndDecode(raw) : normalizeWhitespaceLines(raw);
  const dirty = isDirtyLegalText(raw, stripped);

  if (!dirty) {
    // Preserve clean input byte-for-byte apart from BOM/CRLF normalization when
    // no HTML or portal noise is present (short previews stored by WF07).
    if (!wasHtml) {
      return {
        text: raw.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n').trim(),
        dirty: false,
        strippedHtml: false,
        hasLegalBody: hasLegalBody(raw),
        movedToLegalStart: false,
        removedNoiseLines: 0,
      };
    }
    const { lines, removedNoiseLines } = cleanLines(stripped.split('\n'), { filterPortalNoise: false });
    return {
      text: lines.join('\n').trim(),
      dirty: false,
      strippedHtml: true,
      hasLegalBody: hasLegalBody(lines.join('\n')),
      movedToLegalStart: false,
      removedNoiseLines,
    };
  }

  let lines = stripped.split('\n').map((line) => line.trim());
  let movedToLegalStart = false;
  const headerPos = findLegalHeaderPosition(lines);
  if (headerPos) {
    lines = [
      lines[headerPos.lineIndex].slice(headerPos.charIndex),
      ...lines.slice(headerPos.lineIndex + 1),
    ];
    movedToLegalStart = true;
  }

  const { lines: cleanedLines, removedNoiseLines } = cleanLines(lines, { filterPortalNoise: true });
  const cleanedText = cleanedLines.join('\n').trim();
  const legalBody = hasLegalBody(cleanedText)
    || (preserveManualProse && cleanedText.length >= 30)
    || hasSubstantiveLegalProse(cleanedText, cleanedLines);

  if (!legalBody) {
    // Pure portal/metadata pages: keep empty so WF08/WF09 do not summarize menu text.
    return {
      text: '',
      dirty: true,
      strippedHtml: wasHtml,
      hasLegalBody: false,
      movedToLegalStart,
      removedNoiseLines: Math.max(removedNoiseLines, cleanedLines.length),
    };
  }

  return {
    text: cleanedText,
    dirty: true,
    strippedHtml: wasHtml,
    hasLegalBody: true,
    movedToLegalStart,
    removedNoiseLines,
  };
}

function cleanLegalText(input, options = {}) {
  return analyzeLegalText(input, options).text;
}

function cleanExtractedLegalText(input, options = {}) {
  return analyzeLegalText(input, options).text;
}

module.exports = {
  stripHtmlAndDecode,
  cleanLegalText,
  cleanExtractedLegalText,
  analyzeLegalText,
  isDirtyLegalText,
  hasLegalBody,
};
