// Dữ liệu và logic nghiệp vụ cho Kê khai Bắt buộc (Mandatory Declaration Agent - WF14)

export const declarationCategories = [
  { id: 'tax', name: 'Thuế & Hóa đơn', color: '#38bdf8' },
  { id: 'labor', name: 'Lao động & Tiền lương', color: '#34d399' },
  { id: 'insurance', name: 'BHXH / BHYT / BHTN', color: '#fbbf24' },
  { id: 'finance', name: 'Tài chính & Kiểm toán', color: '#a78bfa' },
  { id: 'regulatory', name: 'Pháp lý chuyên ngành', color: '#f472b6' }
];

export const declarationFrequencies = [
  { id: 'monthly', name: 'Hàng tháng' },
  { id: 'quarterly', name: 'Hàng quý' },
  { id: 'annual', name: 'Hàng năm / 6 tháng' },
  { id: 'one_time', name: 'Phát sinh một lần' }
];

export const declarationStatusMeta = {
  pending: { label: 'Đang chuẩn bị hồ sơ', color: '#fbbf24', bg: 'rgba(245, 158, 11, 0.16)' },
  ready: { label: 'Đủ hồ sơ · Sẵn sàng nộp', color: '#38bdf8', bg: 'rgba(56, 189, 248, 0.16)' },
  submitted: { label: 'Đã nộp · Chờ lưu kho', color: '#a78bfa', bg: 'rgba(167, 139, 250, 0.16)' },
  archived: { label: 'Đã nộp & Lưu trữ', color: '#34d399', bg: 'rgba(52, 211, 153, 0.16)' }
};

