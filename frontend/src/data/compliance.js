// Dữ liệu và logic cho WF10: Kiểm tra checklist tuân thủ theo các tiêu chí đã xác định
// Phụ trách: Thành viên 4 · Quản lý tuân thủ

export const complianceCategories = [
  { id: 'authority', name: 'Chủ thể & Thẩm quyền', desc: 'Tư cách pháp nhân, người đại diện và thẩm quyền ký kết' },
  { id: 'scope', name: 'Đối tượng & Phạm vi', desc: 'Mô tả công việc, sản phẩm và tiêu chuẩn nghiệm thu' },
  { id: 'finance', name: 'Giá trị & Thanh toán', desc: 'Tiền tệ, tiến độ, hóa đơn và điều kiện thanh toán' },
  { id: 'penalty', name: 'Phạt & Bồi thường', desc: 'Mức phạt vi phạm (trần 8%) và nghĩa vụ bồi thường thiệt hại' },
  { id: 'confidentiality', name: 'Bảo mật & SHTT', desc: 'Bảo mật thông tin, bí mật kinh doanh và quyền sở hữu trí tuệ' },
  { id: 'dispute', name: 'Tranh chấp & Chấm dứt', desc: 'Bất khả kháng, cơ quan tài phán và điều kiện chấm dứt hợp đồng' }
];

