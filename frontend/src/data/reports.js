// Dữ liệu và logic cho WF12: Tổng hợp cảnh báo và báo cáo
// Phụ trách: Hoàng (Thành viên 4 · Quản lý tuân thủ, Thời hạn & Cảnh báo)
import { todayVN } from '../utils/contracts.js';

function nowVNStamp() {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date()).replace('T', ' ').slice(0, 16);
}

export const alertSeverities = [
  { id: 'critical', name: 'Khẩn cấp', color: '#f87171', bg: 'rgba(239, 68, 68, 0.2)', border: 'rgba(239, 68, 68, 0.4)', desc: 'Vi phạm luật định, nguy cơ phạt tiền hoặc tranh chấp trực tiếp' },
  { id: 'warning', name: 'Cảnh báo', color: '#fbbf24', bg: 'rgba(245, 158, 11, 0.2)', border: 'rgba(245, 158, 11, 0.4)', desc: 'Có sai sót điều khoản, chậm tiến độ hoặc cần thương lượng lại' },
  { id: 'info', name: 'Nhắc nhở', color: '#38bdf8', bg: 'rgba(56, 189, 248, 0.2)', border: 'rgba(56, 189, 248, 0.4)', desc: 'Thông tin theo dõi định kỳ, mốc hạn sắp tới cần chuẩn bị' }
];

export const alertSources = [
  { id: 'compliance', name: 'Rà soát tuân thủ', badge: 'Tuân thủ', color: '#fbbf24' },
  { id: 'deadline', name: 'Thời hạn & Nghĩa vụ', badge: 'Thời hạn', color: '#38bdf8' },
  { id: 'declaration', name: 'Kê khai bắt buộc', badge: 'Kê khai', color: '#a78bfa' },
  { id: 'law_change', name: 'Biến động pháp luật', badge: 'Pháp luật', color: '#34d399' },
  { id: 'contract_risk', name: 'Rủi ro điều khoản', badge: 'Rủi ro', color: '#c084fc' }
];