export const demoDeclarations = [
  {
    id: 1,
    declarationCode: 'DEC-2026-T11-BHXH',
    title: 'Báo tăng/giảm & đối chiếu đóng BHXH, BHYT, BHTN Tháng 11/2026',
    category: 'insurance',
    authority: 'Bảo hiểm Xã hội TP. Đà Nẵng',
    frequency: 'monthly',
    periodLabel: 'Tháng 11/2026',
    declarationYear: 2026,
    dueDate: '2026-11-30',
    responsibleDepartment: 'Phòng Nhân sự (C&B) & Pháp chế',
    legalBasis: 'Luật BHXH 2024 & Quyết định 490/QĐ-BHXH',
    estimatedPenalty: 'Phạt chậm đóng 0,03%/ngày + phạt hành chính 12%–15% số tiền chậm đóng (NĐ 12/2022/NĐ-CP)',
    requiredDocuments: [
      { name: 'Bảng tổng hợp danh sách lao động tham gia BHXH (Mẫu D02-LT)', ready: true, note: 'Đã chốt dữ liệu chấm công tháng 11' },
      { name: 'Hồ sơ nhân sự ký mới / chấm dứt HĐLĐ phát sinh trong tháng', ready: true, note: 'Đủ 03 quyết định nghỉ việc' },
      { name: 'Chứng từ ủy nhiệm chi chuyển tiền đóng BHXH kỳ 11/2026', ready: false, note: 'Đang chờ Kế toán trưởng phê duyệt lệnh chi' }
    ],
    checklistPassed: false,
    status: 'pending',
    submittedAt: null,
    submissionReceipt: '',
    archivedAt: null,
    archiveFolder: '',
    notes: 'Cần hoàn tất đối soát chứng từ chuyển tiền và nộp trên cổng Giao dịch điện tử BHXH ngay.'
  },
  {
    id: 2,
    declarationCode: 'DEC-2026-LD-6T2',
    title: 'Báo cáo tình hình sử dụng lao động 6 tháng cuối năm 2026',
    category: 'labor',
    authority: 'Sở Lao động - Thương binh và Xã hội',
    frequency: 'annual',
    periodLabel: '6 tháng cuối năm 2026',
    declarationYear: 2026,
    dueDate: '2026-12-05',
    responsibleDepartment: 'Phòng Nhân sự & Pháp chế',
    legalBasis: 'Điều 4 Nghị định 145/2020/NĐ-CP (hạn chót trước 05/12 hàng năm)',
    estimatedPenalty: 'Phạt tiền từ 5.000.000 – 10.000.000 VNĐ đối với hành vi không báo cáo tình hình thay đổi lao động (Khoản 2 Điều 8 NĐ 12/2022)',
    requiredDocuments: [
      { name: 'Mẫu số 01/PLI — Báo cáo tình hình thay đổi lao động', ready: true, note: 'Đã tổng hợp số liệu đầu kỳ/cuối kỳ' },
      { name: 'Bảng danh sách hợp đồng lao động theo loại hình & trình độ', ready: false, note: 'Cần rà soát bổ sung 02 HĐ thử việc mới' },
      { name: 'Chữ ký số USB Token doanh nghiệp để nộp qua Cổng DVC Quốc gia', ready: false, note: 'Đang gia hạn chứng thư số' }
    ],
    checklistPassed: false,
    status: 'pending',
    submittedAt: null,
    submissionReceipt: '',
    archivedAt: null,
    archiveFolder: '',
    notes: 'Nộp trực tuyến qua Cổng Dịch vụ công Quốc gia để tự động liên thông cơ quan BHXH.'
  },
  {
    id: 3,
    declarationCode: 'DEC-2026-T11-GTGT',
    title: 'Tờ khai Thuế Giá trị gia tăng (Mẫu 01/GTGT) Tháng 11/2026',
    category: 'tax',
    authority: 'Chi cục Thuế khu vực',
    frequency: 'monthly',
    periodLabel: 'Tháng 11/2026',
    declarationYear: 2026,
    dueDate: '2026-12-20',
    responsibleDepartment: 'Phòng Kế toán Thuế',
    legalBasis: 'Khoản 1 Điều 44 Luật Quản lý thuế 2019 & Nghị định 126/2020/NĐ-CP',
    estimatedPenalty: 'Phạt từ 2.000.000 – 25.000.000 VNĐ theo Điều 13 Nghị định 125/2020/NĐ-CP + tiền chậm nộp 0,03%/ngày',
    requiredDocuments: [
      { name: 'Bảng kê hóa đơn, chứng từ hàng hóa dịch vụ mua vào (đầu vào)', ready: true, note: 'Đã đồng bộ từ phần mềm hóa đơn điện tử' },
      { name: 'Bảng kê hóa đơn bán ra phát sinh trong tháng 11/2026', ready: true, note: 'Đã kiểm khớp doanh thu' },
      { name: 'File XML tờ khai 01/GTGT xuất từ HTKK', ready: false, note: 'Chờ kiểm tra lại 02 hóa đơn điều chỉnh giảm' },
      { name: 'Biên bản đối chiếu công nợ thuế khấu trừ', ready: false, note: 'Chưa lập biên bản đối chiếu' }
    ],
    checklistPassed: false,
    status: 'pending',
    submittedAt: null,
    submissionReceipt: '',
    archivedAt: null,
    archiveFolder: '',
    notes: 'Hạn nộp theo tháng chậm nhất là ngày 20 của tháng tiếp theo.'
  },
  {
    id: 4,
    declarationCode: 'DEC-2026-Q4-TNDN',
    title: 'Tạm nộp Thuế Thu nhập doanh nghiệp Quý 4/2026',
    category: 'tax',
    authority: 'Cục Thuế doanh nghiệp',
    frequency: 'quarterly',
    periodLabel: 'Quý 4/2026',
    declarationYear: 2026,
    dueDate: '2027-01-30',
    responsibleDepartment: 'Phòng Kế toán & Pháp chế',
    legalBasis: 'Điều 8 Nghị định 126/2020/NĐ-CP (sửa đổi bởi Nghị định 91/2022/NĐ-CP)',
    estimatedPenalty: 'Tính tiền chậm nộp 0,03%/ngày nếu tổng số thuế tạm nộp 4 quý < 80% số phải nộp cả năm',
    requiredDocuments: [
      { name: 'Báo cáo kết quả hoạt động kinh doanh ước tính Quý 4/2026', ready: true, note: 'Đã hoàn tất bản ước tính' },
      { name: 'Bảng tính chi phí hợp lý được trừ & tạm tính thuế TNDN', ready: true, note: 'Đã kiểm tra chứng từ hợp lệ' },
      { name: 'Đề xuất trích lập quỹ phát triển KH&CN (nếu có)', ready: true, note: 'Không phát sinh trong kỳ' }
    ],
    checklistPassed: true,
    status: 'ready',
    submittedAt: null,
    submissionReceipt: '',
    archivedAt: null,
    archiveFolder: '',
    notes: 'Hồ sơ đã kiểm tra đầy đủ, sẵn sàng thực hiện nộp đúng hạn.'
  },
  {
    id: 5,
    declarationCode: 'DEC-2026-Q3-GTGT',
    title: 'Tờ khai Thuế GTGT & Báo cáo tình hình sử dụng hóa đơn Quý 3/2026',
    category: 'tax',
    authority: 'Chi cục Thuế khu vực',
    frequency: 'quarterly',
    periodLabel: 'Quý 3/2026',
    declarationYear: 2026,
    dueDate: '2026-10-30',
    responsibleDepartment: 'Phòng Kế toán Thuế',
    legalBasis: 'Luật Quản lý thuế 2019 & Nghị định 123/2020/NĐ-CP',
    estimatedPenalty: 'Không phát sinh phạt (đã nộp trước hạn 02 ngày)',
    requiredDocuments: [
      { name: 'Tờ khai XML 01/GTGT Quý 3/2026 đã ký số', ready: true, note: 'Hợp lệ' },
      { name: 'Thông báo xác nhận đã nộp hồ sơ thuế điện tử (Mẫu 01-2/TB-TĐT)', ready: true, note: 'Đã tải về bản PDF' }
    ],
    checklistPassed: true,
    status: 'submitted',
    submittedAt: '2026-10-28 09:15',
    submissionReceipt: 'ETAX-2026-Q3-88412',
    archivedAt: null,
    archiveFolder: '',
    notes: 'Đã nộp thành công trên eTax, chờ chuyển sang kho lưu trữ hồ sơ theo kỳ/năm.'
  },
  {
    id: 6,
    declarationCode: 'DEC-2026-LD-6T1',
    title: 'Báo cáo tình hình sử dụng lao động 6 tháng đầu năm 2026',
    category: 'labor',
    authority: 'Sở Lao động - Thương binh và Xã hội',
    frequency: 'annual',
    periodLabel: '6 tháng đầu năm 2026',
    declarationYear: 2026,
    dueDate: '2026-06-05',
    responsibleDepartment: 'Phòng Nhân sự & Pháp chế',
    legalBasis: 'Điều 4 Nghị định 145/2020/NĐ-CP (hạn chót trước 05/06 hàng năm)',
    estimatedPenalty: 'Không phát sinh phạt (đã hoàn thành trước hạn)',
    requiredDocuments: [
      { name: 'Báo cáo Mẫu 01/PLI 6 tháng đầu năm 2026', ready: true, note: 'Đã lưu bản ký số PDF' },
      { name: 'Xác nhận tiếp nhận hồ sơ từ Cổng Dịch vụ công Quốc gia', ready: true, note: 'Mã hồ sơ DVCQG-LD-2026-0194' }
    ],
    checklistPassed: true,
    status: 'archived',
    submittedAt: '2026-06-03 14:20',
    submissionReceipt: 'DVCQG-LD-2026-0194',
    archivedAt: '2026-06-06 10:00',
    archiveFolder: '2026/6 tháng đầu năm',
    notes: 'Đã đối soát và lưu trữ đầy đủ bộ hồ sơ kèm biên nhận điện tử.'
  },
  {
    id: 7,
    declarationCode: 'DEC-2025-NAM-BCTC',
    title: 'Báo cáo tài chính năm & Quyết toán Thuế TNDN/TNCN 2025',
    category: 'finance',
    authority: 'Cục Thuế doanh nghiệp & Sở KH&ĐT',
    frequency: 'annual',
    periodLabel: 'Năm 2025',
    declarationYear: 2025,
    dueDate: '2026-03-31',
    responsibleDepartment: 'Phòng Tài chính - Kế toán & Pháp chế',
    legalBasis: 'Điều 44 Luật Quản lý thuế 2019 & Thông tư 200/2014/TT-BTC',
    estimatedPenalty: 'Không phát sinh phạt (đã hoàn thành trước hạn 04 ngày)',
    requiredDocuments: [
      { name: 'Báo cáo tài chính năm 2025 đã kiểm toán', ready: true, note: 'Bản PDF có chữ ký kiểm toán viên' },
      { name: 'Tờ khai quyết toán thuế TNDN (03/TNDN) & TNCN (05/QTT-TNCN)', ready: true, note: 'Đã ký số nộp eTax' },
      { name: 'Biên nhận tiếp nhận hồ sơ quyết toán năm 2025', ready: true, note: 'Mã biên nhận ETAX-QT-2025-99301' }
    ],
    checklistPassed: true,
    status: 'archived',
    submittedAt: '2026-03-27 16:40',
    submissionReceipt: 'ETAX-QT-2025-99301',
    archivedAt: '2026-04-02 09:00',
    archiveFolder: '2025/Cả năm',
    notes: 'Hồ sơ quyết toán năm tài chính 2025 đã niêm phong và lưu kho điện tử.'
  }
];