export const defaultCriteria = [
  {
    id: 'C01',
    categoryId: 'authority',
    title: 'Tư cách pháp lý và thông tin doanh nghiệp',
    lawReference: 'Điều 74, 92 Bộ luật Dân sự 2015',
    importance: 'Bắt buộc',
    keywords: ['đăng ký kinh doanh', 'mã số thuế', 'mst', 'địa chỉ trụ sở', 'đại diện'],
    description: 'Tên công ty, mã số thuế và địa chỉ trụ sở phải khớp với Giấy chứng nhận đăng ký doanh nghiệp.'
  },
  {
    id: 'C02',
    categoryId: 'authority',
    title: 'Thẩm quyền của người ký hợp đồng',
    lawReference: 'Điều 137, 138, 142 Bộ luật Dân sự 2015',
    importance: 'Bắt buộc',
    keywords: ['đại diện theo pháp luật', 'giấy ủy quyền', 'ủy quyền số', 'tổng giám đốc', 'giám đốc'],
    description: 'Người ký phải là Đại diện theo pháp luật hoặc có Văn bản ủy quyền hợp lệ còn hiệu lực.'
  },
  {
    id: 'C03',
    categoryId: 'scope',
    title: 'Phạm vi công việc và sản phẩm bàn giao rõ ràng',
    lawReference: 'Điều 513, 514 Bộ luật Dân sự 2015',
    importance: 'Bắt buộc',
    keywords: ['phạm vi', 'mô tả công việc', 'dịch vụ', 'bàn giao', 'sản phẩm'],
    description: 'Phạm vi công việc và kết quả chuyển giao phải được định nghĩa rõ ràng, có tiêu chí đo lường.'
  },
  {
    id: 'C04',
    categoryId: 'scope',
    title: 'Quy trình và tiêu chuẩn nghiệm thu công việc',
    lawReference: 'Điều 517 Bộ luật Dân sự 2015',
    importance: 'Quan trọng',
    keywords: ['nghiệm thu', 'biên bản nghiệm thu', 'đạt yêu cầu', 'thời hạn nghiệm thu'],
    description: 'Quy định rõ thời hạn phản hồi sau khi bàn giao và cơ chế xử lý khi bên nhận chậm nghiệm thu.'
  },
  {
    id: 'C05',
    categoryId: 'finance',
    title: 'Đơn vị tiền tệ thanh toán hợp lệ (VNĐ)',
    lawReference: 'Điều 22 Pháp lệnh Ngoại hối & Thông tư 32/2013/TT-NHNN',
    importance: 'Bắt buộc',
    keywords: ['vnđ', 'vnd', 'đồng việt nam', 'việt nam đồng'],
    description: 'Hợp đồng giữa các pháp nhân tại Việt Nam phải thanh toán và ghi giá bằng Đồng Việt Nam (VNĐ).'
  },
  {
    id: 'C06',
    categoryId: 'finance',
    title: 'Tiến độ thanh toán và hóa đơn GTGT',
    lawReference: 'Nghị định 123/2020/NĐ-CP về hóa đơn chứng từ',
    importance: 'Quan trọng',
    keywords: ['đợt thanh toán', 'hóa đơn', 'gtgt', 'vat', 'chuyển khoản', 'tài khoản ngân hàng'],
    description: 'Quy định cụ thể các đợt thanh toán, thời hạn chuyển tiền và thời điểm xuất hóa đơn GTGT.'
  },
  {
    id: 'C07',
    categoryId: 'penalty',
    title: 'Mức phạt vi phạm không vượt quá trần luật định (8%)',
    lawReference: 'Điều 301 Luật Thương mại 2005',
    importance: 'Bắt buộc',
    keywords: ['phạt vi phạm', 'phạt hợp đồng', 'mức phạt', '8%'],
    description: 'Trong quan hệ thương mại, tổng mức phạt vi phạm không được vượt quá 8% giá trị phần nghĩa vụ bị vi phạm.'
  },
  {
    id: 'C08',
    categoryId: 'penalty',
    title: 'Điều khoản bồi thường thiệt hại thực tế phát sinh',
    lawReference: 'Điều 302, 303 Luật Thương mại 2005',
    importance: 'Bắt buộc',
    keywords: ['bồi thường', 'thiệt hại thực tế', 'tổn thất', 'chứng minh thiệt hại'],
    description: 'Bên yêu cầu bồi thường phải chứng minh tổn thất, mức độ thiệt hại thực tế và trực tiếp.'
  },
  {
    id: 'C09',
    categoryId: 'confidentiality',
    title: 'Bảo mật thông tin và bí mật kinh doanh (NDA)',
    lawReference: 'Điều 387 Bộ luật Dân sự & Luật Sở hữu trí tuệ',
    importance: 'Quan trọng',
    keywords: ['bảo mật', 'bí mật kinh doanh', 'tiết lộ thông tin', 'thông tin mật'],
    description: 'Quy định trách nhiệm giữ bí mật thông tin tài chính, kỹ thuật kể cả sau khi hợp đồng chấm dứt.'
  },
  {
    id: 'C10',
    categoryId: 'confidentiality',
    title: 'Quyền sở hữu trí tuệ đối với sản phẩm tạo ra',
    lawReference: 'Điều 37, 38 Luật Sở hữu trí tuệ 2005 (sửa đổi 2022)',
    importance: 'Quan trọng',
    keywords: ['sở hữu trí tuệ', 'bản quyền', 'quyền tác giả', 'chuyển giao quyền sở hữu'],
    description: 'Xác định rõ quyền sở hữu trí tuệ đối với các phần mềm, tài liệu, thiết kế tạo ra trong dự án.'
  },
  {
    id: 'C11',
    categoryId: 'dispute',
    title: 'Sự kiện bất khả kháng và thủ tục thông báo',
    lawReference: 'Điều 156 Bộ luật Dân sự & Điều 294 Luật Thương mại',
    importance: 'Quan trọng',
    keywords: ['bất khả kháng', 'thiên tai', 'dịch bệnh', 'chiến tranh', 'thông báo bằng văn bản'],
    description: 'Định nghĩa sự kiện khách quan bất khả kháng và thời hạn thông báo để được xem xét miễn trách.'
  },
  {
    id: 'C12',
    categoryId: 'dispute',
    title: 'Cơ chế giải quyết tranh chấp hợp pháp',
    lawReference: 'Luật Trọng tài thương mại 2010 & Bộ luật Tố tụng Dân sự',
    importance: 'Bắt buộc',
    keywords: ['tranh chấp', 'thương lượng', 'hòa giải', 'trọng tài', 'tòa án', 'viac'],
    description: 'Thỏa thuận ưu tiên thương lượng, hòa giải trước khi đưa ra Trọng tài thương mại (VIAC) hoặc Tòa án thẩm quyền.'
  }
];

