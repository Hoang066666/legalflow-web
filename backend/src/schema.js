const crypto = require('node:crypto');
const { pool } = require('./db');
const { cleanLegalText } = require('./legalTextCleaner');

const DEFAULT_CRITERIA = [
  {
    id: 'C01',
    categoryId: 'authority',
    title: 'Tư cách pháp lý và thông tin doanh nghiệp',
    lawReference: 'Điều 74, 92 Bộ luật Dân sự 2015',
    importance: 'Bắt buộc',
    keywords: ['đăng ký kinh doanh', 'mã số thuế', 'mst', 'địa chỉ trụ sở', 'đại diện'],
    description: 'Tên công ty, mã số thuế và địa chỉ trụ sở phải khớp với Giấy chứng nhận đăng ký doanh nghiệp.',
  },
  {
    id: 'C02',
    categoryId: 'authority',
    title: 'Thẩm quyền của người ký hợp đồng',
    lawReference: 'Điều 137, 138, 142 Bộ luật Dân sự 2015',
    importance: 'Bắt buộc',
    keywords: ['đại diện theo pháp luật', 'giấy ủy quyền', 'ủy quyền số', 'tổng giám đốc', 'giám đốc'],
    description: 'Người ký phải là Đại diện theo pháp luật hoặc có Văn bản ủy quyền hợp lệ còn hiệu lực.',
  },
  {
    id: 'C03',
    categoryId: 'scope',
    title: 'Phạm vi công việc và sản phẩm bàn giao rõ ràng',
    lawReference: 'Điều 513, 514 Bộ luật Dân sự 2015',
    importance: 'Bắt buộc',
    keywords: ['phạm vi', 'mô tả công việc', 'dịch vụ', 'bàn giao', 'sản phẩm'],
    description: 'Phạm vi công việc và kết quả chuyển giao phải được định nghĩa rõ ràng, có tiêu chí đo lường.',
  },
  {
    id: 'C04',
    categoryId: 'scope',
    title: 'Quy trình và tiêu chuẩn nghiệm thu công việc',
    lawReference: 'Điều 517 Bộ luật Dân sự 2015',
    importance: 'Quan trọng',
    keywords: ['nghiệm thu', 'biên bản nghiệm thu', 'đạt yêu cầu', 'thời hạn nghiệm thu'],
    description: 'Quy định rõ thời hạn phản hồi sau khi bàn giao và cơ chế xử lý khi bên nhận chậm nghiệm thu.',
  },
  {
    id: 'C05',
    categoryId: 'finance',
    title: 'Đơn vị tiền tệ thanh toán hợp lệ (VNĐ)',
    lawReference: 'Điều 22 Pháp lệnh Ngoại hối & Thông tư 32/2013/TT-NHNN',
    importance: 'Bắt buộc',
    keywords: ['vnđ', 'vnd', 'đồng việt nam', 'việt nam đồng'],
    description: 'Hợp đồng giữa các pháp nhân tại Việt Nam phải thanh toán và ghi giá bằng Đồng Việt Nam (VNĐ).',
  },
  {
    id: 'C06',
    categoryId: 'finance',
    title: 'Tiến độ thanh toán và hóa đơn GTGT',
    lawReference: 'Nghị định 123/2020/NĐ-CP về hóa đơn chứng từ',
    importance: 'Quan trọng',
    keywords: ['đợt thanh toán', 'hóa đơn', 'gtgt', 'vat', 'chuyển khoản', 'tài khoản ngân hàng'],
    description: 'Quy định cụ thể các đợt thanh toán, thời hạn chuyển tiền và thời điểm xuất hóa đơn GTGT.',
  },
  {
    id: 'C07',
    categoryId: 'penalty',
    title: 'Mức phạt vi phạm không vượt quá trần luật định (8%)',
    lawReference: 'Điều 301 Luật Thương mại 2005',
    importance: 'Bắt buộc',
    keywords: ['phạt vi phạm', 'phạt hợp đồng', 'mức phạt', '8%'],
    description: 'Trong quan hệ thương mại, tổng mức phạt vi phạm không được vượt quá 8% giá trị phần nghĩa vụ bị vi phạm.',
  },
  {
    id: 'C08',
    categoryId: 'penalty',
    title: 'Điều khoản bồi thường thiệt hại thực tế phát sinh',
    lawReference: 'Điều 302, 303 Luật Thương mại 2005',
    importance: 'Bắt buộc',
    keywords: ['bồi thường', 'thiệt hại thực tế', 'tổn thất', 'chứng minh thiệt hại'],
    description: 'Bên yêu cầu bồi thường phải chứng minh tổn thất, mức độ thiệt hại thực tế và trực tiếp.',
  },
  {
    id: 'C09',
    categoryId: 'confidentiality',
    title: 'Bảo mật thông tin và bí mật kinh doanh (NDA)',
    lawReference: 'Điều 387 Bộ luật Dân sự & Luật Sở hữu trí tuệ',
    importance: 'Quan trọng',
    keywords: ['bảo mật', 'bí mật kinh doanh', 'tiết lộ thông tin', 'thông tin mật'],
    description: 'Quy định trách nhiệm giữ bí mật thông tin tài chính, kỹ thuật kể cả sau khi hợp đồng chấm dứt.',
  },
  {
    id: 'C10',
    categoryId: 'confidentiality',
    title: 'Quyền sở hữu trí tuệ đối với sản phẩm tạo ra',
    lawReference: 'Điều 37, 38 Luật Sở hữu trí tuệ 2005 (sửa đổi 2022)',
    importance: 'Quan trọng',
    keywords: ['sở hữu trí tuệ', 'bản quyền', 'quyền tác giả', 'chuyển giao quyền sở hữu'],
    description: 'Xác định rõ quyền sở hữu trí tuệ đối với các phần mềm, tài liệu, thiết kế tạo ra trong dự án.',
  },
  {
    id: 'C11',
    categoryId: 'dispute',
    title: 'Sự kiện bất khả kháng và thủ tục thông báo',
    lawReference: 'Điều 156 Bộ luật Dân sự & Điều 294 Luật Thương mại',
    importance: 'Quan trọng',
    keywords: ['bất khả kháng', 'thiên tai', 'dịch bệnh', 'chiến tranh', 'thông báo bằng văn bản'],
    description: 'Định nghĩa sự kiện khách quan bất khả kháng và thời hạn thông báo để được xem xét miễn trách.',
  },
  {
    id: 'C12',
    categoryId: 'dispute',
    title: 'Cơ chế giải quyết tranh chấp hợp pháp',
    lawReference: 'Luật Trọng tài thương mại 2010 & Bộ luật Tố tụng Dân sự',
    importance: 'Bắt buộc',
    keywords: ['tranh chấp', 'thương lượng', 'hòa giải', 'trọng tài', 'tòa án', 'viac'],
    description: 'Thỏa thuận ưu tiên thương lượng, hòa giải trước khi đưa ra Trọng tài thương mại (VIAC) hoặc Tòa án thẩm quyền.',
  },
];