export function calculateDaysRemaining(targetDateStr, todayStr) {
  if (!targetDateStr || !todayStr) return 0;
  const target = new Date(`${targetDateStr}T00:00:00+07:00`);
  const today = new Date(`${todayStr}T00:00:00+07:00`);
  if (Number.isNaN(target.getTime()) || Number.isNaN(today.getTime())) return 0;
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function evaluateDeclarationCountdown(dec, todayStr) {
  if (dec.status === 'archived') {
    return {
      urgency: 'archived',
      label: `Đã lưu kho (${dec.archiveFolder || dec.declarationYear})`,
      daysText: dec.archivedAt ? `Lưu ngày ${dec.archivedAt}` : 'Đã niêm phong hồ sơ',
      color: '#34d399',
      bg: 'rgba(16, 185, 129, 0.16)'
    };
  }
  if (dec.status === 'submitted') {
    return {
      urgency: 'submitted',
      label: 'Đã nộp · Chờ lưu trữ',
      daysText: dec.submittedAt ? `Nộp lúc ${dec.submittedAt}` : 'Đã tiếp nhận điện tử',
      color: '#a78bfa',
      bg: 'rgba(167, 139, 250, 0.16)'
    };
  }

  const diff = calculateDaysRemaining(dec.dueDate, todayStr);
  if (diff < 0) {
    return {
      urgency: 'overdue',
      label: `Quá hạn nộp ${Math.abs(diff)} ngày`,
      daysText: `Quá hạn ${Math.abs(diff)} ngày so với ${dec.dueDate}`,
      color: '#f87171',
      bg: 'rgba(239, 68, 68, 0.18)'
    };
  }
  if (diff === 0) {
    return {
      urgency: 'due_today',
      label: 'Hạn chót hôm nay',
      daysText: 'Phải hoàn tất nộp trong ngày hôm nay',
      color: '#f87171',
      bg: 'rgba(239, 68, 68, 0.18)'
    };
  }
  if (diff <= 7) {
    return {
      urgency: 'due_soon',
      label: `Còn ${diff} ngày đến hạn nộp`,
      daysText: `Sắp hết hạn (${diff} ngày nữa)`,
      color: '#fbbf24',
      bg: 'rgba(245, 158, 11, 0.18)'
    };
  }
  return {
    urgency: 'upcoming',
    label: `Còn ${diff} ngày`,
    daysText: `Còn ${diff} ngày đến hạn nộp`,
    color: '#38bdf8',
    bg: 'rgba(56, 189, 248, 0.16)'
  };
}

export function evaluateDeclarationPreCheck(dec, todayStr) {
  const docs = Array.isArray(dec.requiredDocuments) ? dec.requiredDocuments : [];
  const readyDocs = docs.filter(d => d.ready);
  const missingDocs = docs.filter(d => !d.ready).map(d => d.name);
  const totalCount = docs.length;
  const readyCount = readyDocs.length;
  const checklistPassed = totalCount > 0 && missingDocs.length === 0;
  const daysRemaining = calculateDaysRemaining(dec.dueDate, todayStr);

  if (dec.status === 'submitted' || dec.status === 'archived') {
    return {
      checklistPassed: true,
      readyCount: totalCount,
      totalCount,
      missingDocs: [],
      daysRemaining,
      preSubmitStatus: 'COMPLETED',
      warningLevel: 'info',
      summaryText: 'Hồ sơ đã hoàn tất nộp cho cơ quan chức năng.'
    };
  }

  if (daysRemaining < 0) {
    return {
      checklistPassed,
      readyCount,
      totalCount,
      missingDocs,
      daysRemaining,
      preSubmitStatus: 'BLOCKED_OVERDUE',
      warningLevel: 'critical',
      summaryText: missingDocs.length
        ? `Quá hạn ${Math.abs(daysRemaining)} ngày & còn thiếu ${missingDocs.length} giấy tờ bắt buộc.`
        : `Đủ hồ sơ nhưng đã quá hạn nộp ${Math.abs(daysRemaining)} ngày — cần nộp gấp để giảm tiền chậm nộp.`
    };
  }

  if (daysRemaining <= 7 && missingDocs.length > 0) {
    return {
      checklistPassed,
      readyCount,
      totalCount,
      missingDocs,
      daysRemaining,
      preSubmitStatus: 'BLOCKED_MISSING_DOCS',
      warningLevel: 'critical',
      summaryText: `Chỉ còn ${daysRemaining} ngày đến hạn nhưng còn thiếu ${missingDocs.length}/${totalCount} tài liệu bắt buộc.`
    };
  }

  if (!checklistPassed) {
    return {
      checklistPassed,
      readyCount,
      totalCount,
      missingDocs,
      daysRemaining,
      preSubmitStatus: 'IN_PREPARATION',
      warningLevel: 'warning',
      summaryText: totalCount === 0
        ? 'Chưa khai báo danh mục hồ sơ đính kèm bắt buộc.'
        : `Đang chuẩn bị: đã đủ ${readyCount}/${totalCount} tài liệu (thiếu ${missingDocs.length}).`
    };
  }

  return {
    checklistPassed: true,
    readyCount,
    totalCount,
    missingDocs: [],
    daysRemaining,
    preSubmitStatus: 'READY_TO_SUBMIT',
    warningLevel: daysRemaining <= 7 ? 'warning' : 'ok',
    summaryText: daysRemaining <= 7
      ? `Hồ sơ đã đủ 100% — nhắc nộp trong ${daysRemaining} ngày tới.`
      : 'Hồ sơ đã kiểm tra đầy đủ, đủ điều kiện ký số và nộp.'
  };
}