// Dữ liệu đánh giá mẫu lưu theo contractId để chạy thử nghiệm giao diện
const evaluationHD1 = {
  checkedAt: '2026-11-03 14:30',
  auditor: 'Chuyên viên Pháp chế & Tuân thủ',
  note: 'Hợp đồng đáp ứng cơ bản chuẩn pháp lý. Cần lưu ý điều chỉnh mức phạt vi phạm để tránh vượt trần 8% Luật Thương mại.',
  results: {
    C01: { status: 'pass', evidence: 'Thông tin bên A và bên B đầy đủ mã số thuế và trụ sở tại Hà Nội.' },
    C02: { status: 'pass', evidence: 'Đại diện theo pháp luật (Tổng Giám đốc) trực tiếp ký kết.' },
    C03: { status: 'pass', evidence: 'Phụ lục 01 mô tả cụ thể 5 module phần mềm cần triển khai.' },
    C04: { status: 'warning', evidence: 'Chưa có quy định về thời hạn phản hồi biên bản nghiệm thu (khuyến nghị bổ sung: 05 ngày làm việc).' },
    C05: { status: 'pass', evidence: 'Giá trị hợp đồng tính bằng VNĐ (480.000.000 VNĐ).' },
    C06: { status: 'pass', evidence: 'Thanh toán chia 3 đợt theo mốc tiến độ kèm hóa đơn điện tử hợp lệ.' },
    C07: { status: 'warning', evidence: 'Điều khoản ghi phạt 10% khi chậm tiến độ — cần sửa lại thành tối đa 8% theo Điều 301 LTM 2005.' },
    C08: { status: 'pass', evidence: 'Bồi thường theo thiệt hại thực tế phát sinh.' },
    C09: { status: 'pass', evidence: 'Có điều khoản bảo mật 2 năm sau ngày thanh lý hợp đồng.' },
    C10: { status: 'pass', evidence: 'Bên thuê sở hữu toàn bộ mã nguồn sau khi hoàn tất thanh toán đợt cuối.' },
    C11: { status: 'pass', evidence: 'Quy định chi tiết sự kiện bất khả kháng và thủ tục thông báo trong 48h.' },
    C12: { status: 'pass', evidence: 'Tranh chấp đưa ra Trung tâm Trọng tài Quốc tế Việt Nam (VIAC).' }
  }
};

const evaluationHD2 = {
  checkedAt: '2026-11-02 09:15',
  auditor: 'Chuyên viên Pháp chế & Tuân thủ',
  note: 'Hợp đồng dịch vụ bảo trì định kỳ, đạt chuẩn tuân thủ cao (92%).',
  results: {
    C01: { status: 'pass', evidence: 'Đã đối chiếu thông tin MST trên Cổng thông tin đăng ký doanh nghiệp.' },
    C02: { status: 'pass', evidence: 'Có Giấy ủy quyền số 12/GUQ-2026 đính kèm hợp đồng.' },
    C03: { status: 'pass', evidence: 'Danh mục hệ thống và checklist bảo trì định kỳ đính kèm.' },
    C04: { status: 'pass', evidence: 'Nghiệm thu theo biên bản kiểm tra dịch vụ hàng tháng.' },
    C05: { status: 'pass', evidence: 'Đơn giá thanh toán bằng VNĐ.' },
    C06: { status: 'pass', evidence: 'Thanh toán vào ngày 15 hàng tháng sau khi nhận hóa đơn GTGT.' },
    C07: { status: 'pass', evidence: 'Mức phạt vi phạm thỏa thuận 5% giá trị đợt vi phạm (đúng luật).' },
    C08: { status: 'pass', evidence: 'Bồi thường căn cứ tổn thất trực tiếp.' },
    C09: { status: 'pass', evidence: 'Cam kết bảo mật dữ liệu khách hàng lưu trên máy chủ.' },
    C10: { status: 'pass', evidence: 'Bên cung cấp dịch vụ không được lưu trữ dữ liệu sau bảo trì.' },
    C11: { status: 'pass', evidence: 'Đầy đủ điều khoản miễn trách do sự kiện bất khả kháng.' },
    C12: { status: 'pass', evidence: 'Tranh chấp giải quyết tại Tòa án nhân dân TP. Hà Nội.' }
  }
};

const evaluationHD3 = {
  checkedAt: '2026-10-27 15:00',
  auditor: 'Chuyên viên Pháp chế & Tuân thủ',
  note: 'Thỏa thuận bảo mật thông tin (NDA) đạt chuẩn tuân thủ 100%.',
  results: {
    C01: { status: 'pass', evidence: 'Tư cách pháp nhân các bên đầy đủ.' },
    C02: { status: 'pass', evidence: 'Đại diện hợp pháp ký kết.' },
    C03: { status: 'pass', evidence: 'Phạm vi thông tin bảo mật xác định rõ.' },
    C04: { status: 'pass', evidence: 'Quy trình bàn giao thông tin có biên bản.' },
    C05: { status: 'pass', evidence: 'Không phát sinh nghĩa vụ thanh toán tiền tệ.' },
    C06: { status: 'pass', evidence: 'Không áp dụng chứng từ hóa đơn.' },
    C07: { status: 'pass', evidence: 'Phạt vi phạm cam kết bảo mật theo thỏa thuận hợp pháp.' },
    C08: { status: 'pass', evidence: 'Bồi thường toàn bộ thiệt hại thực tế do tiết lộ thông tin mật.' },
    C09: { status: 'pass', evidence: 'Cam kết bảo mật 24 tháng sau khi kết thúc dự án.' },
    C10: { status: 'pass', evidence: 'Quyền sở hữu dữ liệu thuộc về bên cung cấp.' },
    C11: { status: 'pass', evidence: 'Điều khoản bất khả kháng đầy đủ.' },
    C12: { status: 'pass', evidence: 'Trọng tài VIAC giải quyết khi phát sinh tranh chấp.' }
  }
};

