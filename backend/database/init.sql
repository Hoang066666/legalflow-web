-- =====================================================================
-- LEGALFLOW DATABASE INITIALIZATION SCRIPT (PostgreSQL)
-- Hệ thống tự động hóa pháp chế & Quản trị rủi ro hợp đồng
-- Hỗ trợ đầy đủ các luồng: WF07-WF09 (Pháp luật) & WF10-WF12 (Tuân thủ & Thời hạn)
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

-- 5. BẢNG CONTRACT_COMPLIANCE_CHECKS (Checklist tuân thủ hợp đồng - Kết quả từ WF10)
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
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT unique_contract_criteria UNIQUE (contract_id, criteria_id)
);

-- 6. BẢNG CONTRACT_OBLIGATIONS (Theo dõi thời hạn và nghĩa vụ hợp đồng - Quản trị bởi WF11)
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
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT unique_contract_obligation UNIQUE (contract_id, title)
);

-- 7. BẢNG CONTRACT_ALERTS (Tổng hợp cảnh báo rủi ro & báo cáo - Quản trị bởi WF12)
CREATE TABLE IF NOT EXISTS contract_alerts (
    id SERIAL PRIMARY KEY,
    alert_id VARCHAR(64) UNIQUE NOT NULL,
    contract_id VARCHAR(64) REFERENCES contracts(id) ON DELETE CASCADE,
    source VARCHAR(50) NOT NULL, -- 'compliance', 'deadline', 'law_change', 'contract_risk'
    severity VARCHAR(20) NOT NULL CHECK (severity IN ('critical', 'warning', 'info')),
    title VARCHAR(255) NOT NULL,
    financial_risk TEXT,
    legal_basis TEXT,
    recommendation TEXT,
    assigned_to VARCHAR(100),
    status VARCHAR(50) DEFAULT 'new' CHECK (status IN ('new', 'in_progress', 'resolved')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 8. BẢNG AUDIT_LOGS (Nhật ký xử lý tự động n8n)
CREATE TABLE IF NOT EXISTS system_audit_logs (
    id SERIAL PRIMARY KEY,
    workflow_code VARCHAR(20) NOT NULL,       -- 'WF07', 'WF08', 'WF09', 'WF10', 'WF11', 'WF12'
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
 'HỢP ĐỒNG DỊCH VỤ THIẾT KẾ WEBSITE\n\nĐiều 1: Phạm vi công việc\nThiết kế giao diện website thương mại điện tử, thu thập thông tin người dùng qua form đăng ký tài khoản.\n\nĐiều 2: Thanh toán\nThanh toán chia làm 3 đợt gắn liền với nghiệm thu tính năng. Đợt 1 tạm ứng 144.000.000 VNĐ trước ngày 08/11/2026.\n\nĐiều 3: Bảo mật & SHTT\nBên B cam kết giữ bí mật thông tin mã nguồn dự án trong thời hạn 2 năm.\n\nĐiều 4: Phạt vi phạm\nTrường hợp Bên B chậm tiến độ bàn giao, mức phạt vi phạm là 10% tổng giá trị hợp đồng.\n\nĐiều 5: Giải quyết tranh chấp\nMọi tranh chấp phát sinh được đưa ra Trung tâm Trọng tài Quốc tế Việt Nam (VIAC).'),

('demo-2', 'Hợp đồng cung cấp thiết bị', 'Đối tác Minh Họa B', 'Thương mại', 'signed', '2026-01-01', '2026-11-15',
 'HỢP ĐỒNG THƯƠNG MẠI MUA BÁN THIẾT BỊ\n\nĐiều 1: Bên B bàn giao máy chủ và thiết bị phần cứng theo danh mục phê duyệt.\nĐiều 2: Bảo hành thiết bị 24 tháng kể từ ngày ký biên bản bàn giao.\nĐiều 3: Phí bảo trì hàng tháng là 25.000.000 VNĐ, thanh toán vào ngày 04 hàng tháng.\nĐiều 4: Gia hạn hợp đồng phải thông báo bằng văn bản trước ít nhất 30 ngày.'),

('demo-3', 'Thỏa thuận bảo mật thông tin (NDA)', 'Đối tác Minh Họa C', 'Dân sự', 'signed', '2026-01-01', '2026-09-30',
 'THỎA THUẬN BẢO MẬT THÔNG TIN VÀ DỮ LIỆU\n\nĐiều 1: Phạm vi thông tin bảo mật\nThông tin kỹ thuật, bí mật kinh doanh và danh sách khách hàng của các bên.\n\nĐiều 2: Nghĩa vụ bảo mật\nKhông tiết lộ cho bên thứ ba khi chưa có văn bản đồng ý trong thời hạn 24 tháng sau thanh lý.')
ON CONFLICT (id) DO UPDATE
SET title = EXCLUDED.title, partner = EXCLUDED.partner, content = EXCLUDED.content;

-- Seed điều khoản chi tiết
INSERT INTO contract_clauses (contract_id, clause_number, clause_title, clause_content)
VALUES
('demo-1', 'Điều 1', 'Phạm vi công việc', 'Thiết kế giao diện website thương mại điện tử, thu thập thông tin người dùng qua form đăng ký tài khoản.'),
('demo-1', 'Điều 2', 'Thanh toán', 'Thanh toán chia làm 3 đợt gắn liền với nghiệm thu tính năng. Đợt 1 tạm ứng 144.000.000 VNĐ trước ngày 08/11/2026.'),
('demo-1', 'Điều 3', 'Bảo mật', 'Bên B cam kết giữ bí mật thông tin mã nguồn dự án trong thời hạn 2 năm.'),
('demo-1', 'Điều 4', 'Phạt vi phạm', 'Trường hợp Bên B chậm tiến độ bàn giao, mức phạt vi phạm là 10% tổng giá trị hợp đồng.'),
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

-- Seed kết quả phân tích tác động ban đầu (WF09)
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

-- Seed kết quả kiểm tra tuân thủ checklist (WF10)
INSERT INTO contract_compliance_checks (contract_id, criteria_id, category, title, status, evidence, law_reference, notes)
VALUES
('demo-1', 'C01', 'authority', 'Tư cách pháp lý và thông tin doanh nghiệp', 'pass', 'Thông tin bên A và bên B đầy đủ mã số thuế và trụ sở.', 'Điều 74, 92 BLDS 2015', 'Đã đối chiếu Cổng thông tin ĐKKD'),
('demo-1', 'C02', 'authority', 'Thẩm quyền của người ký hợp đồng', 'pass', 'Đại diện theo pháp luật (Tổng Giám đốc) trực tiếp ký.', 'Điều 137, 138 BLDS 2015', 'Có giấy ủy quyền nếu ký thay'),
('demo-1', 'C03', 'scope', 'Phạm vi công việc và sản phẩm bàn giao rõ ràng', 'pass', 'Mô tả cụ thể phạm vi thiết kế website TMĐT.', 'Điều 513 BLDS 2015', 'Đầy đủ phụ lục kỹ thuật'),
('demo-1', 'C04', 'scope', 'Quy trình và tiêu chuẩn nghiệm thu công việc', 'warning', 'Chưa có quy định về thời hạn phản hồi biên bản nghiệm thu (khuyến nghị 05 ngày).', 'Điều 517 BLDS 2015', 'Cần bổ sung thời hạn phản hồi'),
('demo-1', 'C05', 'finance', 'Đơn vị tiền tệ thanh toán hợp lệ (VNĐ)', 'pass', 'Giá trị hợp đồng tính bằng Đồng Việt Nam (VNĐ).', 'Điều 22 Pháp lệnh Ngoại hối', 'Tuân thủ ngoại hối'),
('demo-1', 'C06', 'finance', 'Tiến độ thanh toán và hóa đơn GTGT', 'pass', 'Thanh toán chia 3 đợt kèm hóa đơn GTGT điện tử.', 'Nghị định 123/2020/NĐ-CP', 'Đúng quy định hóa đơn'),
('demo-1', 'C07', 'penalty', 'Mức phạt vi phạm không vượt quá trần luật định (8%)', 'warning', 'Điều khoản ghi phạt 10% khi chậm tiến độ — vượt trần 8% theo Điều 301 Luật Thương mại 2005.', 'Điều 301 Luật Thương mại 2005', 'Nguy cơ phần phạt vượt quá bị vô hiệu'),
('demo-1', 'C08', 'penalty', 'Điều khoản bồi thường thiệt hại thực tế phát sinh', 'pass', 'Bồi thường căn cứ vào tổn thất thực tế trực tiếp.', 'Điều 302 Luật Thương mại 2005', 'Đúng luật'),
('demo-1', 'C09', 'confidentiality', 'Bảo mật thông tin và bí mật kinh doanh (NDA)', 'pass', 'Có điều khoản bảo mật thông tin trong 2 năm.', 'Điều 387 BLDS 2015', 'Đạt chuẩn'),
('demo-1', 'C10', 'confidentiality', 'Quyền sở hữu trí tuệ đối với sản phẩm tạo ra', 'pass', 'Bên thuê sở hữu toàn bộ mã nguồn sau khi thanh toán đủ.', 'Luật SHTT 2005 (sđ 2022)', 'Phân định rõ ràng'),
('demo-1', 'C11', 'dispute', 'Sự kiện bất khả kháng và thủ tục thông báo', 'pass', 'Quy định chi tiết và thời hạn thông báo 48h.', 'Điều 156 BLDS 2015', 'Đạt'),
('demo-1', 'C12', 'dispute', 'Cơ chế giải quyết tranh chấp hợp pháp', 'pass', 'Tranh chấp giải quyết tại Trọng tài Quốc tế Việt Nam (VIAC).', 'Luật Trọng tài thương mại 2010', 'Thỏa thuận trọng tài hợp lệ')
ON CONFLICT (contract_id, criteria_id) DO UPDATE
SET status = EXCLUDED.status, evidence = EXCLUDED.evidence;

-- Seed danh sách mốc thời hạn & nghĩa vụ hợp đồng (WF11)
INSERT INTO contract_obligations (contract_id, type, title, due_date, responsible_party, responsible_party_name, amount, clause_ref, urgency, status, notes)
VALUES
('demo-1', 'payment', 'Thanh toán Đợt 1 (Tạm ứng 30%)', '2026-11-08', 'internal', 'Bên mình (Bên thuê)', '144.000.000 VNĐ', 'Điều 2 — Tiến độ thanh toán', 'due_soon', 'pending', 'Cần nhận đề nghị thanh toán và hóa đơn điện tử.'),
('demo-1', 'deliverable', 'Bàn giao bản demo giao diện lần 1', '2026-11-20', 'partner', 'Công ty Minh Họa A', NULL, 'Điều 1 — Phạm vi công việc', 'upcoming', 'pending', 'Kèm kịch bản nghiệm thu tính năng.'),
('demo-1', 'deliverable', 'Biên bản nghiệm thu kỹ thuật tổng thể', '2026-12-15', 'internal', 'Bên mình (Đội ngũ IT & Pháp chế)', NULL, 'Điều 1 — Nghiệm thu', 'upcoming', 'pending', 'Thời hạn phản hồi kết quả nghiệm thu là 05 ngày.'),
('demo-2', 'payment', 'Thanh toán phí bảo trì định kỳ Tháng 11/2026', '2026-11-04', 'internal', 'Phòng Kế toán — Bên mình', '25.000.000 VNĐ', 'Điều 3 — Phí dịch vụ hàng tháng', 'overdue', 'pending', 'Đã nhận biên bản bảo trì tháng 10 nhưng kế toán đang chờ đối soát hóa đơn.'),
('demo-2', 'warranty', 'Báo cáo kiểm tra định kỳ hạ tầng quý 4', '2026-11-25', 'partner', 'Đối tác Minh Họa B', NULL, 'Điều 2 — Bảo hành & Bảo trì', 'upcoming', 'pending', 'Kiểm tra tải thiết bị và bảo dưỡng phần cứng.'),
('demo-2', 'renewal', 'Thông báo ý định gia hạn hợp đồng năm 2027', '2026-12-01', 'internal', 'Phòng Pháp chế & Mua sắm', NULL, 'Điều 4 — Điều khoản gia hạn', 'upcoming', 'pending', 'Phải gửi văn bản trước 30 ngày nếu không hợp đồng tự động gia hạn.'),
('demo-3', 'compliance', 'Rà soát danh mục tài sản dữ liệu chia sẻ', '2026-10-28', 'internal', 'Trưởng nhóm Dữ liệu & Pháp chế', NULL, 'Điều 2 — Nghĩa vụ bảo mật', 'completed', 'completed', 'Đã hoàn tất lập biên bản bàn giao và thu hồi quyền truy cập.')
ON CONFLICT (contract_id, title) DO UPDATE
SET due_date = EXCLUDED.due_date, urgency = EXCLUDED.urgency, status = EXCLUDED.status;

-- Seed danh sách cảnh báo điều hành & rủi ro (WF12)
INSERT INTO contract_alerts (alert_id, contract_id, source, severity, title, financial_risk, legal_basis, recommendation, assigned_to, status)
VALUES
('ALT-001', 'demo-1', 'compliance', 'critical', 'Mức phạt vi phạm 10% vượt quá trần luật định 8%', '48.000.000 VNĐ (Nguy cơ điều khoản phạt bị vô hiệu khi khởi kiện)', 'Điều 301 Luật Thương mại 2005 & Án lệ số 42/2021/AL', 'Ký Phụ lục sửa đổi điều khoản phạt vi phạm về đúng mức 8% giá trị phần nghĩa vụ bị vi phạm.', 'Hoàng (Phòng Pháp chế)', 'new'),
('ALT-002', 'demo-2', 'deadline', 'critical', 'Quá hạn thanh toán phí dịch vụ Tháng 11/2026', '25.000.000 VNĐ gốc + Lãi chậm trả theo lãi suất nợ quá hạn bình quân', 'Điều 3 Hợp đồng & Điều 306 Luật Thương mại (Lãi chậm trả)', 'Thúc đẩy Kế toán đối soát hóa đơn điện tử và chuyển khoản ngay trong ngày làm việc tiếp theo.', 'Phòng Kế toán & Hoàng (Pháp chế)', 'in_progress'),
('ALT-003', 'demo-1', 'deadline', 'warning', 'Sắp đến hạn thanh toán Đợt 1 (Tạm ứng 30% sau 3 ngày)', '144.000.000 VNĐ', 'Điều 2 Hợp đồng & Nghị định 123/2020/NĐ-CP về hóa đơn chứng từ', 'Gửi email tự động nhắc nhở đối tác xuất hóa đơn để kế toán chuẩn bị lệnh chuyển tiền.', 'Hoàng (Pháp chế)', 'new'),
('ALT-004', 'demo-2', 'deadline', 'warning', 'Cần gửi thông báo gia hạn/thanh lý hợp đồng trước ngày 01/12/2026', '300.000.000 VNĐ (Phí dịch vụ cả năm nếu bị tự động gia hạn)', 'Điều 4 Hợp đồng — Điều kiện gia hạn tự động', 'Lấy ý kiến bộ phận IT nội bộ về chất lượng dịch vụ trước ngày 20/11 để kịp ra quyết định.', 'Ban Mua sắm & Hoàng (Pháp chế)', 'new'),
('ALT-005', 'demo-3', 'compliance', 'info', 'Thời hạn bảo mật dữ liệu kéo dài 2 năm sau thanh lý hợp đồng', 'Rủi ro rò rỉ dữ liệu nghiên cứu độc quyền', 'Điều 387 Bộ luật Dân sự 2015 & Luật An ninh mạng 2018', 'Lưu trữ hồ sơ chứng minh thu hồi quyền truy cập API vào kho tài liệu an toàn.', 'Đội ngũ Bảo mật & Pháp chế', 'resolved')
ON CONFLICT (alert_id) DO UPDATE
SET severity = EXCLUDED.severity, financial_risk = EXCLUDED.financial_risk;