const DEMO_DECLARATIONS = [
  {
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
      { name: 'Chứng từ ủy nhiệm chi chuyển tiền đóng BHXH kỳ 11/2026', ready: false, note: 'Đang chờ Kế toán trưởng phê duyệt lệnh chi' },
    ],
    checklistPassed: false,
    status: 'pending',
    submittedAt: null,
    submissionReceipt: null,
    archivedAt: null,
    archiveFolder: null,
    notes: 'Cần hoàn tất đối soát chứng từ chuyển tiền và nộp trên cổng Giao dịch điện tử BHXH ngay.',
  },
  {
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
      { name: 'Chữ ký số USB Token doanh nghiệp để nộp qua Cổng DVC Quốc gia', ready: false, note: 'Đang gia hạn chứng thư số' },
    ],
    checklistPassed: false,
    status: 'pending',
    submittedAt: null,
    submissionReceipt: null,
    archivedAt: null,
    archiveFolder: null,
    notes: 'Nộp trực tuyến qua Cổng Dịch vụ công Quốc gia để tự động liên thông cơ quan BHXH.',
  },
  {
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
      { name: 'Biên bản đối chiếu công nợ thuế khấu trừ', ready: false, note: 'Chưa lập biên bản đối chiếu' },
    ],
    checklistPassed: false,
    status: 'pending',
    submittedAt: null,
    submissionReceipt: null,
    archivedAt: null,
    archiveFolder: null,
    notes: 'Hạn nộp theo tháng chậm nhất là ngày 20 của tháng tiếp theo.',
  },
  {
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
      { name: 'Đề xuất trích lập quỹ phát triển KH&CN (nếu có)', ready: true, note: 'Không phát sinh trong kỳ' },
    ],
    checklistPassed: true,
    status: 'ready',
    submittedAt: null,
    submissionReceipt: null,
    archivedAt: null,
    archiveFolder: null,
    notes: 'Hồ sơ đã kiểm tra đầy đủ, sẵn sàng thực hiện nộp đúng hạn.',
  },
  {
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
      { name: 'Thông báo xác nhận đã nộp hồ sơ thuế điện tử (Mẫu 01-2/TB-TĐT)', ready: true, note: 'Đã tải về bản PDF' },
    ],
    checklistPassed: true,
    status: 'submitted',
    submittedAt: '2026-10-28T09:15:00+07:00',
    submissionReceipt: 'ETAX-2026-Q3-88412',
    archivedAt: null,
    archiveFolder: null,
    notes: 'Đã nộp thành công trên eTax, chờ chuyển sang kho lưu trữ hồ sơ theo kỳ/năm.',
  },
  {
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
      { name: 'Xác nhận tiếp nhận hồ sơ từ Cổng Dịch vụ công Quốc gia', ready: true, note: 'Mã hồ sơ DVCQG-LD-2026-0194' },
    ],
    checklistPassed: true,
    status: 'archived',
    submittedAt: '2026-06-03T14:20:00+07:00',
    submissionReceipt: 'DVCQG-LD-2026-0194',
    archivedAt: '2026-06-06T10:00:00+07:00',
    archiveFolder: '2026/6 tháng đầu năm',
    notes: 'Đã đối soát và lưu trữ đầy đủ bộ hồ sơ kèm biên nhận điện tử.',
  },
  {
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
      { name: 'Biên nhận tiếp nhận hồ sơ quyết toán năm 2025', ready: true, note: 'Mã biên nhận ETAX-QT-2025-99301' },
    ],
    checklistPassed: true,
    status: 'archived',
    submittedAt: '2026-03-27T16:40:00+07:00',
    submissionReceipt: 'ETAX-QT-2025-99301',
    archivedAt: '2026-04-02T09:00:00+07:00',
    archiveFolder: '2025/Cả năm',
    notes: 'Hồ sơ quyết toán năm tài chính 2025 đã niêm phong và lưu kho điện tử.',
  },
];

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function verifyPassword(password, storedHash) {
  if (typeof storedHash !== 'string' || !storedHash.startsWith('scrypt$')) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3) return false;
  const [, salt, originalHex] = parts;
  const derived = crypto.scryptSync(String(password), salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

async function seedDemoDeclarations(overwrite = false, userId = null) {
  const conflictSql = overwrite
    ? `DO UPDATE SET
         title = EXCLUDED.title,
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
         status = EXCLUDED.status,
         submitted_at = EXCLUDED.submitted_at,
         submission_receipt = EXCLUDED.submission_receipt,
         archived_at = EXCLUDED.archived_at,
         archive_folder = EXCLUDED.archive_folder,
         notes = EXCLUDED.notes,
         updated_at = CURRENT_TIMESTAMP`
    : 'DO NOTHING';

  for (const item of DEMO_DECLARATIONS) {
    await pool.query(
      `INSERT INTO mandatory_declarations (
         user_id, declaration_code, title, category, authority, frequency, period_label, declaration_year,
         due_date, responsible_department, legal_basis, estimated_penalty, required_documents,
         checklist_passed, status, submitted_at, submission_receipt, archived_at, archive_folder, notes
       )
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::date,$10,$11,$12,$13::jsonb,$14,$15,$16::timestamptz,$17,$18::timestamptz,$19,$20)
       ON CONFLICT (COALESCE(user_id, ''), declaration_code) ${conflictSql}`,
      [
        userId || null,
        item.declarationCode, item.title, item.category, item.authority, item.frequency,
        item.periodLabel, item.declarationYear, item.dueDate, item.responsibleDepartment,
        item.legalBasis, item.estimatedPenalty, JSON.stringify(item.requiredDocuments),
        item.checklistPassed, item.status, item.submittedAt, item.submissionReceipt,
        item.archivedAt, item.archiveFolder, item.notes,
      ],
    );
  }
}

async function seedDefaultUsers() {
  const { rows } = await pool.query('SELECT COUNT(*)::int AS cnt FROM users');
  if (rows[0]?.cnt > 0) return;

  const adminPassword = process.env.DEFAULT_ADMIN_PASSWORD?.trim();
  if (!adminPassword || adminPassword.length < 12) {
    throw new Error('Thiếu DEFAULT_ADMIN_PASSWORD đủ mạnh (ít nhất 12 ký tự) để tạo tài khoản Admin đầu tiên.');
  }
  await pool.query(
    `INSERT INTO users (id, username, email, full_name, role, department, password_hash, is_active)
     VALUES ('usr-admin', 'admin', 'admin@legalflow.local', 'Quản trị viên hệ thống', 'admin', 'Quản trị', $1, true)`,
    [hashPassword(adminPassword)],
  );
}

async function seedDefaultTemplates() {
  const templates = [
    {
      id: 'TPL-SERVICE-01',
      name: 'Hợp đồng Cung cấp Dịch vụ Phần mềm Chuẩn',
      contractType: 'SERVICE',
      templateContent:
        'CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM\nĐộc lập - Tự do - Hạnh phúc\n\nHỢP ĐỒNG CUNG CẤP DỊCH VỤ\n\nBên A (Bên sử dụng dịch vụ): {{partyA}}\nBên B (Bên cung cấp dịch vụ): {{partyB}}\n\nĐiều 1: Nội dung dịch vụ\n{{scope}}\n\nĐiều 2: Giá trị hợp đồng và thanh toán\nTổng giá trị hợp đồng: {{contractValue}}. Phương thức thanh toán: {{paymentTerms}}.\n\nĐiều 3: Thời hạn thực hiện\nTừ ngày {{startDate}} đến ngày {{endDate}}.\n\nĐiều 4: Bảo mật và phạt vi phạm\nCác bên cam kết bảo mật thông tin. Mức phạt vi phạm tối đa 8% giá trị phần nghĩa vụ bị vi phạm theo Điều 301 Luật Thương mại 2005.',
      requiredFields: ['partyA', 'partyB', 'scope', 'contractValue'],
      placeholders: ['partyA', 'partyB', 'scope', 'contractValue', 'paymentTerms', 'startDate', 'endDate'],
    },
    {
      id: 'TPL-NDA-01',
      name: 'Thỏa thuận Bảo mật Thông tin (NDA)',
      contractType: 'NDA',
      templateContent:
        'CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM\nĐộc lập - Tự do - Hạnh phúc\n\nTHỎA THUẬN BẢO MẬT THÔNG TIN (NDA)\n\nBên tiết lộ (Bên A): {{partyA}}\nBên nhận thông tin (Bên B): {{partyB}}\n\nĐiều 1. Mục đích trao đổi\n{{scope}}\n\nĐiều 2. Thông tin bảo mật\nThông tin bảo mật gồm dữ liệu, tài liệu và nội dung do một bên cung cấp cho bên kia để phục vụ mục đích nêu trên.\n\nĐiều 3. Nghĩa vụ bảo mật\nBên nhận chỉ sử dụng thông tin cho mục đích đã thỏa thuận, giới hạn quyền truy cập và áp dụng biện pháp bảo vệ phù hợp.\n\nĐiều 4. Thời hạn\nThỏa thuận có hiệu lực từ {{startDate}} đến {{endDate}}.\n\nĐiều 5. Giải quyết tranh chấp\nCác bên ưu tiên thương lượng; tranh chấp được giải quyết theo pháp luật Việt Nam.',
      requiredFields: ['partyA', 'partyB', 'scope', 'startDate'],
      placeholders: ['partyA', 'partyB', 'scope', 'startDate', 'endDate'],
    },
    {
      id: 'TPL-LABOR-01',
      name: 'Hợp đồng Lao động (Mẫu tham khảo)',
      contractType: 'LABOR',
      templateContent:
        'CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM\nĐộc lập - Tự do - Hạnh phúc\n\nHỢP ĐỒNG LAO ĐỘNG\n\nNgười sử dụng lao động (Bên A): {{partyA}}\nNgười lao động (Bên B): {{partyB}}\n\nĐiều 1. Công việc và địa điểm làm việc\nChức danh/Vị trí công việc: {{position}}. Nội dung công việc: {{scope}}.\nĐịa điểm làm việc: {{workLocation}}.\n\nĐiều 2. Thời hạn và thời giờ làm việc\nLoại/Thời hạn hợp đồng: {{contractTerm}} (từ ngày {{startDate}} đến ngày {{endDate}}).\nThời giờ làm việc: {{workingHours}}.\n\nĐiều 3. Tiền lương, phụ cấp và phương thức thanh toán\nMức lương chính: {{salary}}. Phụ cấp: {{allowances}}.\nPhương thức trả lương: {{paymentTerms}}.\n\nĐiều 4. Bảo mật và kỷ luật lao động\nCác bên tuân thủ nội quy lao động và quy định Bộ luật Lao động hiện hành.',
      requiredFields: ['partyA', 'partyB', 'position', 'startDate', 'salary'],
      placeholders: [
        'partyA',
        'partyB',
        'position',
        'scope',
        'workLocation',
        'contractTerm',
        'startDate',
        'endDate',
        'workingHours',
        'salary',
        'allowances',
        'paymentTerms',
      ],
    },
  ];

  for (const tpl of templates) {
    const syncedPlaceholders = [...new Set([...tpl.templateContent.matchAll(/{{s*([a-zA-Z0-9_]+)s*}}/g)].map((m) => m[1]))];
    await pool.query(
      `INSERT INTO contract_templates (id, name, contract_type, template_content, status, placeholders, required_fields)
       VALUES ($1, $2, $3, $4, 'APPROVED', $5::jsonb, $6::jsonb)
       ON CONFLICT (id) DO UPDATE SET
         name = EXCLUDED.name,
         contract_type = EXCLUDED.contract_type,
         template_content = EXCLUDED.template_content,
         placeholders = EXCLUDED.placeholders,
         required_fields = EXCLUDED.required_fields
       WHERE contract_templates.user_id IS NULL`,
      [
        tpl.id,
        tpl.name,
        tpl.contractType,
        tpl.templateContent,
        JSON.stringify(syncedPlaceholders),
        JSON.stringify(tpl.requiredFields),
      ],
    );
  }
}

async function seedDefaultCriteria() {
  for (const c of DEFAULT_CRITERIA) {
    await pool.query(
      `INSERT INTO compliance_criteria (id, category_id, title, law_reference, importance, description, keywords, is_custom)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, false)
       ON CONFLICT (id) DO NOTHING`,
      [c.id, c.categoryId, c.title, c.lawReference, c.importance, c.description, JSON.stringify(c.keywords)],
    );
  }
}

async function ensureSchema() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id VARCHAR(64) PRIMARY KEY,
      username VARCHAR(80) UNIQUE NOT NULL,
      email VARCHAR(255) UNIQUE NOT NULL,
      full_name VARCHAR(255) NOT NULL,
      role VARCHAR(30) NOT NULL DEFAULT 'user' CHECK (role IN ('admin', 'user')),
      department VARCHAR(150) DEFAULT 'Phòng Pháp chế',
      password_hash TEXT NOT NULL,
      is_active BOOLEAN NOT NULL DEFAULT true,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Migrate former department roles into the single standard user role (idempotent across concurrent serverless cold starts).
  await pool.query(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'users_role_check'
          AND conrelid = 'users'::regclass
          AND pg_get_constraintdef(oid) LIKE '%admin%'
          AND pg_get_constraintdef(oid) LIKE '%user%'
          AND pg_get_constraintdef(oid) NOT LIKE '%legal%'
      ) THEN
        ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
        UPDATE users SET role = 'user' WHERE role NOT IN ('admin', 'user');
        ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('admin', 'user'));
      END IF;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END $$;
  `);
  await pool.query("ALTER TABLE users ALTER COLUMN role SET DEFAULT 'user'");

  await pool.query(`
    CREATE TABLE IF NOT EXISTS user_sessions (
      token_hash VARCHAR(128) PRIMARY KEY,
      user_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TIMESTAMPTZ NOT NULL,
      user_agent TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS auth_rate_limits (
      bucket_key VARCHAR(64) PRIMARY KEY,
      attempts INTEGER NOT NULL,
      window_started_at TIMESTAMPTZ NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL
    )
  `);
  await pool.query('CREATE INDEX IF NOT EXISTS idx_auth_rate_limits_expires ON auth_rate_limits(expires_at)');

  await pool.query(`
    CREATE TABLE IF NOT EXISTS laws (
      id VARCHAR(64) PRIMARY KEY,
      user_id VARCHAR(64) REFERENCES users(id) ON DELETE CASCADE,
      code VARCHAR(100) NOT NULL,
      title TEXT NOT NULL,
      issuer VARCHAR(255),
      issue_date DATE,
      effective_date DATE,
      field VARCHAR(100),
      source VARCHAR(255),
      source_url TEXT,
      status VARCHAR(100) DEFAULT 'Chưa xác định',
      summary TEXT,
      key_changes JSONB NOT NULL DEFAULT '[]'::jsonb,
      summary_status VARCHAR(30) NOT NULL DEFAULT 'NOT_SUMMARIZED',
      summary_updated_at TIMESTAMPTZ,
      research_summary TEXT,
      research_content TEXT,
      research_sources JSONB NOT NULL DEFAULT '[]'::jsonb,
      content_status VARCHAR(30) NOT NULL DEFAULT 'PREVIEW_ONLY',
      content TEXT,
      impact_level VARCHAR(20) NOT NULL DEFAULT 'unassessed',
      action_required TEXT,
      affected_contract_types JSONB NOT NULL DEFAULT '[]'::jsonb,
      affected_demo_contract_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
      impact_assessment TEXT,
      api_payload JSONB,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await pool.query(`
    ALTER TABLE laws
      ADD COLUMN IF NOT EXISTS user_id VARCHAR(64) REFERENCES users(id) ON DELETE CASCADE,
      ADD COLUMN IF NOT EXISTS source_url TEXT,
      ADD COLUMN IF NOT EXISTS summary_status VARCHAR(30) NOT NULL DEFAULT 'NOT_SUMMARIZED',
      ADD COLUMN IF NOT EXISTS summary_updated_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS research_summary TEXT,
      ADD COLUMN IF NOT EXISTS research_content TEXT,
      ADD COLUMN IF NOT EXISTS research_sources JSONB NOT NULL DEFAULT '[]'::jsonb,
      ADD COLUMN IF NOT EXISTS content_status VARCHAR(30) NOT NULL DEFAULT 'PREVIEW_ONLY',
      ADD COLUMN IF NOT EXISTS impact_level VARCHAR(20) NOT NULL DEFAULT 'unassessed',
      ADD COLUMN IF NOT EXISTS action_required TEXT,
      ADD COLUMN IF NOT EXISTS affected_contract_types JSONB NOT NULL DEFAULT '[]'::jsonb,
      ADD COLUMN IF NOT EXISTS affected_demo_contract_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
      ADD COLUMN IF NOT EXISTS impact_assessment TEXT,
      ADD COLUMN IF NOT EXISTS api_payload JSONB
  `);
  await pool.query("ALTER TABLE laws ALTER COLUMN impact_level SET DEFAULT 'unassessed'");
  await pool.query('ALTER TABLE laws DROP CONSTRAINT IF EXISTS laws_code_key');
  await pool.query("CREATE UNIQUE INDEX IF NOT EXISTS idx_laws_user_code ON laws (COALESCE(user_id, ''), code)");
  await pool.query('CREATE INDEX IF NOT EXISTS idx_laws_user_id ON laws(user_id)');

  await pool.query(`
    CREATE TABLE IF NOT EXISTS system_audit_logs (
      id BIGSERIAL PRIMARY KEY,
      user_id VARCHAR(64) REFERENCES users(id) ON DELETE CASCADE,
      workflow_code VARCHAR(20) NOT NULL,
      event_type VARCHAR(100) NOT NULL,
      status VARCHAR(50) NOT NULL,
      message TEXT,
      payload JSONB,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await pool.query('ALTER TABLE system_audit_logs ADD COLUMN IF NOT EXISTS user_id VARCHAR(64) REFERENCES users(id) ON DELETE CASCADE');
  await pool.query('CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id ON system_audit_logs(user_id)');

  await pool.query(`
    CREATE TABLE IF NOT EXISTS workflow_runs (
      id VARCHAR(64) PRIMARY KEY,
      user_id VARCHAR(64) REFERENCES users(id) ON DELETE CASCADE,
      workflow_code VARCHAR(20) NOT NULL,
      trigger_source VARCHAR(50) NOT NULL DEFAULT 'UI',
      status VARCHAR(20) NOT NULL CHECK (status IN ('RUNNING', 'SUCCESS', 'FAILED')),
      input_summary JSONB,
      output_summary JSONB,
      error_message TEXT,
      duration_ms INTEGER,
      executed_by VARCHAR(100),
      started_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      finished_at TIMESTAMPTZ
    )
  `);
  await pool.query('ALTER TABLE workflow_runs ADD COLUMN IF NOT EXISTS user_id VARCHAR(64) REFERENCES users(id) ON DELETE CASCADE');
  await pool.query('CREATE INDEX IF NOT EXISTS idx_workflow_runs_user_id ON workflow_runs(user_id)');

  await pool.query(`
    CREATE TABLE IF NOT EXISTS contracts (
      id VARCHAR(64) PRIMARY KEY,
      user_id VARCHAR(64) REFERENCES users(id) ON DELETE CASCADE,
      title VARCHAR(255) NOT NULL,
      partner VARCHAR(255) NOT NULL,
      type VARCHAR(100) NOT NULL,
      stage VARCHAR(50) NOT NULL DEFAULT 'draft',
      start_date DATE,
      end_date DATE,
      content TEXT,
      contract_value NUMERIC,
      currency VARCHAR(20) DEFAULT 'VND',
      risk_level VARCHAR(20) DEFAULT 'LOW',
      summary TEXT,
      created_by VARCHAR(100),
      updated_by VARCHAR(100),
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await pool.query(`
    ALTER TABLE contracts
      ADD COLUMN IF NOT EXISTS user_id VARCHAR(64) REFERENCES users(id) ON DELETE CASCADE,
      ADD COLUMN IF NOT EXISTS contract_value NUMERIC,
      ADD COLUMN IF NOT EXISTS currency VARCHAR(20) DEFAULT 'VND',
      ADD COLUMN IF NOT EXISTS risk_level VARCHAR(20) DEFAULT 'LOW',
      ADD COLUMN IF NOT EXISTS summary TEXT,
      ADD COLUMN IF NOT EXISTS created_by VARCHAR(100),
      ADD COLUMN IF NOT EXISTS updated_by VARCHAR(100)
  `);
  await pool.query('CREATE INDEX IF NOT EXISTS idx_contracts_user_id ON contracts(user_id)');

  await pool.query(`
    CREATE TABLE IF NOT EXISTS contract_documents (
      id VARCHAR(64) PRIMARY KEY,
      contract_id VARCHAR(64) NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
      file_name VARCHAR(255) NOT NULL,
      file_ext VARCHAR(20) NOT NULL,
      mime_type VARCHAR(150),
      file_size BIGINT NOT NULL DEFAULT 0,
      line_count INTEGER NOT NULL DEFAULT 0,
      extracted_text TEXT,
      uploaded_by VARCHAR(100),
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS contract_clauses (
      id BIGSERIAL PRIMARY KEY,
      contract_id VARCHAR(64) NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
      clause_number VARCHAR(50),
      clause_title VARCHAR(255) NOT NULL,
      clause_content TEXT NOT NULL,
      start_line INTEGER,
      end_line INTEGER,
      risk_level VARCHAR(20) DEFAULT 'LOW',
      notes TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await pool.query(`
    ALTER TABLE contract_clauses
      ADD COLUMN IF NOT EXISTS start_line INTEGER,
      ADD COLUMN IF NOT EXISTS end_line INTEGER,
      ADD COLUMN IF NOT EXISTS risk_level VARCHAR(20) DEFAULT 'LOW',
      ADD COLUMN IF NOT EXISTS notes TEXT
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS contract_versions (
      id VARCHAR(64) PRIMARY KEY,
      contract_id VARCHAR(64) NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
      version_number INTEGER NOT NULL,
      title VARCHAR(255) NOT NULL,
      partner VARCHAR(255) NOT NULL,
      type VARCHAR(100) NOT NULL,
      stage VARCHAR(50) NOT NULL,
      start_date DATE,
      end_date DATE,
      content TEXT,
      change_note TEXT,
      changed_by VARCHAR(100),
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT unique_contract_version UNIQUE (contract_id, version_number)
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS contract_risk_reviews (
      id VARCHAR(64) PRIMARY KEY,
      contract_id VARCHAR(64) NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
      issues JSONB NOT NULL DEFAULT '[]'::jsonb,
      summary JSONB NOT NULL DEFAULT '{}'::jsonb,
      overall_risk VARCHAR(20) NOT NULL DEFAULT 'LOW',
      model_name VARCHAR(100),
      notes TEXT,
      reviewed_by VARCHAR(100),
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS contract_law_impacts (
      id BIGSERIAL PRIMARY KEY,
      law_id VARCHAR(64) NOT NULL REFERENCES laws(id) ON DELETE CASCADE,
      contract_id VARCHAR(64) NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
      risk_level VARCHAR(20) NOT NULL CHECK (risk_level IN ('HIGH', 'MEDIUM', 'LOW')),
      matched_clause VARCHAR(255),
      impact_assessment TEXT NOT NULL,
      action_required TEXT,
      addendum_sample TEXT,
      status VARCHAR(50) NOT NULL DEFAULT 'PENDING_REVIEW',
      scanned_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT unique_law_contract UNIQUE (law_id, contract_id)
    )
  `);
  await pool.query(`
    ALTER TABLE contract_law_impacts
      ADD COLUMN IF NOT EXISTS addendum_sample TEXT
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS compliance_criteria (
      id VARCHAR(50) PRIMARY KEY,
      user_id VARCHAR(64) REFERENCES users(id) ON DELETE CASCADE,
      category_id VARCHAR(50) NOT NULL,
      title VARCHAR(255) NOT NULL,
      law_reference VARCHAR(255),
      importance VARCHAR(30) NOT NULL DEFAULT 'Quan trọng',
      description TEXT,
      keywords JSONB NOT NULL DEFAULT '[]'::jsonb,
      is_custom BOOLEAN NOT NULL DEFAULT false,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await pool.query('ALTER TABLE compliance_criteria ADD COLUMN IF NOT EXISTS user_id VARCHAR(64) REFERENCES users(id) ON DELETE CASCADE');

  await pool.query(`
    CREATE TABLE IF NOT EXISTS contract_compliance_checks (
      id SERIAL PRIMARY KEY,
      contract_id VARCHAR(64) NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
      criteria_id VARCHAR(50) NOT NULL,
      category VARCHAR(50) NOT NULL,
      title VARCHAR(255) NOT NULL,
      status VARCHAR(50) NOT NULL CHECK (status IN ('pass', 'warning', 'fail', 'pending')),
      evidence TEXT,
      law_reference VARCHAR(255),
      notes TEXT,
      created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT unique_contract_criteria UNIQUE (contract_id, criteria_id)
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS contract_compliance_meta (
      contract_id VARCHAR(64) PRIMARY KEY REFERENCES contracts(id) ON DELETE CASCADE,
      general_note TEXT,
      updated_by VARCHAR(100),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS contract_obligations (
      id SERIAL PRIMARY KEY,
      contract_id VARCHAR(64) NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
      type VARCHAR(50) NOT NULL CHECK (type IN ('payment', 'deliverable', 'renewal', 'warranty', 'compliance')),
      title VARCHAR(255) NOT NULL,
      due_date DATE NOT NULL,
      responsible_party VARCHAR(50) DEFAULT 'internal',
      responsible_party_name VARCHAR(255),
      amount VARCHAR(100),
      clause_ref VARCHAR(255),
      urgency VARCHAR(50) DEFAULT 'upcoming',
      status VARCHAR(50) DEFAULT 'pending' CHECK (status IN ('pending', 'completed')),
      completed_at DATE,
      notes TEXT,
      created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT unique_contract_obligation UNIQUE (contract_id, title)
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS contract_alerts (
      id SERIAL PRIMARY KEY,
      alert_id VARCHAR(64) NOT NULL,
      user_id VARCHAR(64) REFERENCES users(id) ON DELETE CASCADE,
      contract_id VARCHAR(64) REFERENCES contracts(id) ON DELETE CASCADE,
      source VARCHAR(50) NOT NULL,
      severity VARCHAR(20) NOT NULL CHECK (severity IN ('critical', 'warning', 'info')),
      title VARCHAR(255) NOT NULL,
      description TEXT,
      financial_risk TEXT,
      legal_basis TEXT,
      recommendation TEXT,
      assigned_to VARCHAR(100),
      status VARCHAR(50) DEFAULT 'new' CHECK (status IN ('new', 'in_progress', 'resolved', 'dismissed')),
      created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await pool.query(`
    ALTER TABLE contract_alerts
      ADD COLUMN IF NOT EXISTS user_id VARCHAR(64) REFERENCES users(id) ON DELETE CASCADE,
      ADD COLUMN IF NOT EXISTS description TEXT
  `);
  await pool.query('ALTER TABLE contract_alerts DROP CONSTRAINT IF EXISTS contract_alerts_alert_id_key');
  await pool.query(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'contract_alerts'::regclass
          AND conname = 'contract_alerts_status_check'
          AND pg_get_constraintdef(oid) ILIKE '%dismissed%'
      ) THEN
        ALTER TABLE contract_alerts DROP CONSTRAINT IF EXISTS contract_alerts_status_check;
        ALTER TABLE contract_alerts ADD CONSTRAINT contract_alerts_status_check
          CHECK (status IN ('new', 'in_progress', 'resolved', 'dismissed'));
      END IF;
    EXCEPTION WHEN duplicate_object THEN
      NULL;
    END $$;
  `);
  await pool.query("CREATE UNIQUE INDEX IF NOT EXISTS idx_contract_alerts_user_alert_id ON contract_alerts (COALESCE(user_id, ''), alert_id)");
  await pool.query('CREATE INDEX IF NOT EXISTS idx_contract_alerts_user_id ON contract_alerts(user_id)');

  await pool.query(`
    CREATE TABLE IF NOT EXISTS contract_templates (
      id VARCHAR(100) PRIMARY KEY,
      user_id VARCHAR(64) REFERENCES users(id) ON DELETE CASCADE,
      name VARCHAR(255) NOT NULL,
      contract_type VARCHAR(100) NOT NULL,
      template_content TEXT NOT NULL,
      version VARCHAR(20) DEFAULT '1.0',
      status VARCHAR(50) DEFAULT 'APPROVED',
      placeholders JSONB DEFAULT '["partyA", "partyB", "scope", "contractValue", "paymentTerms", "startDate", "endDate"]'::jsonb,
      required_fields JSONB DEFAULT '[]'::jsonb,
      created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await pool.query('ALTER TABLE contract_templates ADD COLUMN IF NOT EXISTS user_id VARCHAR(64) REFERENCES users(id) ON DELETE CASCADE');

  await pool.query(`
    CREATE TABLE IF NOT EXISTS contract_drafts (
      id VARCHAR(100) PRIMARY KEY,
      user_id VARCHAR(64) REFERENCES users(id) ON DELETE CASCADE,
      template_id VARCHAR(100),
      contract_type VARCHAR(100) NOT NULL,
      title VARCHAR(255),
      party_a VARCHAR(255),
      party_b VARCHAR(255),
      start_date DATE,
      end_date DATE,
      contract_value NUMERIC,
      currency VARCHAR(10),
      preview_content TEXT NOT NULL,
      input_data JSONB,
      status VARCHAR(50) DEFAULT 'DRAFT',
      created_by VARCHAR(100),
      created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await pool.query('ALTER TABLE contract_drafts ADD COLUMN IF NOT EXISTS user_id VARCHAR(64) REFERENCES users(id) ON DELETE CASCADE');
  await pool.query('CREATE INDEX IF NOT EXISTS idx_contract_drafts_user_id ON contract_drafts(user_id)');

  await pool.query(`
    CREATE TABLE IF NOT EXISTS contract_summaries (
      id VARCHAR(100) PRIMARY KEY,
      user_id VARCHAR(64) REFERENCES users(id) ON DELETE CASCADE,
      contract_id VARCHAR(100),
      contract_type VARCHAR(100),
      summary TEXT NOT NULL,
      key_points JSONB,
      classification VARCHAR(150),
      tags JSONB,
      risk_level VARCHAR(30) DEFAULT 'LOW',
      model_name VARCHAR(50),
      created_by VARCHAR(100),
      created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await pool.query('ALTER TABLE contract_summaries ADD COLUMN IF NOT EXISTS user_id VARCHAR(64) REFERENCES users(id) ON DELETE CASCADE');
  await pool.query('CREATE INDEX IF NOT EXISTS idx_contract_summaries_user_id ON contract_summaries(user_id)');

  await pool.query(`
    CREATE TABLE IF NOT EXISTS contract_comparisons (
      id VARCHAR(100) PRIMARY KEY,
      user_id VARCHAR(64) REFERENCES users(id) ON DELETE CASCADE,
      contract_id_v1 VARCHAR(100),
      contract_id_v2 VARCHAR(100),
      summary_changes TEXT NOT NULL,
      added_clauses JSONB,
      removed_clauses JSONB,
      modified_clauses JSONB,
      risk_impact VARCHAR(30) DEFAULT 'LOW',
      legal_recommendation TEXT,
      diff_stats JSONB,
      model_name VARCHAR(50),
      created_by VARCHAR(100),
      created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await pool.query('ALTER TABLE contract_comparisons ADD COLUMN IF NOT EXISTS user_id VARCHAR(64) REFERENCES users(id) ON DELETE CASCADE');
  await pool.query('ALTER TABLE contract_comparisons ADD COLUMN IF NOT EXISTS legal_recommendation TEXT');
  await pool.query('CREATE INDEX IF NOT EXISTS idx_contract_comparisons_user_id ON contract_comparisons(user_id)');

  await pool.query(`
    CREATE TABLE IF NOT EXISTS mandatory_declarations (
      id SERIAL PRIMARY KEY,
      user_id VARCHAR(64) REFERENCES users(id) ON DELETE CASCADE,
      declaration_code VARCHAR(64) NOT NULL,
      title VARCHAR(255) NOT NULL,
      category VARCHAR(50) NOT NULL DEFAULT 'tax' CHECK (category IN ('tax', 'labor', 'insurance', 'finance', 'regulatory')),
      authority VARCHAR(255) NOT NULL,
      frequency VARCHAR(30) NOT NULL DEFAULT 'quarterly' CHECK (frequency IN ('monthly', 'quarterly', 'annual', 'one_time')),
      period_label VARCHAR(50) NOT NULL,
      declaration_year INTEGER NOT NULL DEFAULT 2026,
      due_date DATE NOT NULL,
      responsible_department VARCHAR(150) DEFAULT 'Phòng Pháp chế & Kế toán',
      legal_basis TEXT,
      estimated_penalty TEXT,
      required_documents JSONB NOT NULL DEFAULT '[]'::jsonb,
      checklist_passed BOOLEAN NOT NULL DEFAULT false,
      status VARCHAR(30) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'ready', 'submitted', 'archived')),
      submitted_at TIMESTAMPTZ,
      submission_receipt VARCHAR(150),
      archived_at TIMESTAMPTZ,
      archive_folder VARCHAR(150),
      notes TEXT,
      created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await pool.query('ALTER TABLE mandatory_declarations ADD COLUMN IF NOT EXISTS user_id VARCHAR(64) REFERENCES users(id) ON DELETE CASCADE');
  await pool.query('ALTER TABLE mandatory_declarations DROP CONSTRAINT IF EXISTS mandatory_declarations_declaration_code_key');
  await pool.query("CREATE UNIQUE INDEX IF NOT EXISTS idx_declarations_user_code ON mandatory_declarations (COALESCE(user_id, ''), declaration_code)");
  await pool.query('CREATE INDEX IF NOT EXISTS idx_declarations_user_id ON mandatory_declarations(user_id)');

  await pool.query(`
    CREATE TABLE IF NOT EXISTS declaration_attachments (
      id VARCHAR(64) PRIMARY KEY,
      declaration_id INTEGER NOT NULL REFERENCES mandatory_declarations(id) ON DELETE CASCADE,
      file_name VARCHAR(255) NOT NULL,
      mime_type VARCHAR(150),
      file_size BIGINT NOT NULL DEFAULT 0,
      content_text TEXT,
      uploaded_by VARCHAR(100),
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await seedDefaultUsers();
  await seedDefaultTemplates();
  await seedDefaultCriteria();
  await cleanStoredLaws();
}

async function cleanStoredLaws() {
  const { rows } = await pool.query(
    'SELECT id, content, research_content, content_status FROM laws ORDER BY id',
  );
  let updatedCount = 0;

  for (const row of rows) {
    const originalContent = typeof row.content === 'string' ? row.content : '';
    const originalResearch = typeof row.research_content === 'string' ? row.research_content : '';
    const cleanedContent = cleanLegalText(originalContent);
    const cleanedResearch = cleanLegalText(originalResearch);
    const contentChanged = cleanedContent !== originalContent.trim();
    const researchChanged = cleanedResearch !== originalResearch.trim();
    if (!contentChanged && !researchChanged) continue;

    const nextContent = cleanedContent || null;
    const nextResearch = cleanedResearch || null;
    let nextStatus = row.content_status || 'PREVIEW_ONLY';
    const extractedStatuses = new Set(['TAVILY_EXTRACTED', 'EXTRACTED_EXCERPTS', 'SEARCH_RAW_CONTENT']);

    if (!nextResearch || nextResearch.length < 100) {
      if (extractedStatuses.has(nextStatus)) nextStatus = 'PREVIEW_ONLY';
    } else if (researchChanged && !extractedStatuses.has(nextStatus)) {
      // Dirty research cleaned down to a genuine legal body (e.g. 713/QD-UBND)
      // becomes usable for WF08 summaries.
      nextStatus = 'TAVILY_EXTRACTED';
    }

    await pool.query(
      `UPDATE laws
       SET content = $2, research_content = $3, content_status = $4, updated_at = CURRENT_TIMESTAMP
       WHERE id = $1`,
      [row.id, nextContent, nextResearch, nextStatus],
    );
    updatedCount += 1;
  }

  return updatedCount;
}

module.exports = {
  ensureSchema,
  cleanStoredLaws,
  seedDemoDeclarations,
  hashPassword,
  verifyPassword,
  DEFAULT_CRITERIA,
};
