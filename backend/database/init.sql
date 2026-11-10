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
    source_url TEXT,
    status VARCHAR(50) DEFAULT 'Đang có hiệu lực',
    summary TEXT,                            -- Tóm tắt Executive Summary từ WF08
    key_changes JSONB DEFAULT '[]'::jsonb,   -- Mảng các điểm mới & đối chiếu quy định cũ
    summary_status VARCHAR(30) NOT NULL DEFAULT 'NOT_SUMMARIZED',
    summary_updated_at TIMESTAMP WITH TIME ZONE,
    research_summary TEXT,                   -- Tóm tắt tra cứu từ Tavily (WF07)
    research_content TEXT,                   -- Nội dung trích xuất từ các nguồn Tavily
    research_sources JSONB NOT NULL DEFAULT '[]'::jsonb,
    content_status VARCHAR(30) NOT NULL DEFAULT 'PREVIEW_ONLY',
    content TEXT,                            -- Toàn văn văn bản sạch
    impact_level VARCHAR(20) DEFAULT 'unassessed',
    action_required TEXT,
    affected_contract_types JSONB DEFAULT '[]'::jsonb,
    affected_demo_contract_ids JSONB DEFAULT '[]'::jsonb,
    impact_assessment TEXT,
    api_payload JSONB,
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
