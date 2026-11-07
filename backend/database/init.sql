-- =====================================================================
-- LEGALFLOW DATABASE INITIALIZATION SCRIPT (PostgreSQL)
-- Quản trị tuân thủ pháp lý & Phân tích tác động hợp đồng (WF07, WF08, WF09)
-- =====================================================================

-- Bật extension UUID nếu cần
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. BẢNG CONTRACTS (Hợp đồng đang quản lý trong hệ thống)
CREATE TABLE IF NOT EXISTS contracts (
    id VARCHAR(64) PRIMARY KEY,
    title VARCHAR(255) NOT NULL,
    partner VARCHAR(255) NOT NULL,
    type VARCHAR(100) NOT NULL,               -- 'Dịch vụ', 'Thương mại', 'Dân sự', 'Lao động'
    stage VARCHAR(50) NOT NULL DEFAULT 'draft',-- 'draft', 'signed', 'in_progress'
    start_date DATE,
    end_date DATE,
    content TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 2. BẢNG CONTRACT_CLAUSES (Điều khoản hợp đồng chi tiết - Đầu vào từ WF02)
CREATE TABLE IF NOT EXISTS contract_clauses (
    id SERIAL PRIMARY KEY,
    contract_id VARCHAR(64) NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
    clause_number VARCHAR(50),
    clause_title VARCHAR(255) NOT NULL,
    clause_content TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 3. BẢNG LAWS (Văn bản quy phạm pháp luật - Quản trị bởi WF07 & WF08)
CREATE TABLE IF NOT EXISTS laws (
    id VARCHAR(64) PRIMARY KEY,
    code VARCHAR(100) NOT NULL UNIQUE,       -- vd: '13/2023/NĐ-CP', '31/2024/QH15'
    title TEXT NOT NULL,
    issuer VARCHAR(255),                     -- 'Chính phủ', 'Quốc hội', 'Bộ Tư pháp'
    issue_date DATE,
    effective_date DATE,
    field VARCHAR(100),                      -- 'Công nghệ & Dữ liệu', 'Bất động sản & Đất đai', 'Lao động & Tiền lương'
    source VARCHAR(255),                     -- Nguồn thu thập từ WF07
    status VARCHAR(50) DEFAULT 'Đang có hiệu lực',
    summary TEXT,                            -- Tóm tắt Executive Summary từ WF08
    key_changes JSONB DEFAULT '[]'::jsonb,   -- Mảng các điểm mới & đối chiếu quy định cũ
    content TEXT,                            -- Toàn văn văn bản sạch
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 4. BẢNG CONTRACT_LAW_IMPACTS (Phân tích tác động hợp đồng - Kết quả từ WF09)
CREATE TABLE IF NOT EXISTS contract_law_impacts (
    id SERIAL PRIMARY KEY,
    law_id VARCHAR(64) NOT NULL REFERENCES laws(id) ON DELETE CASCADE,
    contract_id VARCHAR(64) NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
    risk_level VARCHAR(20) NOT NULL CHECK (risk_level IN ('HIGH', 'MEDIUM', 'LOW')),
    matched_clause VARCHAR(255),
    impact_assessment TEXT NOT NULL,
    action_required TEXT,
    addendum_sample TEXT,
    status VARCHAR(50) DEFAULT 'PENDING_REVIEW', -- 'PENDING_REVIEW', 'ADDENDUM_DRAFTED', 'RESOLVED'
    scanned_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT unique_law_contract UNIQUE (law_id, contract_id)
);

-- 5. BẢNG AUDIT_LOGS (Nhật ký xử lý tự động n8n)
CREATE TABLE IF NOT EXISTS system_audit_logs (
    id SERIAL PRIMARY KEY,
    workflow_code VARCHAR(20) NOT NULL,       -- 'WF07', 'WF08', 'WF09'
    event_type VARCHAR(100) NOT NULL,
    status VARCHAR(50) NOT NULL,              -- 'SUCCESS', 'FAILED', 'WARNING'
    message TEXT,
    payload JSONB,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- =====================================================================
-- DỮ LIỆU KHỞI TẠO CHUẨN ĐỒ ÁN (SEED DATA)
-- =====================================================================

-- Seed hợp đồng mẫu
INSERT INTO contracts (id, title, partner, type, stage, start_date, end_date, content)
VALUES
('demo-1', 'Hợp đồng thiết kế website', 'Công ty Minh Họa A', 'Dịch vụ', 'draft', '2026-11-01', '2027-04-30',
 'HỢP ĐỒNG DỊCH VỤ THIẾT KẾ WEBSITE\n\nĐiều 1: Phạm vi công việc\nThiết kế giao diện website thương mại điện tử, thu thập thông tin người dùng qua form đăng ký tài khoản.\n\nĐiều 2: Thanh toán\nThanh toán chia làm 3 đợt gắn liền với nghiệm thu tính năng.\n\nĐiều 3: Bảo mật\nBên B cam kết giữ bí mật thông tin mã nguồn dự án.'),

('demo-2', 'Hợp đồng cung cấp thiết bị', 'Đối tác Minh Họa B', 'Thương mại', 'signed', '2026-01-01', '2026-11-15',
 'HỢP ĐỒNG THƯƠNG MẠI MUA BÁN THIẾT BỊ\n\nĐiều 1: Bên B bàn giao máy chủ và thiết bị phần cứng theo danh mục phê duyệt.\nĐiều 2: Bảo hành thiết bị 24 tháng kể từ ngày ký biên bản bàn giao.'),

('demo-3', 'Thỏa thuận bảo mật thông tin (NDA)', 'Đối tác Minh Họa C', 'Dân sự', 'signed', '2026-01-01', '2026-09-30',
 'THỎA THUẬN BẢO MẬT THÔNG TIN VÀ DỮ LIỆU\n\nĐiều 1: Phạm vi thông tin bảo mật\nThông tin kỹ thuật, bí mật kinh doanh và danh sách khách hàng của các bên.\n\nĐiều 2: Nghĩa vụ bảo mật\nKhông tiết lộ cho bên thứ ba khi chưa có văn bản đồng ý.')
ON CONFLICT (id) DO NOTHING;

-- Seed điều khoản chi tiết
INSERT INTO contract_clauses (contract_id, clause_number, clause_title, clause_content)
VALUES
('demo-1', 'Điều 1', 'Phạm vi công việc', 'Thiết kế giao diện website thương mại điện tử, thu thập thông tin người dùng qua form đăng ký tài khoản.'),
('demo-1', 'Điều 2', 'Thanh toán', 'Thanh toán chia làm 3 đợt gắn liền với nghiệm thu tính năng.'),
('demo-1', 'Điều 3', 'Bảo mật', 'Bên B cam kết giữ bí mật thông tin mã nguồn dự án.'),
('demo-2', 'Điều 1', 'Đối tượng hợp đồng', 'Bên B bàn giao máy chủ và thiết bị phần cứng theo danh mục phê duyệt.'),
('demo-3', 'Điều 1', 'Phạm vi bảo mật', 'Thông tin kỹ thuật, bí mật kinh doanh và danh sách khách hàng của các bên.')
ON CONFLICT DO NOTHING;

-- Seed văn bản luật
INSERT INTO laws (id, code, title, issuer, issue_date, effective_date, field, source, summary, key_changes, content)
VALUES
('law-1', '13/2023/NĐ-CP', 'Nghị định về Bảo vệ dữ liệu cá nhân', 'Chính phủ', '2023-04-17', '2023-07-01',
 'Công nghệ & Dữ liệu', 'Cổng TTĐT Chính phủ (Thu thập tự động - WF07)',
 'Quy định chi tiết quyền và nghĩa vụ của chủ thể dữ liệu, bên kiểm soát và bên xử lý dữ liệu cá nhân trong các giao dịch thương mại và dịch vụ.',
 '[{"clause":"Điều 9, 13","oldRule":"Chưa có quy định bắt buộc về mẫu chấp thuận xử lý dữ liệu độc lập.","change":"Bắt buộc phải có sự đồng ý rõ ràng, tự nguyện của chủ thể dữ liệu trước khi thu thập, xử lý hoặc chia sẻ với bên thứ ba.","note":"Cần cập nhật điều khoản bảo mật thông tin trong hợp đồng dịch vụ công nghệ."},{"clause":"Điều 24","oldRule":"Doanh nghiệp không có nghĩa vụ lập hồ sơ DPIA.","change":"Lập hồ sơ đánh giá tác động xử lý dữ liệu cá nhân (DPIA) và lưu giữ tại doanh nghiệp.","note":"Bổ sung nghĩa vụ phối hợp lập hồ sơ giữa bên thuê và bên cung cấp dịch vụ."}]'::jsonb,
 'TOÀN VĂN NGHỊ ĐỊNH 13/2023/NĐ-CP VỀ BẢO VỆ DỮ LIỆU CÁ NHÂN...'),

('law-2', '31/2024/QH15', 'Luật Đất đai năm 2024', 'Quốc hội', '2024-01-18', '2024-08-01',
 'Bất động sản & Đất đai', 'Thư viện Pháp luật (Thu thập - WF07)',
 'Thay thế Luật Đất đai 2013, bỏ khung giá đất, ban hành bảng giá đất hàng năm sát giá thị trường.',
 '[{"clause":"Điều 159","oldRule":"Áp dụng khung giá đất cố định định kỳ 5 năm một lần.","change":"Bỏ khung giá đất định kỳ 5 năm, ban hành bảng giá đất hàng năm sát giá thị trường.","note":"Ảnh hưởng đến định giá tiền thuê đất và chi phí bồi thường trong hợp đồng dài hạn."}]'::jsonb,
 'TOÀN VĂN LUẬT ĐẤT ĐAI SỐ 31/2024/QH15...'),

('law-3', '45/2019/QH14', 'Bộ luật Lao động năm 2019', 'Quốc hội', '2019-11-20', '2021-01-01',
 'Lao động & Tiền lương', 'Cơ sở dữ liệu Quốc gia (Thu thập - WF07)',
 'Quy định tiêu chuẩn lao động, quyền và nghĩa vụ các bên, công nhận tính pháp lý của hợp đồng lao động điện tử.',
 '[{"clause":"Điều 14","oldRule":"Chưa có khung pháp lý công nhận hợp đồng lao động điện tử.","change":"Công nhận tính pháp lý của hợp đồng lao động ký kết bằng phương tiện điện tử.","note":"Áp dụng chữ ký điện tử hợp pháp để tối ưu quy trình ký kết."}]'::jsonb,
 'TOÀN VĂN BỘ LUẬT LAO ĐỘNG SỐ 45/2019/QH14...')
ON CONFLICT (code) DO UPDATE
SET summary = EXCLUDED.summary, key_changes = EXCLUDED.key_changes;

-- Seed kết quả phân tích tác động ban đầu
INSERT INTO contract_law_impacts (law_id, contract_id, risk_level, matched_clause, impact_assessment, action_required, addendum_sample)
VALUES
('law-1', 'demo-1', 'HIGH', 'Điều 1: Phạm vi công việc',
 'Hợp đồng có xử lý biểu mẫu người dùng nhưng thiếu điều khoản bảo vệ dữ liệu cá nhân theo Nghị định 13.',
 'Ký phụ lục hợp đồng bổ sung cam kết bảo vệ dữ liệu cá nhân theo Nghị định 13/2023/NĐ-CP.',
 'Điều bổ sung: Các bên cam kết tuân thủ nghiêm ngặt quy định về bảo vệ dữ liệu cá nhân theo Nghị định 13/2023/NĐ-CP.'),

('law-1', 'demo-3', 'HIGH', 'Điều 1: Phạm vi thông tin bảo mật',
 'Thỏa thuận bảo mật chỉ quy định bí mật kinh doanh, chưa quy định cơ chế bảo vệ dữ liệu cá nhân nhạy cảm.',
 'Rà soát danh mục thông tin bảo mật để bổ sung mục dữ liệu cá nhân.',
 'Điều bổ sung: Dữ liệu cá nhân của các bên được quản lý theo cấp độ bảo vệ bí mật kinh doanh cao nhất.')
ON CONFLICT (law_id, contract_id) DO NOTHING;
