// Đây là danh mục kế hoạch và trạng thái triển khai các workflow trên n8n.
export const members = [
 {id:1,name:'Đạt · Nhóm trưởng',role:'Phân tích hợp đồng',color:'#2665da'},
 {id:2,name:'Đan Trường',role:'Soạn thảo & quản lý',color:'#7b55b6'},
 {id:3,name:'Sang',role:'Theo dõi pháp luật',color:'#16836e'},
 {id:4,name:'Hoàng · Quản lý tuân thủ',role:'Quản lý tuân thủ, Thời hạn & Cảnh báo',color:'#b37728'},
];
export const workflows = [
 ['Tiếp nhận & xử lý tài liệu','Chuyển tài liệu thành văn bản có thể kiểm tra.',1],
 ['Trích xuất điều khoản','Chia nội dung theo cấu trúc và giữ vị trí dẫn chứng.',1],
 ['Rà soát rủi ro hợp đồng','Phân tích nội dung và kiểm chứng dẫn chứng AI.',1],
 ['Soạn bản nháp hợp đồng','Tạo bản nháp từ thông tin và yêu cầu người dùng.',2],
 ['Tóm tắt, phân loại & gắn nhãn','Tóm tắt nội dung, phân loại loại hình và tự động gắn nhãn rủi ro bằng AI.',2],
 ['So sánh phiên bản','Đối chiếu tự động các điều khoản thêm, xóa, sửa và đánh giá rủi ro thay đổi giữa hai phiên bản bằng AI.',2],
 ['Thu thập thông tin pháp luật','Tiếp nhận thông tin từ nguồn được cấu hình.',3],
 ['Tóm tắt & đối chiếu luật','Hỗ trợ xem xét nội dung và thay đổi pháp luật.',3],
 ['Phân tích tác động','Sàng lọc hợp đồng có thể chịu ảnh hưởng.',3],
 ['Kiểm tra checklist tuân thủ','Kiểm tra các nhóm nội dung theo tiêu chí đã định.',4],
 ['Theo dõi thời hạn & nghĩa vụ','Quản lý hạn hợp đồng và công việc cần hoàn thành.',4],
 ['Tổng hợp cảnh báo & báo cáo','Tập hợp kết quả đã kiểm tra thành báo cáo.',4],
].map(([name,description,member],i)=>({
  id:`WF${String(i+1).padStart(2,'0')}`,
  name,
  description,
  member,
  status: member === 2
    ? 'Đã triển khai'
    : (i === 9 || i === 10 || i === 11)
      ? 'Đã có bản thử nghiệm'
      : (member === 3 ? 'Đang phát triển' : 'Chưa triển khai')
}));