export const demoEvaluations = {
  // Hỗ trợ cả mã ID trong demo.js và mã hợp đồng thực tế
  'demo-1': evaluationHD1,
  'demo-2': evaluationHD2,
  'demo-3': evaluationHD3,
  'HD-2026-001': evaluationHD1,
  'HD-2026-002': evaluationHD2,
  'HD-2026-003': evaluationHD3
};

/**
 * Tính điểm và tỷ lệ tuân thủ dựa trên kết quả checklist
 */
export function calculateComplianceScore(results = {}, criteriaList = defaultCriteria) {
  const total = criteriaList.length;
  if (!total) return { score: 0, passCount: 0, warningCount: 0, failCount: 0, pendingCount: 0, statusText: 'Chưa kiểm tra', color: '#888' };

  let passCount = 0;
  let warningCount = 0;
  let failCount = 0;
  let pendingCount = 0;

  for (const c of criteriaList) {
    const res = results[c.id];
    if (!res || !res.status || res.status === 'pending') {
      pendingCount++;
    } else if (res.status === 'pass') {
      passCount++;
    } else if (res.status === 'warning') {
      warningCount++;
    } else if (res.status === 'fail') {
      failCount++;
    }
  }

  // Điểm số: pass = 100%, warning = 50%, fail = 0%
  const checkedCount = passCount + warningCount + failCount;
  const score = total > 0 ? Math.round(((passCount * 1 + warningCount * 0.5) / total) * 100) : 0;

  let statusText = 'Chưa kiểm tra';
  let color = '#888';

  if (checkedCount > 0) {
    if (failCount > 0) {
      statusText = 'Có vi phạm pháp lý cần sửa';
      color = '#e11d48';
    } else if (score >= 90) {
      statusText = 'Tuân thủ tốt — Đủ điều kiện';
      color = '#16a34a';
    } else if (score >= 70) {
      statusText = 'Tuân thủ khá — Cần lưu ý bổ sung';
      color = '#d97706';
    } else {
      statusText = 'Rủi ro cao — Cần rà soát lại';
      color = '#ea580c';
    }
  }

  return {
    score,
    total,
    passCount,
    warningCount,
    failCount,
    pendingCount,
    checkedCount,
    statusText,
    color
  };
}

/**
 * Thuật toán rà soát từ khóa tự động (Rule-based Auto-Scan Demo cho WF10)
 * Quét nội dung hợp đồng và gợi ý trạng thái checklist cùng đoạn trích dẫn.
 */
export function autoScanContractContent(content = '', criteriaList = defaultCriteria) {
  const lower = content.toLowerCase();
  const results = {};

  for (const c of criteriaList) {
    // Tìm các từ khóa xuất hiện trong văn bản
    const matchedKeywords = (c.keywords || []).filter(kw => lower.includes(kw.toLowerCase()));

    if (matchedKeywords.length > 0) {
      // Tìm vị trí từ khóa đầu tiên để trích xuất ngữ cảnh xung quanh
      const firstKw = matchedKeywords[0];
      const idx = lower.indexOf(firstKw);
      const start = Math.max(0, idx - 40);
      const end = Math.min(content.length, idx + firstKw.length + 60);
      const snippet = '...' + content.substring(start, end).replace(/\s+/g, ' ').trim() + '...';

      // Kiểm tra đặc thù cho điều khoản phạt 8%
      if (c.id === 'C07') {
        const hasHighPenalty = /phạt\s+([9-9][0-9]|[1-9][0-9]{2}|1[0-9])%/i.test(content) || /phạt\s+(1[0-9]|20)%/i.test(content);
        if (hasHighPenalty) {
          results[c.id] = {
            status: 'warning',
            evidence: `Phát hiện cụm từ "${firstKw}". Chú ý: Có dấu hiệu mức phạt vượt quá 8% theo quy định LTM. Dẫn chứng: "${snippet}"`
          };
          continue;
        }
      }

      results[c.id] = {
        status: 'pass',
        evidence: `Tìm thấy căn cứ theo từ khóa [${matchedKeywords.join(', ')}]: "${snippet}"`
      };
    } else {
      results[c.id] = {
        status: 'warning',
        evidence: `Chưa tìm thấy từ khóa rõ ràng liên quan đến "${c.title}" trong văn bản hiện tại. Cần kiểm tra kỹ hồ sơ gốc.`
      };
    }
  }

  return results;
}
