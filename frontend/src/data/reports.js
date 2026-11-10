// Dữ liệu và logic cho WF12: Tổng hợp cảnh báo và báo cáo
// Phụ trách: Hoàng (Thành viên 4 · Quản lý tuân thủ, Thời hạn & Cảnh báo)

export const alertSeverities = [
  { id: 'critical', name: 'Khẩn cấp', color: '#e11d48', bg: '#fff1f2', border: '#fecdd3', desc: 'Vi phạm luật định, nguy cơ phạt tiền hoặc tranh chấp trực tiếp' },
  { id: 'warning', name: 'Cảnh báo', color: '#d97706', bg: '#fffbeb', border: '#fde68a', desc: 'Có sai sót điều khoản, chậm tiến độ hoặc cần thương lượng lại' },
  { id: 'info', name: 'Nhắc nhở', color: '#2563eb', bg: '#eff6ff', border: '#bfdbfe', desc: 'Thông tin theo dõi định kỳ, mốc hạn sắp tới cần chuẩn bị' }
];

export const alertSources = [
  { id: 'compliance', name: 'Rà soát tuân thủ (WF10)', badge: 'WF10', color: '#b37728' },
  { id: 'deadline', name: 'Thời hạn & Nghĩa vụ (WF11)', badge: 'WF11', color: '#0284c7' },
  { id: 'law_change', name: 'Biến động pháp luật (WF09)', badge: 'WF09', color: '#16836e' },
  { id: 'contract_risk', name: 'Rủi ro điều khoản (WF03)', badge: 'WF03', color: '#7c3aed' }
];

