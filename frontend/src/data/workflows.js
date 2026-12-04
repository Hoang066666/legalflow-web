// Đây là danh mục kế hoạch và trạng thái triển khai các workflow trên n8n.
export const members = [
  { id: 1, name: 'Đạt · Nhóm trưởng', role: 'Phân tích & Rà soát', color: '#3b82f6' },
  { id: 2, name: 'Đan Trường', role: 'Soạn thảo & Quản lý', color: '#8b5cf6' },
  { id: 3, name: 'Sang', role: 'Theo dõi pháp luật', color: '#10b981' },
  { id: 4, name: 'Hoàng · Quản lý tuân thủ', role: 'Quản lý tuân thủ, Thời hạn & Cảnh báo', color: '#f59e0b' },
];

export const workflows = [
  ['Tiếp nhận & xử lý tài liệu', 'Chuyển đổi tài liệu (TXT, DOCX, PDF) thành văn bản chuẩn hóa có thể phân tích.', 1, 'upload'],
  ['Trích xuất điều khoản', 'Chia nội dung hợp đồng theo cấu trúc chương điều khoản và giữ vị trí dẫn chứng.', 1, 'upload'],
  ['Rà soát rủi ro hợp đồng', 'Phân tích nội dung và kiểm chứng dẫn chứng rủi ro theo quy định pháp lý.', 1, 'contracts'],
  ['Soạn bản nháp hợp đồng', 'Tạo dự thảo hợp đồng chuẩn từ thông tin các bên và yêu cầu nghiệp vụ.', 2, 'studio'],
  ['Tóm tắt, phân loại & gắn nhãn', 'Tóm tắt nội dung, phân loại loại hình và tự động gắn nhãn rủi ro bằng AI.', 2, 'studio'],
  ['So sánh phiên bản', 'Đối chiếu tự động điều khoản thêm, xóa, sửa và đánh giá rủi ro thay đổi giữa hai phiên bản.', 2, 'studio'],
  ['Thu thập thông tin pháp luật', 'Tiếp nhận và đồng bộ văn bản quy phạm pháp luật từ nguồn chính thống.', 3, 'laws'],
  ['Tóm tắt & đối chiếu luật', 'Tóm tắt nội dung cốt lõi và đối chiếu các điểm sửa đổi bổ sung của luật mới.', 3, 'laws'],
  ['Phân tích tác động', 'Sàng lọc danh mục hợp đồng đang thực hiện có thể chịu ảnh hưởng từ thay đổi luật.', 3, 'laws'],
  ['Kiểm tra checklist tuân thủ', 'Kiểm tra 10 nhóm nội dung hợp đồng theo tiêu chí và trần phạt luật định.', 4, 'compliance'],
  ['Theo dõi thời hạn & nghĩa vụ', 'Quản lý hạn hợp đồng, tiến độ bàn giao và lịch thanh toán định kỳ.', 4, 'deadlines'],
  ['Tổng hợp cảnh báo & báo cáo', 'Tập hợp kết quả rà soát thành báo cáo tuân thủ tổng thể và xuất PDF/Excel.', 4, 'reports'],
  ['Kê khai bắt buộc định kỳ', 'Theo dõi tờ khai định kỳ, kiểm tra hồ sơ trước khi nộp và lưu kho theo kỳ/năm.', 4, 'declarations', 'WF14'],
].map(([name, description, member, page, explicitId], i) => ({
  id: explicitId || `WF${String(i + 1).padStart(2, '0')}`,
  name,
  description,
  member,
  page,
  status: (i >= 9)
    ? 'Đã hoàn thiện (Giao diện + n8n)'
    : (member === 2)
      ? 'Đã triển khai hoàn thiện (n8n Engine)'
      : 'Sẵn sàng hoạt động (n8n Engine)'
}));
