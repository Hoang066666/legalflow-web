// Dữ liệu văn bản quy phạm pháp luật & Biểu mẫu hợp đồng thu thập từ Web API (api.dulieuphapluat.vn)
// Quản trị bởi WF07 (Thu thập), WF08 (Tóm tắt & Đối chiếu), WF09 (Phân tích rủi ro hợp đồng)
// Thành viên 3: Sang (Theo dõi pháp luật)

export const demoLaws = [
  {
    id: "vb_3rnogjCrnRW8YCAgoblScQ",
    code: "45/2019/QH14",
    title: "Bộ luật Lao động 2019",
    issuer: "Quốc hội",
    issueDate: "2019-11-20",
    effectiveDate: "2021-01-01",
    field: "Lao động & Tiền lương",
    source: "api.dulieuphapluat.vn (Thu thập tự động - WF07)",
    sourceUrl: "https://dulieuphapluat.vn/van-ban/lao-dong-van-ban/bo-luat-lao-dong-2019-45716.html",
    status: "Còn hiệu lực",
    // WF08: Tóm tắt & đối chiếu
    summary: "Bộ luật quy định tiêu chuẩn lao động, quyền và nghĩa vụ của người lao động và người sử dụng lao động, công nhận giá trị pháp lý của hợp đồng lao động điện tử và bãi bỏ hợp đồng mùa vụ.",
    keyChanges: [
      {
        clause: "Điều 14 (Hình thức hợp đồng lao động)",
        oldRule: "Quy định cũ (Bộ luật Lao động 2012) chỉ công nhận hợp đồng văn bản giấy hoặc lời nói với hợp đồng tạm thời.",
        change: "Công nhận tính pháp lý của hợp đồng lao động ký kết bằng phương tiện điện tử thông qua thông điệp dữ liệu theo pháp luật về giao dịch điện tử.",
        note: "Doanh nghiệp có thể áp dụng chữ ký điện tử / chữ ký số để ký kết từ xa hợp pháp."
      },
      {
        clause: "Điều 20 (Các loại hợp đồng lao động)",
        oldRule: "Tồn tại 3 loại hợp đồng: không xác định thời hạn, xác định thời hạn và hợp đồng mùa vụ dưới 12 tháng.",
        change: "Chỉ còn 2 loại hợp đồng: Không xác định thời hạn và Xác định thời hạn (tối đa 36 tháng). Bãi bỏ hoàn toàn hợp đồng mùa vụ.",
        note: "Cần chuyển đổi toàn bộ hợp đồng thuê ngoài nhân sự thời vụ sang hợp đồng xác định thời hạn."
      }
    ],
    // WF09: Phân tích tác động
    impactLevel: "high",
    affectedContractTypes: ["Dịch vụ", "Dân sự"],
    affectedDemoContractIds: ["demo-1"],
    impactAssessment: "Ảnh hưởng trực tiếp đến các hợp đồng dịch vụ thuê ngoài nhân sự (outsourcing) và điều khoản bảo mật nhân viên.",
    actionRequired: "Rà soát điều khoản phương thức giao kết và ký phụ lục chuẩn hóa chữ ký số cho các bên."
  },
  {
    id: "vb_7ZjZmYmLhoOh7yXdMBEdXg",
    code: "16/2020/TT-BCT",
    title: "Thông tư 16/2020/TT-BCT: Biểu mẫu Hợp đồng mua bán điện mẫu",
    issuer: "Bộ Công thương",
    issueDate: "2020-07-07",
    effectiveDate: "2020-08-20",
    field: "Biểu mẫu hợp đồng & Thương mại",
    source: "api.dulieuphapluat.vn (Thu thập tự động - WF07)",
    sourceUrl: "https://dulieuphapluat.vn/van-ban/thuong-mai-van-ban/thong-tu-162020tt-bct-30958.html",
    status: "Còn hiệu lực",
    // WF08: Tóm tắt & đối chiếu
    summary: "Quy định về Biểu giá chi phí tránh được và ban hành mẫu Hợp đồng mua bán điện mẫu bắt buộc áp dụng, quy định rõ cơ chế bảo đảm thực hiện hợp đồng và giải quyết tranh chấp.",
    keyChanges: [
      {
        clause: "Điều 5 & Phụ lục Biểu mẫu hợp đồng mẫu",
        oldRule: "Áp dụng theo biểu mẫu hợp đồng cũ tại Thông tư 44/2015/TT-BCT với mức phạt vi phạm cố định.",
        change: "Ban hành biểu mẫu hợp đồng mua bán điện mẫu cập nhật quy chuẩn đo đếm, thanh toán định kỳ và trách nhiệm bồi thường thiệt hại thực tế phát sinh.",
        note: "Đối chiếu các hợp đồng mua bán và cung cấp thiết bị năng lượng để bảo đảm tính tương thích với hợp đồng mẫu của Bộ Công thương."
      },
      {
        clause: "Điều 8 (Thỏa thuận giải quyết tranh chấp)",
        oldRule: "Chưa quy định chi tiết quy trình thương lượng hòa giải trước khi khởi kiện.",
        change: "Bắt buộc quy trình thông báo vi phạm bằng văn bản trong vòng 15 ngày làm việc trước khi áp dụng chế tài phạt vi phạm.",
        note: "Bổ sung thời hạn giải quyết khiếu nại trong phụ lục hợp đồng thương mại."
      }
    ],
    // WF09: Phân tích tác động
    impactLevel: "medium",
    affectedContractTypes: ["Thương mại"],
    affectedDemoContractIds: ["demo-2"],
    impactAssessment: "Tác động đến các hợp đồng cung cấp thiết bị và phụ tùng công nghiệp trong việc ràng buộc quy chuẩn biểu mẫu nghiệm thu.",
    actionRequired: "Kiểm tra mẫu biên bản bàn giao và điều khoản bảo hành trong hợp đồng thương mại demo-2."
  },
  {
    id: "vb_nGcE6BLDCUersSzz5yZraQ",
    code: "69/2019/NĐ-CP",
    title: "Nghị định 69/2019/NĐ-CP: Hợp đồng Xây dựng - Chuyển giao (BT)",
    issuer: "Chính phủ",
    issueDate: "2019-08-15",
    effectiveDate: "2019-10-01",
    field: "Hợp đồng đầu tư & Xây dựng",
    source: "api.dulieuphapluat.vn (Thu thập tự động - WF07)",
    sourceUrl: "https://dulieuphapluat.vn/van-ban/dau-tu-van-ban/nghi-dinh-692019nd-cp-50403.html",
    status: "Còn hiệu lực",
    // WF08: Tóm tắt & đối chiếu
    summary: "Quy định nguyên tắc sử dụng tài sản công để thanh toán cho Nhà đầu tư khi thực hiện Dự án đầu tư xây dựng công trình theo hình thức Hợp đồng BT.",
    keyChanges: [
      {
        clause: "Điều 6 (Nguyên tắc thanh toán hợp đồng)",
        oldRule: "Thanh toán giá trị hợp đồng BT căn cứ vào dự toán phê duyệt ban đầu mà không có cơ chế đối chiếu kiểm toán.",
        change: "Giá trị hợp đồng phải được xác định chuẩn xác qua kết quả đấu thầu hoặc kiểm toán nhà nước trước khi bàn giao tài sản hoàn vốn.",
        note: "Ràng buộc nghĩa vụ đối soát công nợ chặt chẽ giữa các bên."
      }
    ],
    // WF09: Phân tích tác động
    impactLevel: "low",
    affectedContractTypes: ["Dân sự", "Thương mại"],
    affectedDemoContractIds: [],
    impactAssessment: "Áp dụng cho các dự án hợp tác công tư hoặc các thỏa thuận liên danh nhà đầu tư.",
    actionRequired: "Theo dõi bổ sung nếu doanh nghiệp mở rộng tham gia các dự án đấu thầu công."
  }
];