export const demoAlerts = [
  {
    id: 'ALT-001',
    contractId: 'HD-2026-001',
    contractTitle: 'Hợp đồng phát triển phần mềm quản lý kho',
    partner: 'Công ty Cổ phần Công nghệ Alpha',
    source: 'compliance',
    severity: 'critical',
    title: 'Mức phạt vi phạm 10% vượt quá trần luật định 8%',
    description: 'Điều khoản phạt vi phạm trong hợp đồng thỏa thuận mức 10% giá trị hợp đồng khi chậm tiến độ. Mức này trái với Điều 301 Luật Thương mại 2005 (tối đa 8%). Khi xảy ra tranh chấp tại Tòa án hoặc Trọng tài, phần vượt quá (2%) sẽ bị tuyên vô hiệu.',
    legalBasis: 'Điều 301 Luật Thương mại 2005 & Án lệ số 42/2021/AL',
    financialRisk: '48.000.000 VNĐ (Nguy cơ điều khoản phạt bị vô hiệu khi khởi kiện)',
    recommendation: 'Ký Phụ lục sửa đổi điều khoản phạt vi phạm về đúng mức 8% giá trị phần nghĩa vụ bị vi phạm.',
    status: 'new', // 'new' | 'in_progress' | 'resolved'
    createdAt: '2026-11-04 10:15',
    assignedTo: 'Hoàng (Phòng Pháp chế)'
  },
  {
    id: 'ALT-002',
    contractId: 'HD-2026-002',
    contractTitle: 'Hợp đồng dịch vụ bảo trì hạ tầng mạng',
    partner: 'Công ty TNHH Giải pháp Mạng VN',
    source: 'deadline',
    severity: 'critical',
    title: 'Quá hạn thanh toán phí dịch vụ Tháng 11/2026',
    description: 'Nghĩa vụ thanh toán đợt tháng 11 (25.000.000 VNĐ) có hạn chót ngày 04/11/2026 nhưng đến nay phòng Kế toán vẫn chưa thực hiện giải ngân. Đối tác đã gửi công văn nhắc nợ lần 1.',
    legalBasis: 'Điều 3 — Điều khoản thanh toán & Điều 306 Luật Thương mại (Lãi chậm trả)',
    financialRisk: '25.000.000 VNĐ gốc + Lãi chậm trả theo lãi suất nợ quá hạn bình quân',
    recommendation: 'Thúc đẩy Kế toán đối soát hóa đơn điện tử và chuyển khoản ngay trong ngày làm việc tiếp theo.',
    status: 'in_progress',
    createdAt: '2026-11-05 08:30',
    assignedTo: 'Phòng Kế toán & Hoàng (Pháp chế)'
  },
  {
    id: 'ALT-003',
    contractId: 'HD-2026-001',
    contractTitle: 'Hợp đồng phát triển phần mềm quản lý kho',
    partner: 'Công ty Cổ phần Công nghệ Alpha',
    source: 'deadline',
    severity: 'warning',
    title: 'Sắp đến hạn thanh toán Đợt 1 (Tạm ứng 30% sau 3 ngày)',
    description: 'Mốc thanh toán tạm ứng 144.000.000 VNĐ sẽ đến hạn vào ngày 08/11/2026. Cần yêu cầu bên Alpha cung cấp đề nghị thanh toán và phát hành hóa đơn điện tử đúng quy định.',
    legalBasis: 'Điều 4.1 Hợp đồng & Nghị định 123/2020/NĐ-CP về hóa đơn chứng từ',
    financialRisk: '144.000.000 VNĐ',
    recommendation: 'Gửi email tự động nhắc nhở Alpha xuất hóa đơn để kế toán chuẩn bị lệnh chuyển tiền.',
    status: 'new',
    createdAt: '2026-11-05 09:00',
    assignedTo: 'Hoàng (Pháp chế)'
  },
  {
    id: 'ALT-004',
    contractId: 'HD-2026-002',
    contractTitle: 'Hợp đồng dịch vụ bảo trì hạ tầng mạng',
    partner: 'Công ty TNHH Giải pháp Mạng VN',
    source: 'deadline',
    severity: 'warning',
    title: 'Cần gửi thông báo gia hạn/thanh lý hợp đồng trước ngày 01/12/2026',
    description: 'Hợp đồng hết hạn vào 31/12/2026. Theo Điều 8.2, nếu không có nhu cầu tiếp tục, bên mình phải gửi thông báo bằng văn bản trước ít nhất 30 ngày, nếu không hợp đồng sẽ tự động tái gia hạn 01 năm nữa.',
    legalBasis: 'Điều 8.2 — Điều kiện gia hạn tự động (Auto-renewal clause)',
    financialRisk: '300.000.000 VNĐ (Phí dịch vụ cả năm 2027 nếu bị tự động gia hạn)',
    recommendation: 'Lấy ý kiến bộ phận IT nội bộ về chất lượng dịch vụ trước ngày 20/11 để kịp ra quyết định.',
    status: 'new',
    createdAt: '2026-11-03 14:00',
    assignedTo: 'Ban Mua sắm & Hoàng (Pháp chế)'
  },
  {
    id: 'ALT-005',
    contractId: 'HD-2026-003',
    contractTitle: 'Thỏa thuận bảo mật thông tin dự án AI (NDA)',
    partner: 'Viện Nghiên cứu Trí tuệ Nhân tạo',
    source: 'compliance',
    severity: 'info',
    title: 'Thời hạn bảo mật dữ liệu kéo dài 2 năm sau thanh lý hợp đồng',
    description: 'Hồ sơ NDA quy định rõ nghĩa vụ bảo mật dữ liệu huấn luyện AI tiếp tục có hiệu lực trong 24 tháng kể từ ngày kết thúc dự án. Cần lập biên bản thu hồi tài khoản truy cập cơ sở dữ liệu.',
    legalBasis: 'Điều 387 Bộ luật Dân sự 2015 & Luật An ninh mạng 2018',
    financialRisk: 'Rủi ro rò rỉ dữ liệu nghiên cứu độc quyền',
    recommendation: 'Lưu trữ hồ sơ chứng minh thu hồi quyền truy cập API vào kho tài liệu an toàn.',
    status: 'resolved',
    createdAt: '2026-10-27 16:20',
    assignedTo: 'Đội ngũ Bảo mật & Pháp chế'
  }
];

/**
 * Tự động tổng hợp cảnh báo từ kết quả của WF10 và WF11
 */
