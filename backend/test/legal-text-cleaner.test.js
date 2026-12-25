const test = require('node:test');
const assert = require('node:assert/strict');
const { cleanLegalText, cleanExtractedLegalText, stripHtmlAndDecode } = require('../src/legalTextCleaner');

test('cleanLegalText strips Skip to main content and ministry header while keeping articles', () => {
  const dirty = [
    'Skip to main content',
    'BỘ TƯ PHÁP',
    'Đăng nhập',
    'Điều 1. Phạm vi điều chỉnh',
    'Nghị định này quy định chi tiết về giao kết và thực hiện hợp đồng điện tử.',
  ].join('\n');

  const cleaned = cleanLegalText(dirty);
  assert.doesNotMatch(cleaned, /Skip to main content/i);
  assert.doesNotMatch(cleaned, /^BỘ TƯ PHÁP$/m);
  assert.doesNotMatch(cleaned, /Đăng nhập/i);
  assert.match(cleaned, /Điều 1\. Phạm vi điều chỉnh/);
});

test('cleanExtractedLegalText preserves short manual prose without Điều N when headers are stripped', () => {
  const manualWithNoise = [
    'Skip to main content',
    'BỘ TƯ PHÁP',
    'Đăng nhập',
    'Luật Giao dịch điện tử 2023 quy định về chữ ký số, thông điệp dữ liệu và giao kết hợp đồng điện tử giữa các doanh nghiệp.',
  ].join('\n');

  const cleaned = cleanExtractedLegalText(manualWithNoise, { preserveManualProse: true });
  assert.doesNotMatch(cleaned, /Skip to main content/i);
  assert.doesNotMatch(cleaned, /^BỘ TƯ PHÁP$/m);
  assert.match(cleaned, /Luật Giao dịch điện tử 2023/);

  // Substantive legal prose without preserveManualProse is also retained cleanly
  const autoCleaned = cleanExtractedLegalText(manualWithNoise);
  assert.match(autoCleaned, /Luật Giao dịch điện tử 2023/);
});

test('cleanExtractedLegalText wipes pure portal navigation noise pages', () => {
  const pureNoise = [
    'Trang chủ | Giới thiệu | Đăng nhập',
    'Image 3: BỘ CÔNG THƯƠNG',
    'Bản quyền thuộc về Cổng thông tin điện tử',
    'Tải về · Chia sẻ lên Facebook',
  ].join('\n');

  assert.equal(cleanExtractedLegalText(pureNoise), '');
});

test('stripHtmlAndDecode removes scripts/tags and decodes double-encoded entities', () => {
  const html = '<script>alert(1)</script><p>Điều 5 &amp;nbsp; Bảo vệ&nbsp;dữ liệu</p>';
  const stripped = stripHtmlAndDecode(html);
  assert.doesNotMatch(stripped, /alert\(1\)|<p>|<\/p>/i);
  assert.match(stripped, /Điều 5/);
  assert.match(stripped, /Bảo vệ dữ liệu/);
});
