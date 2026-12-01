// Dữ liệu và logic cho WF11: Theo dõi thời hạn hợp đồng và nghĩa vụ
// Phụ trách: Hoàng (Thành viên 4 · Quản lý tuân thủ & Thời hạn)

export const obligationTypes = [
  { id: 'payment', name: 'Nghĩa vụ thanh toán', color: '#38bdf8', desc: 'Thanh toán tiền tạm ứng, nghiệm thu đợt hoặc quyết toán' },
  { id: 'deliverable', name: 'Bàn giao & Nghiệm thu', color: '#34d399', desc: 'Chuyển giao sản phẩm, tài liệu, mã nguồn hoặc nghiệm thu' },
  { id: 'renewal', name: 'Gia hạn & Chấm dứt', color: '#fbbf24', desc: 'Hạn thông báo gia hạn hợp đồng hoặc chấm dứt trước hạn' },
  { id: 'warranty', name: 'Bảo hành & Bảo trì', color: '#c084fc', desc: 'Nghĩa vụ sửa lỗi, hỗ trợ kỹ thuật hoặc bảo dưỡng định kỳ' },
  { id: 'compliance', name: 'Báo cáo & Tuân thủ', color: '#f87171', desc: 'Nộp báo cáo định kỳ, kiểm toán hoặc chứng chỉ pháp lý' }
];

