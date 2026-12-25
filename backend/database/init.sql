-- =====================================================================
-- LEGALFLOW DATABASE INITIALIZATION SCRIPT (PostgreSQL)
-- Hệ thống tự động hóa pháp chế & Quản trị rủi ro hợp đồng
-- Hỗ trợ đầy đủ các luồng: WF07-WF09 (Pháp luật) & WF10-WF12 (Tuân thủ & Thời hạn)
-- =====================================================================

-- PostgreSQL 13+ built-in gen_random_uuid() is available if needed without external extensions

CREATE TABLE IF NOT EXISTS users (
    id VARCHAR(64) PRIMARY KEY,
    username VARCHAR(80) UNIQUE NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    full_name VARCHAR(255) NOT NULL,
    role VARCHAR(30) NOT NULL DEFAULT 'user' CHECK (role IN ('admin', 'user')),
    department VARCHAR(150) DEFAULT 'Phòng Pháp chế',
    password_hash TEXT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS user_sessions (
    token_hash VARCHAR(128) PRIMARY KEY,
    user_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    user_agent TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS auth_rate_limits (
    bucket_key VARCHAR(64) PRIMARY KEY,
    attempts INTEGER NOT NULL,
    window_started_at TIMESTAMP WITH TIME ZONE NOT NULL,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_auth_rate_limits_expires ON auth_rate_limits(expires_at);

-- 1. BẢNG CONTRACTS (Hợp đồng đang quản lý trong hệ thống)
CREATE TABLE IF NOT EXISTS contracts (
    id VARCHAR(64) PRIMARY KEY,
    user_id VARCHAR(64) REFERENCES users(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    partner VARCHAR(255) NOT NULL,
    type VARCHAR(100) NOT NULL,               -- 'Dịch vụ', 'Thương mại', 'Dân sự', 'Lao động'
    stage VARCHAR(50) NOT NULL DEFAULT 'draft',-- 'draft', 'in_progress', 'signed', 'archived', 'terminated'
    start_date DATE,
    end_date DATE,
    content TEXT,
    contract_value NUMERIC,
    currency VARCHAR(20) DEFAULT 'VND',
    risk_level VARCHAR(20) DEFAULT 'LOW',
    summary TEXT,
    created_by VARCHAR(100),
    updated_by VARCHAR(100),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_contracts_user_id ON contracts(user_id);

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
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 2. BẢNG CONTRACT_CLAUSES (Điều khoản hợp đồng chi tiết - Đầu vào từ WF02)
CREATE TABLE IF NOT EXISTS contract_clauses (
    id SERIAL PRIMARY KEY,
    contract_id VARCHAR(64) NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
    clause_number VARCHAR(50),
    clause_title VARCHAR(255) NOT NULL,
    clause_content TEXT NOT NULL,
    start_line INTEGER,
    end_line INTEGER,
    risk_level VARCHAR(20) DEFAULT 'LOW',
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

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
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT unique_contract_version UNIQUE (contract_id, version_number)
);

CREATE TABLE IF NOT EXISTS contract_risk_reviews (
    id VARCHAR(64) PRIMARY KEY,
    contract_id VARCHAR(64) NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
    issues JSONB NOT NULL DEFAULT '[]'::jsonb,
    summary JSONB NOT NULL DEFAULT '{}'::jsonb,
    overall_risk VARCHAR(20) NOT NULL DEFAULT 'LOW',
    model_name VARCHAR(100),
    notes TEXT,
    reviewed_by VARCHAR(100),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 3. BẢNG LAWS (Văn bản quy phạm pháp luật - Quản trị bởi WF07 & WF08)
CREATE TABLE IF NOT EXISTS laws (
    id VARCHAR(64) PRIMARY KEY,
    user_id VARCHAR(64) REFERENCES users(id) ON DELETE CASCADE,
    code VARCHAR(100) NOT NULL,              -- vd: '13/2023/NĐ-CP', '31/2024/QH15'
    title TEXT NOT NULL,
    issuer VARCHAR(255),                     -- 'Chính phủ', 'Quốc hội', 'Bộ Tư pháp'
    issue_date DATE,
    effective_date DATE,
    field VARCHAR(100),                      -- 'Công nghệ & Dữ liệu', 'Bất động sản & Đất đai', 'Lao động & Tiền lương'
    source VARCHAR(255),                     -- Nguồn thu thập từ WF07
    source_url TEXT,
    status VARCHAR(100) DEFAULT 'Chưa xác định',
    summary TEXT,                            -- Tóm tắt Executive Summary từ WF08
    key_changes JSONB DEFAULT '[]'::jsonb,   -- Mảng các điểm mới & đối chiếu quy định cũ
    summary_status VARCHAR(30) NOT NULL DEFAULT 'NOT_SUMMARIZED',
    summary_updated_at TIMESTAMP WITH TIME ZONE,
    research_summary TEXT,                   -- Tóm tắt tra cứu từ Tavily (WF07)
    research_content TEXT,                   -- Nội dung trích xuất từ các nguồn Tavily
    research_sources JSONB NOT NULL DEFAULT '[]'::jsonb,
    content_status VARCHAR(30) NOT NULL DEFAULT 'PREVIEW_ONLY',
    content TEXT,                            -- Toàn văn văn bản sạch
    impact_level VARCHAR(20) NOT NULL DEFAULT 'unassessed',
    action_required TEXT,
    affected_contract_types JSONB DEFAULT '[]'::jsonb,
    affected_demo_contract_ids JSONB DEFAULT '[]'::jsonb,
    impact_assessment TEXT,
    api_payload JSONB,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_laws_user_code ON laws (COALESCE(user_id, ''), code);
CREATE INDEX IF NOT EXISTS idx_laws_user_id ON laws(user_id);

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
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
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

CREATE TABLE IF NOT EXISTS contract_compliance_meta (
    contract_id VARCHAR(64) PRIMARY KEY REFERENCES contracts(id) ON DELETE CASCADE,
    general_note TEXT,
    updated_by VARCHAR(100),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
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
    alert_id VARCHAR(64) NOT NULL,
    user_id VARCHAR(64) REFERENCES users(id) ON DELETE CASCADE,
    contract_id VARCHAR(64) REFERENCES contracts(id) ON DELETE CASCADE,
    source VARCHAR(50) NOT NULL, -- 'compliance', 'deadline', 'law_change', 'contract_risk', 'declaration'
    severity VARCHAR(20) NOT NULL CHECK (severity IN ('critical', 'warning', 'info')),
    title VARCHAR(255) NOT NULL,
    description TEXT,
    financial_risk TEXT,
    legal_basis TEXT,
    recommendation TEXT,
    assigned_to VARCHAR(100),
    status VARCHAR(50) DEFAULT 'new' CHECK (status IN ('new', 'in_progress', 'resolved', 'dismissed')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_contract_alerts_user_alert_id ON contract_alerts (COALESCE(user_id, ''), alert_id);
CREATE INDEX IF NOT EXISTS idx_contract_alerts_user_id ON contract_alerts(user_id);

-- 8. BẢNG AUDIT_LOGS (Nhật ký xử lý tự động n8n)
CREATE TABLE IF NOT EXISTS system_audit_logs (
    id BIGSERIAL PRIMARY KEY,
    user_id VARCHAR(64) REFERENCES users(id) ON DELETE CASCADE,
    workflow_code VARCHAR(20) NOT NULL,       -- 'WF01'..'WF14'
    event_type VARCHAR(100) NOT NULL,
    status VARCHAR(50) NOT NULL,              -- 'SUCCESS', 'FAILED', 'WARNING'
    message TEXT,
    payload JSONB,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id ON system_audit_logs(user_id);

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
    started_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    finished_at TIMESTAMP WITH TIME ZONE
);

CREATE INDEX IF NOT EXISTS idx_workflow_runs_user_id ON workflow_runs(user_id);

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
INSERT INTO contract_alerts (alert_id, contract_id, source, severity, title, description, financial_risk, legal_basis, recommendation, assigned_to, status)
VALUES
('ALT-001', 'demo-1', 'compliance', 'critical', 'Mức phạt vi phạm 10% vượt quá trần luật định 8%', 'Điều 4 của Hợp đồng thiết kế website quy định phạt 10% tổng giá trị hợp đồng khi chậm bàn giao, vượt trần tối đa 8% phần nghĩa vụ bị vi phạm.', '48.000.000 VNĐ (Nguy cơ điều khoản phạt bị vô hiệu khi khởi kiện)', 'Điều 301 Luật Thương mại 2005 & Án lệ số 42/2021/AL', 'Ký Phụ lục sửa đổi điều khoản phạt vi phạm về đúng mức 8% giá trị phần nghĩa vụ bị vi phạm.', 'Hoàng (Phòng Pháp chế)', 'new'),
('ALT-002', 'demo-2', 'deadline', 'critical', 'Quá hạn thanh toán phí dịch vụ Tháng 11/2026', 'Khoản thanh toán phí bảo trì 25.000.000 VNĐ đã vượt mốc hạn ngày 04/11/2026 nhưng chưa xác nhận chuyển khoản.', '25.000.000 VNĐ gốc + Lãi chậm trả theo lãi suất nợ quá hạn bình quân', 'Điều 3 Hợp đồng & Điều 306 Luật Thương mại (Lãi chậm trả)', 'Thúc đẩy Kế toán đối soát hóa đơn điện tử và chuyển khoản ngay trong ngày làm việc tiếp theo.', 'Phòng Kế toán & Hoàng (Pháp chế)', 'in_progress'),
('ALT-003', 'demo-1', 'deadline', 'warning', 'Sắp đến hạn thanh toán Đợt 1 (Tạm ứng 30% sau 3 ngày)', 'Theo Điều 2 hợp đồng, Bên thuê cần thanh toán tạm ứng đợt 1 trước 08/11/2026 để kích hoạt tiến độ.', '144.000.000 VNĐ', 'Điều 2 Hợp đồng & Nghị định 123/2020/NĐ-CP về hóa đơn chứng từ', 'Gửi email tự động nhắc nhở đối tác xuất hóa đơn để kế toán chuẩn bị lệnh chuyển tiền.', 'Hoàng (Pháp chế)', 'new'),
('ALT-004', 'demo-2', 'deadline', 'warning', 'Cần gửi thông báo gia hạn/thanh lý hợp đồng trước ngày 01/12/2026', 'Điều 4 yêu cầu thông báo bằng văn bản trước tối thiểu 30 ngày nếu không muốn gia hạn tự động năm 2027.', '300.000.000 VNĐ (Phí dịch vụ cả năm nếu bị tự động gia hạn)', 'Điều 4 Hợp đồng — Điều kiện gia hạn tự động', 'Lấy ý kiến bộ phận IT nội bộ về chất lượng dịch vụ trước ngày 20/11 để kịp ra quyết định.', 'Ban Mua sắm & Hoàng (Pháp chế)', 'new'),
('ALT-005', 'demo-3', 'compliance', 'info', 'Thời hạn bảo mật dữ liệu kéo dài 2 năm sau thanh lý hợp đồng', 'Các bên cần duy trì kiểm soát truy cập dữ liệu bí mật kinh doanh trong suốt 24 tháng kể từ ngày thanh lý.', 'Rủi ro rò rỉ dữ liệu nghiên cứu độc quyền', 'Điều 387 Bộ luật Dân sự 2015 & Luật An ninh mạng 2018', 'Lưu trữ hồ sơ chứng minh thu hồi quyền truy cập API vào kho tài liệu an toàn.', 'Đội ngũ Bảo mật & Pháp chế', 'resolved')
ON CONFLICT (COALESCE(user_id, ''), alert_id) DO UPDATE
SET severity = EXCLUDED.severity, description = EXCLUDED.description, financial_risk = EXCLUDED.financial_risk;

-- =====================================================================
-- BỔ SUNG BẢNG CHO CỤM WF04 - WF06 (SOẠN THẢO, TÓM TẮT & SO SÁNH HĐ)
-- =====================================================================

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
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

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
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_contract_drafts_user_id ON contract_drafts(user_id);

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
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_contract_summaries_user_id ON contract_summaries(user_id);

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
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_contract_comparisons_user_id ON contract_comparisons(user_id);

INSERT INTO contract_templates (id, name, contract_type, template_content, placeholders, required_fields)
VALUES (
    'TPL-SERVICE-01',
    'Hợp đồng Cung cấp Dịch vụ Phần mềm Chuẩn',
    'SERVICE',
    E'CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM\nĐộc lập - Tự do - Hạnh phúc\n\nHỢP ĐỒNG CUNG CẤP DỊCH VỤ\n\nBên A (Bên sử dụng dịch vụ): {{partyA}}\nBên B (Bên cung cấp dịch vụ): {{partyB}}\n\nĐiều 1: Nội dung dịch vụ\n{{scope}}\n\nĐiều 2: Giá trị hợp đồng và thanh toán\nTổng giá trị hợp đồng: {{contractValue}}. Phương thức thanh toán: {{paymentTerms}}.\n\nĐiều 3: Thời hạn thực hiện\nTừ ngày {{startDate}} đến ngày {{endDate}}.\n\nĐiều 4: Bảo mật và phạt vi phạm\nCác bên cam kết bảo mật thông tin. Mức phạt vi phạm tối đa 8% giá trị phần nghĩa vụ bị vi phạm theo Điều 301 Luật Thương mại 2005.',
    '["partyA", "partyB", "scope", "contractValue", "paymentTerms", "startDate", "endDate"]'::jsonb,
    '["partyA", "partyB", "scope", "contractValue"]'::jsonb
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO contract_templates (id, name, contract_type, template_content, placeholders, required_fields)
VALUES
(
    'TPL-NDA-01',
    'Thỏa thuận Bảo mật Thông tin (NDA)',
    'NDA',
    $nda$CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM
Độc lập - Tự do - Hạnh phúc

THỎA THUẬN BẢO MẬT THÔNG TIN (NDA)

Bên tiết lộ (Bên A): {{partyA}}
Bên nhận thông tin (Bên B): {{partyB}}

Điều 1. Mục đích trao đổi
{{scope}}

Điều 2. Thông tin bảo mật
Thông tin bảo mật gồm dữ liệu, tài liệu và nội dung do một bên cung cấp cho bên kia để phục vụ mục đích nêu trên.

Điều 3. Nghĩa vụ bảo mật
Bên nhận chỉ sử dụng thông tin cho mục đích đã thỏa thuận, giới hạn quyền truy cập và áp dụng biện pháp bảo vệ phù hợp.

Điều 4. Thời hạn
Thỏa thuận có hiệu lực từ {{startDate}} đến {{endDate}}.

Điều 5. Giải quyết tranh chấp
Các bên ưu tiên thương lượng; tranh chấp được giải quyết theo pháp luật Việt Nam.$nda$,
    '["partyA", "partyB", "scope", "startDate", "endDate"]'::jsonb,
    '["partyA", "partyB", "scope", "startDate"]'::jsonb
),
(
    'TPL-LABOR-01',
    'Hợp đồng Lao động (Mẫu tham khảo)',
    'LABOR',
    $labor$CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM
Độc lập - Tự do - Hạnh phúc

HỢP ĐỒNG LAO ĐỘNG

Người sử dụng lao động (Bên A): {{partyA}}
Người lao động (Bên B): {{partyB}}

Điều 1. Công việc và địa điểm làm việc
Chức danh/Vị trí công việc: {{position}}. Nội dung công việc: {{scope}}.
Địa điểm làm việc: {{workLocation}}.

Điều 2. Thời hạn và thời giờ làm việc
Loại/Thời hạn hợp đồng: {{contractTerm}} (từ ngày {{startDate}} đến ngày {{endDate}}).
Thời giờ làm việc: {{workingHours}}.

Điều 3. Tiền lương, phụ cấp và phương thức thanh toán
Mức lương chính: {{salary}}. Phụ cấp: {{allowances}}.
Phương thức trả lương: {{paymentTerms}}.

Điều 4. Bảo mật và kỷ luật lao động
Các bên tuân thủ nội quy lao động và quy định Bộ luật Lao động hiện hành.$labor$,
    '["partyA", "partyB", "position", "scope", "workLocation", "contractTerm", "startDate", "endDate", "workingHours", "salary", "allowances", "paymentTerms"]'::jsonb,
    '["partyA", "partyB", "position", "startDate", "salary"]'::jsonb
)
ON CONFLICT (id) DO NOTHING;

-- =====================================================================
-- BỔ SUNG BẢNG CHO WF14 (KÊ KHAI BẮT BUỘC - MANDATORY DECLARATIONS)
-- =====================================================================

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
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_declarations_user_code ON mandatory_declarations (COALESCE(user_id, ''), declaration_code);
CREATE INDEX IF NOT EXISTS idx_declarations_user_id ON mandatory_declarations(user_id);

CREATE TABLE IF NOT EXISTS declaration_attachments (
    id VARCHAR(64) PRIMARY KEY,
    declaration_id INTEGER NOT NULL REFERENCES mandatory_declarations(id) ON DELETE CASCADE,
    file_name VARCHAR(255) NOT NULL,
    mime_type VARCHAR(150),
    file_size BIGINT NOT NULL DEFAULT 0,
    content_text TEXT,
    uploaded_by VARCHAR(100),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO mandatory_declarations (
    declaration_code, title, category, authority, frequency, period_label, declaration_year,
    due_date, responsible_department, legal_basis, estimated_penalty,
    required_documents, checklist_passed, status, submitted_at, submission_receipt,
    archived_at, archive_folder, notes
)
VALUES
(
    'DEC-2026-T11-BHXH',
    'Báo tăng/giảm & đối chiếu đóng BHXH, BHYT, BHTN Tháng 11/2026',
    'insurance',
    'Bảo hiểm Xã hội TP. Đà Nẵng',
    'monthly',
    'Tháng 11/2026',
    2026,
    '2026-11-30',
    'Phòng Nhân sự (C&B) & Pháp chế',
    'Luật BHXH 2024 & Quyết định 490/QĐ-BHXH',
    'Phạt chậm đóng 0,03%/ngày + phạt hành chính 12%–15% số tiền chậm đóng (NĐ 12/2022/NĐ-CP)',
    '[{"name":"Bảng tổng hợp danh sách lao động tham gia BHXH (Mẫu D02-LT)","ready":true,"note":"Đã chốt dữ liệu chấm công tháng 11"},{"name":"Hồ sơ nhân sự ký mới / chấm dứt HĐLĐ phát sinh trong tháng","ready":true,"note":"Đủ 03 quyết định nghỉ việc"},{"name":"Chứng từ ủy nhiệm chi chuyển tiền đóng BHXH kỳ 11/2026","ready":false,"note":"Đang chờ Kế toán trưởng phê duyệt lệnh chi"}]'::jsonb,
    false,
    'pending',
    NULL,
    NULL,
    NULL,
    NULL,
    'Cần hoàn tất đối soát chứng từ chuyển tiền và nộp trên cổng Giao dịch điện tử BHXH ngay.'
),
(
    'DEC-2026-LD-6T2',
    'Báo cáo tình hình sử dụng lao động 6 tháng cuối năm 2026',
    'labor',
    'Sở Lao động - Thương binh và Xã hội',
    'annual',
    '6 tháng cuối năm 2026',
    2026,
    '2026-12-05',
    'Phòng Nhân sự & Pháp chế',
    'Điều 4 Nghị định 145/2020/NĐ-CP (hạn chót trước 05/12 hàng năm)',
    'Phạt tiền từ 5.000.000 – 10.000.000 VNĐ đối với hành vi không báo cáo tình hình thay đổi lao động (Khoản 2 Điều 8 NĐ 12/2022)',
    '[{"name":"Mẫu số 01/PLI — Báo cáo tình hình thay đổi lao động","ready":true,"note":"Đã tổng hợp số liệu đầu kỳ/cuối kỳ"},{"name":"Bảng danh sách hợp đồng lao động theo loại hình & trình độ","ready":false,"note":"Cần rà soát bổ sung 02 HĐ thử việc mới"},{"name":"Chữ ký số USB Token doanh nghiệp để nộp qua Cổng DVC Quốc gia","ready":false,"note":"Đang gia hạn chứng thư số"}]'::jsonb,
    false,
    'pending',
    NULL,
    NULL,
    NULL,
    NULL,
    'Nộp trực tuyến qua Cổng Dịch vụ công Quốc gia để tự động liên thông cơ quan BHXH.'
),
(
    'DEC-2026-T11-GTGT',
    'Tờ khai Thuế Giá trị gia tăng (Mẫu 01/GTGT) Tháng 11/2026',
    'tax',
    'Chi cục Thuế khu vực',
    'monthly',
    'Tháng 11/2026',
    2026,
    '2026-12-20',
    'Phòng Kế toán Thuế',
    'Khoản 1 Điều 44 Luật Quản lý thuế 2019 & Nghị định 126/2020/NĐ-CP',
    'Phạt từ 2.000.000 – 25.000.000 VNĐ theo Điều 13 Nghị định 125/2020/NĐ-CP + tiền chậm nộp 0,03%/ngày',
    '[{"name":"Bảng kê hóa đơn, chứng từ hàng hóa dịch vụ mua vào (đầu vào)","ready":true,"note":"Đã đồng bộ từ phần mềm hóa đơn điện tử"},{"name":"Bảng kê hóa đơn bán ra phát sinh trong tháng 11/2026","ready":true,"note":"Đã kiểm khớp doanh thu"},{"name":"File XML tờ khai 01/GTGT xuất từ HTKK","ready":false,"note":"Chờ kiểm tra lại 02 hóa đơn điều chỉnh giảm"},{"name":"Biên bản đối chiếu công nợ thuế khấu trừ","ready":false,"note":"Chưa lập biên bản đối chiếu"}]'::jsonb,
    false,
    'pending',
    NULL,
    NULL,
    NULL,
    NULL,
    'Hạn nộp theo tháng chậm nhất là ngày 20 của tháng tiếp theo.'
),
(
    'DEC-2026-Q4-TNDN',
    'Tạm nộp Thuế Thu nhập doanh nghiệp Quý 4/2026',
    'tax',
    'Cục Thuế doanh nghiệp',
    'quarterly',
    'Quý 4/2026',
    2026,
    '2027-01-30',
    'Phòng Kế toán & Pháp chế',
    'Điều 8 Nghị định 126/2020/NĐ-CP (sửa đổi bởi Nghị định 91/2022/NĐ-CP)',
    'Tính tiền chậm nộp 0,03%/ngày nếu tổng số thuế tạm nộp 4 quý < 80% số phải nộp cả năm',
    '[{"name":"Báo cáo kết quả hoạt động kinh doanh ước tính Quý 4/2026","ready":true,"note":"Đã hoàn tất bản ước tính"},{"name":"Bảng tính chi phí hợp lý được trừ & tạm tính thuế TNDN","ready":true,"note":"Đã kiểm tra chứng từ hợp lệ"},{"name":"Đề xuất trích lập quỹ phát triển KH&CN (nếu có)","ready":true,"note":"Không phát sinh trong kỳ"}]'::jsonb,
    true,
    'ready',
    NULL,
    NULL,
    NULL,
    NULL,
    'Hồ sơ đã kiểm tra đầy đủ, sẵn sàng thực hiện nộp đúng hạn.'
),
(
    'DEC-2026-Q3-GTGT',
    'Tờ khai Thuế GTGT & Báo cáo tình hình sử dụng hóa đơn Quý 3/2026',
    'tax',
    'Chi cục Thuế khu vực',
    'quarterly',
    'Quý 3/2026',
    2026,
    '2026-10-30',
    'Phòng Kế toán Thuế',
    'Luật Quản lý thuế 2019 & Nghị định 123/2020/NĐ-CP',
    'Không phát sinh phạt (đã nộp trước hạn 02 ngày)',
    '[{"name":"Tờ khai XML 01/GTGT Quý 3/2026 đã ký số","ready":true,"note":"Hợp lệ"},{"name":"Thông báo xác nhận đã nộp hồ sơ thuế điện tử (Mẫu 01-2/TB-TĐT)","ready":true,"note":"Đã tải về bản PDF"}]'::jsonb,
    true,
    'submitted',
    '2026-10-28T09:15:00+07:00',
    'ETAX-2026-Q3-88412',
    NULL,
    NULL,
    'Đã nộp thành công trên eTax, chờ chuyển sang kho lưu trữ hồ sơ theo kỳ/năm.'
),
(
    'DEC-2026-LD-6T1',
    'Báo cáo tình hình sử dụng lao động 6 tháng đầu năm 2026',
    'labor',
    'Sở Lao động - Thương binh và Xã hội',
    'annual',
    '6 tháng đầu năm 2026',
    2026,
    '2026-06-05',
    'Phòng Nhân sự & Pháp chế',
    'Điều 4 Nghị định 145/2020/NĐ-CP (hạn chót trước 05/06 hàng năm)',
    'Không phát sinh phạt (đã hoàn thành trước hạn)',
    '[{"name":"Báo cáo Mẫu 01/PLI 6 tháng đầu năm 2026","ready":true,"note":"Đã lưu bản ký số PDF"},{"name":"Xác nhận tiếp nhận hồ sơ từ Cổng Dịch vụ công Quốc gia","ready":true,"note":"Mã hồ sơ DVCQG-LD-2026-0194"}]'::jsonb,
    true,
    'archived',
    '2026-06-03T14:20:00+07:00',
    'DVCQG-LD-2026-0194',
    '2026-06-06T10:00:00+07:00',
    '2026/6 tháng đầu năm',
    'Đã đối soát và lưu trữ đầy đủ bộ hồ sơ kèm biên nhận điện tử.'
),
(
    'DEC-2025-NAM-BCTC',
    'Báo cáo tài chính năm & Quyết toán Thuế TNDN/TNCN 2025',
    'finance',
    'Cục Thuế doanh nghiệp & Sở KH&ĐT',
    'annual',
    'Năm 2025',
    2025,
    '2026-03-31',
    'Phòng Tài chính - Kế toán & Pháp chế',
    'Điều 44 Luật Quản lý thuế 2019 & Thông tư 200/2014/TT-BTC',
    'Không phát sinh phạt (đã hoàn thành trước hạn 04 ngày)',
    '[{"name":"Báo cáo tài chính năm 2025 đã kiểm toán","ready":true,"note":"Bản PDF có chữ ký kiểm toán viên"},{"name":"Tờ khai quyết toán thuế TNDN (03/TNDN) & TNCN (05/QTT-TNCN)","ready":true,"note":"Đã ký số nộp eTax"},{"name":"Biên nhận tiếp nhận hồ sơ quyết toán năm 2025","ready":true,"note":"Mã biên nhận ETAX-QT-2025-99301"}]'::jsonb,
    true,
    'archived',
    '2026-03-27T16:40:00+07:00',
    'ETAX-QT-2025-99301',
    '2026-04-02T09:00:00+07:00',
    '2025/Cả năm',
    'Hồ sơ quyết toán năm tài chính 2025 đã niêm phong và lưu kho điện tử.'
)
ON CONFLICT (COALESCE(user_id, ''), declaration_code) DO NOTHING;
