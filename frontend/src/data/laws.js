// Dữ liệu mô phỏng văn bản pháp luật và phân tích tác động cho WF07, WF08, WF09.
// Thành viên 3: Sang (Theo dõi pháp luật)

export const demoLaws = [
  {
    id: 'law-1',
    code: '13/2023/NĐ-CP',
    title: 'Nghị định về Bảo vệ dữ liệu cá nhân',
    issuer: 'Chính phủ',
    issueDate: '2023-04-17',
    effectiveDate: '2023-07-01',
    field: 'Công nghệ & Dữ liệu',
    source: 'Cổng TTĐT Chính phủ (Thu thập tự động - WF07)',
    status: 'Đang có hiệu lực',
    // WF08: Tóm tắt & đối chiếu
    summary: 'Quy định chi tiết quyền và nghĩa vụ của chủ thể dữ liệu, bên kiểm soát và bên xử lý dữ liệu cá nhân trong các giao dịch thương mại và dịch vụ.',
    keyChanges: [
      {
        clause: 'Điều 9, 13',
        change: 'Bắt buộc phải có sự đồng ý rõ ràng của chủ thể dữ liệu trước khi thu thập, xử lý hoặc chia sẻ với bên thứ ba.',
        note: 'Cần cập nhật điều khoản bảo mật thông tin trong hợp đồng dịch vụ công nghệ.'
      },
      {
        clause: 'Điều 24',
        change: 'Lập hồ sơ đánh giá tác động xử lý dữ liệu cá nhân và lưu giữ tại doanh nghiệp.',
        note: 'Bổ sung nghĩa vụ phối hợp lập hồ sơ giữa bên thuê và bên cung cấp dịch vụ.'
      }
    ],
    // WF09: Phân tích tác động
    impactLevel: 'high', // high | medium | low
    affectedContractTypes: ['Dịch vụ', 'Dân sự'],
    affectedDemoContractIds: ['demo-1', 'demo-3'],
    impactAssessment: 'Các hợp đồng dịch vụ công nghệ (như thiết kế web) và thỏa thuận bảo mật có thu thập thông tin người dùng bắt buộc phải rà soát bổ sung điều khoản xử lý dữ liệu cá nhân.',
    actionRequired: 'Rà soát hợp đồng demo-1 và demo-3; cập nhật phụ lục cam kết tuân thủ Nghị định 13.'
  },
  {
    id: 'law-2',
    code: '31/2024/QH15',
    title: 'Luật Đất đai năm 2024',
    issuer: 'Quốc hội',
    issueDate: '2024-01-18',
    effectiveDate: '2024-08-01',
    field: 'Bất động sản & Đất đai',
    source: 'Thư viện Pháp luật (Thu thập - WF07)',
    status: 'Đang có hiệu lực',
    // WF08: Tóm tắt & đối chiếu
    summary: 'Thay thế Luật Đất đai 2013, bỏ khung giá đất, quy định chi tiết về chuyển nhượng, cho thuê đất và bồi thường tái định cư.',
    keyChanges: [
      {
        clause: 'Điều 159',
        change: 'Bỏ khung giá đất định kỳ 5 năm, ban hành bảng giá đất hàng năm sát giá thị trường.',
        note: 'Ảnh hưởng đến định giá tiền thuê đất và chi phí bồi thường trong hợp đồng dài hạn.'
      },
      {
        clause: 'Điều 45',
        change: 'Quy định điều kiện chặt chẽ hơn về chuyển nhượng quyền sử dụng đất trong các dự án đầu tư.',
        note: 'Cần thẩm định kỹ tính pháp lý quyền thuê tài sản gắn liền với đất.'
      }
    ],
    // WF09: Phân tích tác động
    impactLevel: 'medium',
    affectedContractTypes: ['Thương mại'],
    affectedDemoContractIds: [],
    impactAssessment: 'Không tác động trực tiếp đến các hợp đồng mua bán thiết bị hiện tại, nhưng cần chú ý nếu mở rộng hợp đồng thuê kho bãi hoặc địa điểm.',
    actionRequired: 'Theo dõi các thông tư hướng dẫn thi hành tiếp theo.'
  },
  {
    id: 'law-3',
    code: '45/2019/QH14',
    title: 'Bộ luật Lao động năm 2019',
    issuer: 'Quốc hội',
    issueDate: '2019-11-20',
    effectiveDate: '2021-01-01',
    field: 'Lao động & Tiền lương',
    source: 'Cơ sở dữ liệu Quốc gia (Thu thập - WF07)',
    status: 'Đang có hiệu lực',
    // WF08: Tóm tắt & đối chiếu
    summary: 'Quy định tiêu chuẩn lao động, quyền và nghĩa vụ của người lao động và người sử dụng lao động, điều chỉnh hợp đồng lao động điện tử.',
    keyChanges: [
      {
        clause: 'Điều 14',
        change: 'Công nhận tính pháp lý của hợp đồng lao động ký kết bằng phương tiện điện tử.',
        note: 'Áp dụng chữ ký điện tử hợp pháp để tối ưu quy trình ký kết nội bộ.'
      },
      {
        clause: 'Điều 20',
        change: 'Chỉ còn 2 loại hợp đồng lao động: không xác định thời hạn và xác định thời hạn (tối đa 36 tháng).',
        note: 'Loại bỏ hình thức hợp đồng mùa vụ dưới 12 tháng.'
      }
    ],
    // WF09: Phân tích tác động
    impactLevel: 'low',
    affectedContractTypes: ['Dịch vụ'],
    affectedDemoContractIds: ['demo-1'],
    impactAssessment: 'Cần lưu ý phân biệt hợp đồng dịch vụ thuê ngoài (outsourcing) với quan hệ lao động trá hình theo định nghĩa mới.',
    actionRequired: 'Đảm bảo điều khoản hợp đồng dịch vụ không quy định việc quản lý, điều hành nhân sự như người lao động.'
  }
];