export const demoObligations = [
  {
    id: 'OBL-001',
    contractId: 'demo-1',
    contractTitle: 'Hợp đồng thiết kế website',
    partner: 'Công ty Minh Họa A',
    type: 'payment',
    title: 'Thanh toán Đợt 1 (Tạm ứng 30%)',
    dueDate: '2026-11-08',
    responsibleParty: 'internal', // 'internal' (Bên mình) hoặc 'partner' (Đối tác)
    responsiblePartyName: 'Bên mình (Bên thuê)',
    clauseRef: 'Điều 2 — Tiến độ thanh toán',
    amount: '144.000.000 VNĐ',
    status: 'pending', // 'pending' | 'completed'
    completedAt: null,
    notes: 'Cần nhận đề nghị thanh toán và hóa đơn GTGT điện tử từ Bên B trước 03 ngày làm việc.'
  },
  {
    id: 'OBL-002',
    contractId: 'demo-1',
    contractTitle: 'Hợp đồng thiết kế website',
    partner: 'Công ty Minh Họa A',
    type: 'deliverable',
    title: 'Bàn giao bản demo giao diện lần 1 (Sprint 2)',
    dueDate: '2026-11-20',
    responsibleParty: 'partner',
    responsiblePartyName: 'Công ty Minh Họa A',
    clauseRef: 'Điều 1 — Phạm vi công việc',
    amount: null,
    status: 'pending',
    completedAt: null,
    notes: 'Kèm tài liệu mô tả giao diện và kịch bản kiểm thử nghiệm thu.'
  },
  {
    id: 'OBL-003',
    contractId: 'demo-1',
    contractTitle: 'Hợp đồng thiết kế website',
    partner: 'Công ty Minh Họa A',
    type: 'deliverable',
    title: 'Biên bản nghiệm thu kỹ thuật tổng thể',
    dueDate: '2026-12-15',
    responsibleParty: 'internal',
    responsiblePartyName: 'Bên mình (Đội ngũ IT & Pháp chế)',
    clauseRef: 'Điều 1 — Quy trình nghiệm thu',
    amount: null,
    status: 'pending',
    completedAt: null,
    notes: 'Thời hạn phản hồi kết quả nghiệm thu là 05 ngày làm việc theo khuyến nghị kiểm tra tuân thủ.'
  },
  {
    id: 'OBL-004',
    contractId: 'demo-2',
    contractTitle: 'Hợp đồng cung cấp thiết bị',
    partner: 'Đối tác Minh Họa B',
    type: 'payment',
    title: 'Thanh toán phí bảo trì định kỳ Tháng 11/2026',
    dueDate: '2026-11-04', // Quá hạn 1 ngày so với ngày hiện tại (2026-11-05)
    responsibleParty: 'internal',
    responsiblePartyName: 'Phòng Kế toán — Bên mình',
    clauseRef: 'Điều 3 — Phí dịch vụ hàng tháng',
    amount: '25.000.000 VNĐ',
    status: 'pending',
    completedAt: null,
    notes: 'Đã nhận biên bản bảo trì tháng 10 nhưng kế toán đang chờ đối soát hóa đơn điện tử.'
  },
  {
    id: 'OBL-005',
    contractId: 'demo-2',
    contractTitle: 'Hợp đồng cung cấp thiết bị',
    partner: 'Đối tác Minh Họa B',
    type: 'warranty',
    title: 'Báo cáo kiểm tra định kỳ hạ tầng thiết bị quý 4',
    dueDate: '2026-11-25',
    responsibleParty: 'partner',
    responsiblePartyName: 'Đối tác Minh Họa B',
    clauseRef: 'Điều 2 — Trách nhiệm bảo hành định kỳ',
    amount: null,
    status: 'pending',
    completedAt: null,
    notes: 'Kiểm tra tải thiết bị máy chủ và linh kiện dự phòng.'
  },
  {
    id: 'OBL-006',
    contractId: 'demo-2',
    contractTitle: 'Hợp đồng cung cấp thiết bị',
    partner: 'Đối tác Minh Họa B',
    type: 'renewal',
    title: 'Thông báo ý định gia hạn hợp đồng bảo trì năm 2027',
    dueDate: '2026-12-01',
    responsibleParty: 'internal',
    responsiblePartyName: 'Phòng Pháp chế & Mua sắm',
    clauseRef: 'Điều 4 — Điều khoản gia hạn hợp đồng',
    amount: null,
    status: 'pending',
    completedAt: null,
    notes: 'Nếu không gia hạn phải gửi văn bản trước 30 ngày so với ngày 31/12/2026.'
  },
  {
    id: 'OBL-007',
    contractId: 'demo-3',
    contractTitle: 'Thỏa thuận bảo mật thông tin (NDA)',
    partner: 'Đối tác Minh Họa C',
    type: 'compliance',
    title: 'Rà soát danh mục tài sản dữ liệu chia sẻ định kỳ',
    dueDate: '2026-10-28', // Đã hoàn tất trong quá khứ
    responsibleParty: 'internal',
    responsiblePartyName: 'Trưởng nhóm Dữ liệu & Pháp chế',
    clauseRef: 'Điều 2 — Kiểm soát thông tin mật',
    amount: null,
    status: 'completed',
    completedAt: '2026-10-27',
    notes: 'Đã hoàn tất lập biên bản giao nhận tập dữ liệu huấn luyện an toàn.'
  }
];

/**
 * Tính số ngày chênh lệch giữa ngày mục tiêu và ngày hôm nay
 * Trả về: số âm nếu quá hạn, 0 nếu hôm nay, số dương nếu trong tương lai
 */
export function calculateDaysRemaining(targetDateStr, todayStr) {
  if (!targetDateStr || !todayStr) return 0;
  const target = new Date(targetDateStr + 'T00:00:00+07:00');
  const today = new Date(todayStr + 'T00:00:00+07:00');
  const diffTime = target.getTime() - today.getTime();
  return Math.round(diffTime / (1000 * 60 * 60 * 24));
}

/**
 * Đánh giá trạng thái thời hạn của một nghĩa vụ
 */