export function autoAggregateAlertsFromWorkflows(contracts = [], obligations = []) {
  const generatedAlerts = [];
  const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 16);

  // 1. Quét từ các mốc nghĩa vụ (WF11)
  obligations.forEach(obl => {
    if (obl.status === 'completed') return;

    const targetDate = new Date(obl.dueDate + 'T00:00:00+07:00');
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const diffDays = Math.round((targetDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

    if (diffDays < 0) {
      // Quá hạn -> Cảnh báo Khẩn cấp
      generatedAlerts.push({
        id: `GEN-OBL-${obl.id}`,
        contractId: obl.contractId,
        contractTitle: obl.contractTitle,
        partner: obl.partner,
        source: 'deadline',
        severity: 'critical',
        title: `Quá hạn nghĩa vụ: ${obl.title} (${Math.abs(diffDays)} ngày)`,
        description: `Mốc hạn ngày ${obl.dueDate} đã trôi qua ${Math.abs(diffDays)} ngày nhưng chưa được đánh dấu hoàn thành. Cần giải quyết khẩn để tránh vi phạm nghĩa vụ hợp đồng.`,
        legalBasis: obl.clauseRef || 'Điều khoản thực hiện hợp đồng',
        financialRisk: obl.amount ? `${obl.amount} + Nguy cơ phạt vi phạm hợp đồng` : 'Rủi ro vi phạm tiến độ bàn giao',
        recommendation: `Liên hệ ngay với bộ phận chịu trách nhiệm (${obl.responsiblePartyName}) để thúc đẩy hoàn thành hoặc ký phụ lục gia hạn.`,
        status: 'new',
        createdAt: nowStr,
        assignedTo: 'Hoàng (Quản lý tuân thủ & Thời hạn)'
      });
    } else if (diffDays <= 7) {
      // Sắp đến hạn <= 7 ngày -> Cảnh báo Warning
      generatedAlerts.push({
        id: `GEN-OBL-${obl.id}`,
        contractId: obl.contractId,
        contractTitle: obl.contractTitle,
        partner: obl.partner,
        source: 'deadline',
        severity: 'warning',
        title: `Đến hạn trong ${diffDays === 0 ? 'hôm nay' : diffDays + ' ngày'}: ${obl.title}`,
        description: `Mốc hạn vào ngày ${obl.dueDate}. Đơn vị chịu trách nhiệm: ${obl.responsiblePartyName}. Cần chuẩn bị trước hồ sơ tài liệu hoặc chứng từ thanh toán.`,
        legalBasis: obl.clauseRef || 'Điều khoản tiến độ',
        financialRisk: obl.amount || 'Không áp dụng số tiền cố định',
        recommendation: 'Gửi thông báo nhắc việc và kiểm tra checklist các điều kiện tiên quyết.',
        status: 'new',
        createdAt: nowStr,
        assignedTo: 'Hoàng (Quản lý tuân thủ & Thời hạn)'
      });
    }
  });

  return generatedAlerts;
}

/**
 * Tính toán số liệu tổng kết Báo cáo Giám đốc (Executive Report Stats)
 */
export function calculateExecutiveSummary(contracts = [], alerts = [], obligations = []) {
  const totalContracts = contracts.length || 1;
  const criticalCount = alerts.filter(a => a.severity === 'critical' && a.status !== 'resolved').length;
  const warningCount = alerts.filter(a => a.severity === 'warning' && a.status !== 'resolved').length;
  const resolvedCount = alerts.filter(a => a.status === 'resolved').length;
  const inProgressCount = alerts.filter(a => a.status === 'in_progress').length;

  // Tính điểm sức khỏe danh mục: 100 - (critical * 15) - (warning * 5)
  const healthScore = Math.max(10, Math.min(100, Math.round(100 - (criticalCount * 15 + warningCount * 5))));

  let healthStatus = 'An toàn cao';
  let healthColor = '#16a34a';

  if (criticalCount > 0 || healthScore < 70) {
    healthStatus = 'Rủi ro cao — Cần hành động khẩn cấp';
    healthColor = '#e11d48';
  } else if (warningCount > 0 || healthScore < 85) {
    healthStatus = 'Cần chú ý theo dõi & rà soát';
    healthColor = '#d97706';
  }

  // Danh sách các hợp đồng bị ảnh hưởng
  const affectedContractIds = new Set(alerts.filter(a => a.status !== 'resolved').map(a => a.contractId));

  return {
    totalContracts,
    criticalCount,
    warningCount,
    inProgressCount,
    resolvedCount,
    totalAlerts: alerts.length,
    healthScore,
    healthStatus,
    healthColor,
    affectedContractsCount: affectedContractIds.size,
    safeContractsCount: Math.max(0, totalContracts - affectedContractIds.size)
  };
}