export const demoAlerts = [
  {
    id: 'ALT-001',
    contractId: 'demo-1',
    contractTitle: 'Hợp đồng thiết kế website',
    partner: 'Công ty Minh Họa A',
    source: 'compliance',
    severity: 'critical',
    title: 'Mức phạt vi phạm 10% vượt quá trần luật định 8%',
    description: 'Điều khoản phạt vi phạm trong hợp đồng thỏa thuận mức 10% giá trị hợp đồng khi chậm tiến độ. Mức này trái với Điều 301 Luật Thương mại 2005 (tối đa 8%). Khi xảy ra tranh chấp tại Tòa án hoặc Trọng tài, phần vượt quá (2%) sẽ bị tuyên vô hiệu.',
    legalBasis: 'Điều 301 Luật Thương mại 2005 & Án lệ số 42/2021/AL',
    financialRisk: '48.000.000 VNĐ (Nguy cơ điều khoản phạt bị vô hiệu khi khởi kiện)',
    recommendation: 'Ký Phụ lục sửa đổi điều khoản phạt vi phạm về đúng mức 8% giá trị phần nghĩa vụ bị vi phạm.',
    status: 'new', // 'new' | 'in_progress' | 'resolved'
    createdAt: '2026-11-04 10:15',
    assignedTo: 'Phòng Pháp chế & Tuân thủ'
  },
  {
    id: 'ALT-002',
    contractId: 'demo-2',
    contractTitle: 'Hợp đồng cung cấp thiết bị',
    partner: 'Đối tác Minh Họa B',
    source: 'deadline',
    severity: 'critical',
    title: 'Quá hạn thanh toán phí dịch vụ Tháng 11/2026',
    description: 'Nghĩa vụ thanh toán đợt tháng 11 (25.000.000 VNĐ) có hạn chót ngày 04/11/2026 nhưng đến nay phòng Kế toán vẫn chưa thực hiện giải ngân. Đối tác đã gửi công văn nhắc nợ lần 1.',
    legalBasis: 'Điều 3 — Điều khoản thanh toán & Điều 306 Luật Thương mại (Lãi chậm trả)',
    financialRisk: '25.000.000 VNĐ gốc + Lãi chậm trả theo lãi suất nợ quá hạn bình quân',
    recommendation: 'Thúc đẩy Kế toán đối soát hóa đơn điện tử và chuyển khoản ngay trong ngày làm việc tiếp theo.',
    status: 'in_progress',
    createdAt: '2026-11-05 08:30',
    assignedTo: 'Phòng Kế toán & Pháp chế'
  },
  {
    id: 'ALT-003',
    contractId: 'demo-1',
    contractTitle: 'Hợp đồng thiết kế website',
    partner: 'Công ty Minh Họa A',
    source: 'deadline',
    severity: 'warning',
    title: 'Sắp đến hạn thanh toán Đợt 1 (Tạm ứng 30% sau 3 ngày)',
    description: 'Mốc thanh toán tạm ứng 144.000.000 VNĐ sẽ đến hạn vào ngày 08/11/2026. Cần yêu cầu bên Alpha cung cấp đề nghị thanh toán và phát hành hóa đơn điện tử đúng quy định.',
    legalBasis: 'Điều 2 Hợp đồng & Nghị định 123/2020/NĐ-CP về hóa đơn chứng từ',
    financialRisk: '144.000.000 VNĐ',
    recommendation: 'Gửi email tự động nhắc nhở đối tác xuất hóa đơn để kế toán chuẩn bị lệnh chuyển tiền.',
    status: 'new',
    createdAt: '2026-11-05 09:00',
    assignedTo: 'Phòng Pháp chế & Tuân thủ'
  },
  {
    id: 'ALT-004',
    contractId: 'demo-2',
    contractTitle: 'Hợp đồng cung cấp thiết bị',
    partner: 'Đối tác Minh Họa B',
    source: 'deadline',
    severity: 'warning',
    title: 'Cần gửi thông báo gia hạn/thanh lý hợp đồng trước ngày 01/12/2026',
    description: 'Hợp đồng hết hạn vào 31/12/2026. Theo Điều 4, nếu không có nhu cầu tiếp tục, bên mình phải gửi thông báo bằng văn bản trước ít nhất 30 ngày, nếu không hợp đồng sẽ tự động tái gia hạn 01 năm nữa.',
    legalBasis: 'Điều 4 — Điều kiện gia hạn tự động (Auto-renewal clause)',
    financialRisk: '300.000.000 VNĐ (Phí dịch vụ cả năm 2027 nếu bị tự động gia hạn)',
    recommendation: 'Lấy ý kiến bộ phận IT nội bộ về chất lượng dịch vụ trước ngày 20/11 để kịp ra quyết định.',
    status: 'new',
    createdAt: '2026-11-03 14:00',
    assignedTo: 'Ban Mua sắm & Pháp chế'
  },
  {
    id: 'ALT-005',
    contractId: 'demo-3',
    contractTitle: 'Thỏa thuận bảo mật thông tin (NDA)',
    partner: 'Đối tác Minh Họa C',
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
export function autoAggregateAlertsFromWorkflows(contracts = [], obligations = [], complianceEvaluations = {}) {
  const generatedAlerts = [];
  const nowStr = nowVNStamp();

  // 1. Quét từ các mốc nghĩa vụ (WF11)
  obligations.forEach(obl => {
    if (obl.status === 'completed') return;

    const targetDate = new Date(obl.dueDate + 'T00:00:00+07:00');
    const today = new Date(`${todayVN()}T00:00:00+07:00`);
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
        assignedTo: 'Quản lý Tuân thủ & Thời hạn'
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
        assignedTo: 'Quản lý Tuân thủ & Thời hạn'
      });
    }
  });

  // 2. Quét từ kết quả kiểm tra tuân thủ checklist (WF10)
  contracts.forEach(c => {
    let evalData = complianceEvaluations[c.id];
    if (!evalData) {
      try {
        const saved = localStorage.getItem(`compliance_eval_${c.id}`);
        if (saved) evalData = JSON.parse(saved);
      } catch {}
    }

    if (evalData && evalData.results) {
      // Kiểm tra tiêu chí C07 (Phạt vi phạm 8%)
      const c07 = evalData.results['C07'];
      if (c07 && (c07.status === 'warning' || c07.status === 'fail')) {
        generatedAlerts.push({
          id: `GEN-CMP-${c.id}-C07`,
          contractId: c.id,
          contractTitle: c.title,
          partner: c.partner,
          source: 'compliance',
          severity: 'critical',
          title: 'Mức phạt vi phạm vượt quá trần luật định 8% (Điều 301 LTM)',
          description: c07.evidence || 'Phát hiện điều khoản phạt vi phạm có tỷ lệ vượt trần 8% theo Điều 301 Luật Thương mại 2005.',
          legalBasis: 'Điều 301 Luật Thương mại 2005 & Án lệ số 42/2021/AL',
          financialRisk: 'Nguy cơ vô hiệu điều khoản phạt và phát sinh khiếu kiện kéo dài',
          recommendation: 'Ký Phụ lục hợp đồng điều chỉnh mức phạt vi phạm về đúng trần 8%.',
          status: 'new',
          createdAt: nowStr,
          assignedTo: 'Phòng Pháp chế & Tuân thủ'
        });
      }

      // Kiểm tra các tiêu chí trạng thái fail khác
      Object.entries(evalData.results).forEach(([critId, critRes]) => {
        if (critId !== 'C07' && critRes.status === 'fail') {
          generatedAlerts.push({
            id: `GEN-CMP-${c.id}-${critId}`,
            contractId: c.id,
            contractTitle: c.title,
            partner: c.partner,
            source: 'compliance',
            severity: 'critical',
            title: `Không đạt tiêu chí tuân thủ ${critId}: Cần chỉnh sửa hợp đồng`,
            description: critRes.evidence || 'Tiêu chí bị đánh giá không đạt chuẩn pháp lý bắt buộc.',
            legalBasis: 'Quy chuẩn tuân thủ hợp đồng doanh nghiệp',
            financialRisk: 'Rủi ro tranh chấp hợp đồng vô hiệu một phần',
            recommendation: 'Tham vấn chuyên viên pháp chế và đàm phán lại với đối tác.',
            status: 'new',
            createdAt: nowStr,
            assignedTo: 'Phòng Pháp chế & Tuân thủ'
          });
        }
      });
    }
  });

  return generatedAlerts;
}

/**
 * Tính toán số liệu tổng kết Báo cáo Giám đốc (Executive Report Stats)
 */
export function calculateExecutiveSummary(contracts = [], alerts = [], obligations = []) {
  const totalContracts = contracts.length;
  const isClosed = (a) => ['resolved', 'dismissed'].includes(a.status);
  const criticalCount = alerts.filter(a => a.severity === 'critical' && !isClosed(a)).length;
  const warningCount = alerts.filter(a => a.severity === 'warning' && !isClosed(a)).length;
  const resolvedCount = alerts.filter(a => a.status === 'resolved').length;
  const dismissedCount = alerts.filter(a => a.status === 'dismissed').length;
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
  const affectedContractIds = new Set(alerts.filter(a => !isClosed(a)).map(a => a.contractId));

  return {
    totalContracts,
    criticalCount,
    warningCount,
    inProgressCount,
    resolvedCount,
    dismissedCount,
    totalAlerts: alerts.length,
    healthScore,
    healthStatus,
    healthColor,
    affectedContractsCount: affectedContractIds.size,
    safeContractsCount: Math.max(0, totalContracts - affectedContractIds.size)
  };
}