export function evaluateObligationUrgency(obligation, todayStr) {
  if (obligation.status === 'completed') {
    return {
      urgency: 'completed',
      label: 'Đã hoàn thành',
      color: '#34d399',
      bg: 'rgba(16, 185, 129, 0.18)',
      border: 'rgba(16, 185, 129, 0.35)',
      daysText: 'Đã xong'
    };
  }

  const days = calculateDaysRemaining(obligation.dueDate, todayStr);

  if (days < 0) {
    return {
      urgency: 'overdue',
      label: `Quá hạn ${Math.abs(days)} ngày`,
      color: '#f87171',
      bg: 'rgba(239, 68, 68, 0.18)',
      border: 'rgba(239, 68, 68, 0.35)',
      daysText: `${Math.abs(days)} ngày trước`,
      days
    };
  } else if (days === 0) {
    return {
      urgency: 'due_today',
      label: 'Đến hạn hôm nay',
      color: '#fb923c',
      bg: 'rgba(249, 115, 22, 0.18)',
      border: 'rgba(249, 115, 22, 0.35)',
      daysText: 'Hôm nay',
      days
    };
  } else if (days <= 7) {
    return {
      urgency: 'due_soon',
      label: `Đến hạn sau ${days} ngày`,
      color: '#fbbf24',
      bg: 'rgba(245, 158, 11, 0.18)',
      border: 'rgba(245, 158, 11, 0.35)',
      daysText: `${days} ngày nữa`,
      days
    };
  } else if (days <= 30) {
    return {
      urgency: 'upcoming',
      label: `Còn ${days} ngày`,
      color: '#38bdf8',
      bg: 'rgba(56, 189, 248, 0.18)',
      border: 'rgba(56, 189, 248, 0.35)',
      daysText: `${days} ngày nữa`,
      days
    };
  } else {
    return {
      urgency: 'normal',
      label: `Còn ${days} ngày`,
      color: '#94a3b8',
      bg: 'rgba(255, 255, 255, 0.08)',
      border: 'rgba(255, 255, 255, 0.15)',
      daysText: `${days} ngày nữa`,
      days
    };
  }
}

/**
 * Thuật toán bóc tách mốc hạn tự động từ nội dung hợp đồng (WF11 Auto-Extract Demo)
 * Quét nội dung văn bản để nhận diện các mốc thanh toán, ngày tháng và cam kết bàn giao.
 */
export function autoExtractObligationsFromContract(contract) {
  if (!contract || !contract.content) return [];
  const content = contract.content;
  const extracted = [];
  let index = 1;

  // 1. Quét tìm mốc tạm ứng / thanh toán
  const paymentRegex = /(thanh toán|tạm ứng|đợt\s+\d+).*?(\d+[\.,\d]*\s*(?:vnđ|vnd|%|đồng))/gi;
  let match;
  while ((match = paymentRegex.exec(content)) !== null) {
    const titleSnippet = match[0].substring(0, 50).trim();
    extracted.push({
      id: `EXT-${contract.id}-${index++}`,
      contractId: contract.id,
      contractTitle: contract.title,
      partner: contract.partner,
      type: 'payment',
      title: `Nghĩa vụ: ${titleSnippet}`,
      dueDate: contract.end || '2026-11-30',
      responsibleParty: 'internal',
      responsiblePartyName: 'Bên mình (Bên thanh toán)',
      clauseRef: 'Điều khoản tài chính trích xuất tự động',
      amount: match[2] || null,
      status: 'pending',
      completedAt: null,
      notes: `Được phát hiện tự động từ văn bản hợp đồng: "${match[0]}".`
    });
    if (extracted.length >= 3) break;
  }

  // 2. Mốc kết thúc / thanh lý hợp đồng
  if (contract.end) {
    extracted.push({
      id: `EXT-${contract.id}-${index++}`,
      contractId: contract.id,
      contractTitle: contract.title,
      partner: contract.partner,
      type: 'renewal',
      title: 'Đáo hạn và đánh giá gia hạn / thanh lý hợp đồng',
      dueDate: contract.end,
      responsibleParty: 'internal',
      responsiblePartyName: 'Bộ phận Pháp chế & Quản lý hợp đồng',
      clauseRef: 'Điều khoản thời hạn hợp đồng',
      amount: null,
      status: 'pending',
      completedAt: null,
      notes: `Ngày kết thúc chính thức theo hồ sơ là ${contract.end}. Cần thông báo trước nếu không gia hạn.`
    });
  }

  return extracted;
}
