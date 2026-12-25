"""Bo du lieu kiem thu doc lap (Held-out Real-World Benchmark) danh cho bao cao & bao ve.

Hoan toan doc lap voi cac tap sinh mau (contracts/clauses/law_domains/chatbot_intents_dataset)
va tap golden_eval.json. Chua 82 mau thu nghiem phong cach van ban thuc te da an danh.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from sklearn.metrics import accuracy_score, f1_score

from .legal_workflows import _resolve_law_domain
from .rules import check_line_rules, normalize_text

DATA_DIR = Path(__file__).resolve().parent.parent / "data"

INDEPENDENT_BENCHMARK: dict[str, list[dict[str, str]]] = {
    "contracts": [
        # SERVICE (4)
        {"label": "SERVICE", "text": "Hợp đồng tư vấn tối ưu hóa hệ thống thanh toán điện tử, đơn vị triển khai cam kết uptime 99,95% và hỗ trợ xử lý lỗi 24/7 trong thời hạn 24 tháng."},
        {"label": "SERVICE", "text": "Thỏa thuận thuê ngoài dịch vụ chăm sóc khách hàng qua tổng đài đa kênh, thanh toán theo số lượng phiếu hỗ trợ nghiệm thu hằng tháng."},
        {"label": "SERVICE", "text": "HĐ dịch vụ kiểm thử xâm nhập (pentest) hạ tầng cloud và lập báo cáo khuyến nghị vá lỗ hổng bảo mật trước khi go-live."},
        {"label": "SERVICE", "text": "Hợp đồng thiết kế bộ nhận diện thương hiệu, sản xuất video giới thiệu doanh nghiệp và bàn giao file gốc sau khi thanh lý."},
        # RENTAL (4)
        {"label": "RENTAL", "text": "Hợp đồng thuê văn phòng trọn gói tại tầng 12 tòa nhà Phú Mỹ, diện tích 120m2, giá thuê 32.000.000 đồng mỗi tháng chưa gồm phí giữ xe."},
        {"label": "RENTAL", "text": "Thỏa thuận cho thuê kho bãi chứa hàng khô tại Khu công nghiệp VSIP trong 3 năm, Bên thuê đặt cọc bảo đảm tương đương 02 tháng tiền thuê."},
        {"label": "RENTAL", "text": "Bên A đồng ý cho Bên B thuê 05 máy photocopy công nghiệp theo định mức bản in hàng tháng và chịu trách nhiệm thay mực định kỳ."},
        {"label": "RENTAL", "text": "HĐ thuê căn hộ dịch vụ phục vụ chuyên gia nước ngoài công tác dài hạn, thanh toán 6 tháng/lần trước ngày 05 của kỳ thuê."},
        # LABOR (4)
        {"label": "LABOR", "text": "Hợp đồng lao động thời hạn 24 tháng đối với chức danh Chuyên viên phân tích dữ liệu, mức lương gộp 22 triệu đồng và tham gia BHXH bắt buộc."},
        {"label": "LABOR", "text": "Thỏa thuận thử việc 60 ngày cho vị trí Trưởng nhóm kiểm soát nội bộ, lương thử việc bằng 85% mức lương chính thức và nghỉ phép theo luật."},
        {"label": "LABOR", "text": "Hợp đồng làm việc không xác định thời hạn giữa Công ty Minh Tâm và Kỹ sư vận hành mạng, thời giờ làm việc 8 giờ/ngày từ thứ Hai đến thứ Sáu."},
        {"label": "LABOR", "text": "Phụ lục hợp đồng lao động về việc điều chỉnh phụ cấp điện thoại, phụ cấp xăng xe và thưởng KPI theo quý cho nhân viên kinh doanh."},
        # NDA (4)
        {"label": "NDA", "text": "Thỏa thuận bảo mật thông tin song phương phục vụ quá trình trao đổi mã nguồn, kiến trúc dữ liệu và hồ sơ đấu thầu dự án ngân hàng số."},
        {"label": "NDA", "text": "Cam kết không tiết lộ dữ liệu bệnh nhân, kết quả xét nghiệm và quy trình kỹ thuật nội bộ sang bên thứ ba dưới bất kỳ hình thức nào trong 5 năm."},
        {"label": "NDA", "text": "Văn bản ràng buộc nghĩa vụ bảo vệ bí mật thương mại, danh sách nhà cung cấp và chiến lược giá trong giai đoạn đàm phán liên doanh."},
        {"label": "NDA", "text": "Bên nhận thông tin chỉ được cấp quyền xem tài liệu mật cho nhân sự trực tiếp tham gia dự án và phải hủy toàn bộ bản sao khi kết thúc."},
        # SALES (4)
        {"label": "SALES", "text": "Hợp đồng mua bán 150 bộ máy tính để bàn kèm màn hình Dell mới 100%, giao tại kho Bên mua, xuất hóa đơn GTGT và bảo hành chính hãng 36 tháng."},
        {"label": "SALES", "text": "Thỏa thuận cung ứng nguyên liệu hạt nhựa nguyên sinh theo từng đơn đặt hàng PO, giao hàng CIF cảng Hải Phòng kèm chứng nhận CO/CQ."},
        {"label": "SALES", "text": "HĐ mua bán trang thiết bị phòng cháy chữa cháy đạt chuẩn kiểm định, nghiệm thu bàn giao đầy đủ tem kiểm định và biên bản lắp đặt."},
        {"label": "SALES", "text": "Hợp đồng bán buôn lô hàng dược phẩm bảo quản lạnh, Bên bán chịu trách nhiệm vận chuyển bằng xe chuyên dụng đạt chuẩn GSP."},
    ],
    "clauses": [
        # unfair_termination_penalty (4)
        {"label": "unfair_termination_penalty", "text": "Trường hợp Bên B giao hàng chậm quá 03 ngày thì phải nộp phạt vi phạm hợp đồng mức 25% trên tổng giá trị toàn bộ hợp đồng."},
        {"label": "unfair_termination_penalty", "text": "Bên A có quyền chấm dứt hợp đồng bất cứ lúc nào mà không cần báo trước và không phải thanh toán khối lượng công việc Bên B đã hoàn thành."},
        {"label": "unfair_termination_penalty", "text": "Nếu Bên thuê hủy hợp đồng sớm hơn thời hạn cam kết thì mất toàn bộ tiền cọc và phải bồi thường thêm gấp đôi giá trị tiền cọc đã nộp."},
        {"label": "unfair_termination_penalty", "text": "Mức phạt vi phạm cho mỗi lần chậm báo cáo định kỳ được ấn định là 15% tổng giá trị hợp đồng dịch vụ năm."},
        # unilateral_price_access (4)
        {"label": "unilateral_price_access", "text": "Bên cung cấp được toàn quyền điều chỉnh tăng đơn giá thuê bao hàng năm lên tối đa 30% chỉ bằng thông báo một chiều mà không cần Bên mua đồng ý."},
        {"label": "unilateral_price_access", "text": "Bên cho thuê được quyền giữ chìa khóa dự phòng và tự ý mở cửa vào kiểm tra văn phòng của Bên thuê bất kỳ lúc nào kể cả khi Bên thuê vắng mặt."},
        {"label": "unilateral_price_access", "text": "Trong quá trình vận hành, Bên B được phép tự động truy cập, sao chép và chuyển dữ liệu khách hàng của Bên A sang máy chủ đối tác ở nước ngoài không cần xin phép."},
        {"label": "unilateral_price_access", "text": "Bên A có quyền thay đổi phạm vi công việc và cắt giảm 40% giá trị thanh toán theo đánh giá chủ quan của mình mà không cần ký phụ lục."},
        # dispute_ip_restriction (4)
        {"label": "dispute_ip_restriction", "text": "Hai bên thống nhất từ bỏ hoàn toàn quyền khởi kiện tại Tòa án nhân dân hoặc Trọng tài thương mại đối với mọi phát sinh từ thỏa thuận này."},
        {"label": "dispute_ip_restriction", "text": "Mọi tranh chấp phát sinh do Bên A tự phân xử và quyết định cuối cùng của Ban Giám đốc Bên A là bắt buộc thi hành với Bên B."},
        {"label": "dispute_ip_restriction", "text": "Toàn bộ mã nguồn, thuật toán và tài sản trí tuệ do Bên B phát triển độc lập từ trước khi ký hợp đồng cũng tự động chuyển sở hữu vĩnh viễn cho Bên A."},
        {"label": "dispute_ip_restriction", "text": "Bên B cam kết không thực hiện quyền khiếu nại lên cơ quan nhà nước có thẩm quyền trong suốt 10 năm sau khi chấm dứt hợp đồng."},
        # payment_currency_risk (4)
        {"label": "payment_currency_risk", "text": "Tổng giá trị thanh toán của hợp đồng trong nước này được tính và chuyển khoản trực tiếp bằng đồng Đô la Mỹ (USD) vào tài khoản ngoại tệ của Bên bán."},
        {"label": "payment_currency_risk", "text": "Đơn giá dịch vụ cố định bằng EUR và Bên mua bắt buộc thanh toán nguyên bằng ngoại tệ EUR tại lãnh thổ Việt Nam khi xuất hóa đơn."},
        {"label": "payment_currency_risk", "text": "Toàn bộ nghĩa vụ thanh toán chỉ được chốt bằng chữ là Năm mươi triệu đồng nhưng bảng kê thanh toán ghi 500.000.000 VNĐ dẫn đến sai lệch 10 lần."},
        {"label": "payment_currency_risk", "text": "Bên mua phải thanh toán 100% giá trị hợp đồng bằng tiền mặt ngoại tệ USD ngay khi ký biên bản ghi nhớ chưa nghiệm thu sản phẩm."},
        # missing_verification (4)
        {"label": "missing_verification", "text": "Bên B: Công ty TNHH Thành Đạt; Mã số thuế: (đang cập nhật); Người đại diện ký tên: (chưa điền họ tên và chức vụ)."},
        {"label": "missing_verification", "text": "Địa chỉ trụ sở và số tài khoản ngân hàng nhận thanh toán của Nhà cung cấp sẽ được trao đổi miệng qua điện thoại sau khi ký."},
        {"label": "missing_verification", "text": "Thông tin pháp nhân Bên thuê nhà: Chị Hoa, số CCCD/CMND: (trống), không có xác nhận thẩm quyền đại diện theo ủy quyền."},
        {"label": "missing_verification", "text": "Các bên đồng ý nghiệm thu bàn giao phần mềm theo hình thức ước lượng cảm quan, không cần lập biên bản nghiệm thu hay tiêu chí KPI."},
        # safe_standard (4)
        {"label": "safe_standard", "text": "Phạt vi phạm do chậm tiến độ được áp dụng tối đa 8% giá trị phần nghĩa vụ hợp đồng bị vi phạm theo quy định Điều 301 Luật Thương mại 2005."},
        {"label": "safe_standard", "text": "Mọi sửa đổi, bổ sung nội dung hợp đồng chỉ có hiệu lực khi được đại diện hợp pháp của hai bên ký kết bằng phụ lục văn bản."},
        {"label": "safe_standard", "text": "Hai bên ưu tiên giải quyết bất đồng bằng thương lượng trong 30 ngày; nếu không thành sẽ đưa ra Trung tâm Trọng tài Quốc tế Việt Nam (VIAC) giải quyết."},
        {"label": "safe_standard", "text": "Khi có sự kiện bất khả kháng như thiên tai, hỏa hoạn, bên bị ảnh hưởng thông báo bằng văn bản trong vòng 05 ngày làm việc để cùng khắc phục."},
    ],
    "law_domains": [
        # CONG_NGHE_DU_LIEU (3)
        {"label": "CONG_NGHE_DU_LIEU", "text": "Quy định chi tiết về quyền của chủ thể dữ liệu, lập hồ sơ đánh giá tác động xử lý dữ liệu cá nhân nhạy cảm và chuyển dữ liệu ra khỏi lãnh thổ Việt Nam."},
        {"label": "CONG_NGHE_DU_LIEU", "text": "Doanh nghiệp cung cấp dịch vụ nền tảng số phải lưu trữ nhật ký truy cập hệ thống thông tin và báo cáo sự cố an ninh mạng trong vòng 72 giờ."},
        {"label": "CONG_NGHE_DU_LIEU", "text": "Điều kiện xác thực danh tính người dùng giao dịch điện tử, chữ ký số chuyên dùng và bảo vệ thông tin cá nhân trên không gian mạng."},
        # LAO_DONG_TIEN_LUONG (3)
        {"label": "LAO_DONG_TIEN_LUONG", "text": "Người sử dụng lao động phải thông báo bằng văn bản ít nhất 30 ngày đối với hợp đồng lao động xác định thời hạn trước khi đơn phương chấm dứt hợp đồng."},
        {"label": "LAO_DONG_TIEN_LUONG", "text": "Quy định mức lương tối thiểu vùng theo tháng và theo giờ áp dụng đối với người lao động làm việc theo hợp đồng lao động, chế độ làm thêm giờ ban đêm."},
        {"label": "LAO_DONG_TIEN_LUONG", "text": "Trách nhiệm trích đóng bảo hiểm xã hội bắt buộc, bảo hiểm y tế, bảo hiểm thất nghiệp và chế độ nghỉ thai sản cho người lao động."},
        # THUE_HOA_DON (3)
        {"label": "THUE_HOA_DON", "text": "Hướng dẫn lập, truyền dữ liệu hóa đơn điện tử có mã của cơ quan thuế, thời điểm xuất hóa đơn đối với cung cấp dịch vụ và kê khai thuế GTGT."},
        {"label": "THUE_HOA_DON", "text": "Quy định xử phạt vi phạm hành chính về thuế và hóa đơn khi nộp chậm hồ sơ khai thuế quá thời hạn từ 01 đến 90 ngày theo Nghị định 125."},
        {"label": "THUE_HOA_DON", "text": "Tạm nộp thuế thu nhập doanh nghiệp theo quý, quyết toán thuế thu nhập cá nhân từ tiền lương tiền công và chứng từ khấu trừ thuế điện tử."},
        # THUONG_MAI_DICH_VU (3)
        {"label": "THUONG_MAI_DICH_VU", "text": "Mức phạt đối với vi phạm nghĩa vụ hợp đồng thương mại không quá 8% giá trị phần nghĩa vụ hợp đồng bị vi phạm, trừ trường hợp giám định sai."},
        {"label": "THUONG_MAI_DICH_VU", "text": "Nghĩa vụ giao hàng đúng quy cách, kiểm tra hàng hóa trước khi giao nhận và trách nhiệm bảo hành trong hoạt động mua bán hàng hóa, cung ứng dịch vụ."},
        {"label": "THUONG_MAI_DICH_VU", "text": "Hướng dẫn thực hiện dự án đầu tư theo phương thức đối tác công tư (PPP), hợp đồng kinh doanh - quản lý công trình hạ tầng giao thông đường bộ."},
        # BAT_DONG_SAN (3)
        {"label": "BAT_DONG_SAN", "text": "Điều kiện đưa nhà ở, công trình xây dựng hình thành trong tương lai vào kinh doanh bất động sản, nghĩa vụ công chứng và bàn giao giấy chứng nhận quyền sử dụng đất."},
        {"label": "BAT_DONG_SAN", "text": "Quyền và nghĩa vụ của bên cho thuê, bên thuê nhà ở dân cư; đặt cọc, chấm dứt hợp đồng thuê mặt bằng kinh doanh và hoàn trả tiền thuê trả trước."},
        {"label": "BAT_DONG_SAN", "text": "Cấp giấy chứng nhận quyền sở hữu nhà ở và tài sản gắn liền với đất, đăng ký biến động đất đai khi chuyển nhượng quyền thuê đất khu công nghiệp."},
        # DOANH_NGHIEP_DAU_TU (3)
        {"label": "DOANH_NGHIEP_DAU_TU", "text": "Thẩm quyền ký kết hợp đồng của người đại diện theo pháp luật, phê duyệt giao dịch có giá trị lớn hơn 35% tổng tài sản bởi Hội đồng thành viên."},
        {"label": "DOANH_NGHIEP_DAU_TU", "text": "Thủ tục đăng ký thay đổi nội dung đăng ký doanh nghiệp, góp vốn thành lập công ty trách nhiệm hữu hạn và công bố thông tin cổ đông sáng lập."},
        {"label": "DOANH_NGHIEP_DAU_TU", "text": "Cấp giấy chứng nhận đăng ký đầu tư đối với dự án có vốn đầu tư nước ngoài, điều kiện ưu đãi đầu tư tại khu công nghệ cao."},
    ],
    "chat_intents": [
        # CONTRACT_RISK (2)
        {"label": "CONTRACT_RISK", "text": "Hợp đồng đang mở có chỗ nào ghi số tiền bằng chữ bị vênh so với số tiền bằng số không?"},
        {"label": "CONTRACT_RISK", "text": "Liệt kê những điểm rủi ro nặng nhất có thể khiến doanh nghiệp chịu phạt hoặc bị mất cọc trong file này."},
        # CLAUSE_SEARCH (2)
        {"label": "CLAUSE_SEARCH", "text": "Điều khoản quy định về đặt cọc và điều kiện hoàn trả tiền cọc nằm ở đoạn nào trong văn bản?"},
        {"label": "CLAUSE_SEARCH", "text": "Cho tôi xem cơ chế giải quyết bất đồng bằng trọng tài hay tòa án được ghi cụ thể ra sao."},
        # CONTRACT_SUMMARY (2)
        {"label": "CONTRACT_SUMMARY", "text": "Tóm tắt giúp tôi loại hợp đồng, tên các bên tham gia, mã số thuế và giá trị chính của văn bản này."},
        {"label": "CONTRACT_SUMMARY", "text": "Cho biết tổng quan nội dung hợp đồng đang xem và xem có thiếu thông tin định danh nào không."},
        # CONTRACT_COMPLIANCE (2)
        {"label": "CONTRACT_COMPLIANCE", "text": "Chấm điểm mức độ tuân thủ 12 tiêu chuẩn pháp lý từ C01 tới C12 cho bản hợp đồng đang chọn."},
        {"label": "CONTRACT_COMPLIANCE", "text": "Hợp đồng này còn rớt những tiêu chí checklist nào nên chưa đủ điều kiện trình sếp ký duyệt?"},
        # CONTRACT_OBLIGATIONS (2)
        {"label": "CONTRACT_OBLIGATIONS", "text": "Thống kê các đợt thanh toán tiền, hạn bàn giao nghiệm thu và ai là người chịu trách nhiệm thực hiện."},
        {"label": "CONTRACT_OBLIGATIONS", "text": "Trích ra toàn bộ các mốc deadline thanh toán và bảo hành mà Bên B phải làm trong hợp đồng."},
        # REWRITE_CLAUSE (2)
        {"label": "REWRITE_CLAUSE", "text": "Viết lại giúp tôi câu phạt 25% thành điều khoản cân bằng tối đa 8% đúng Điều 301 Luật Thương mại."},
        {"label": "REWRITE_CLAUSE", "text": "Đề xuất câu chữ chỉnh sửa an toàn cho điều khoản thanh toán USD đang sai quy định ngoại hối."},
        # LAW_PORTFOLIO (2)
        {"label": "LAW_PORTFOLIO", "text": "Nghị định 13/2023/NĐ-CP về bảo vệ dữ liệu cá nhân có tác động hoặc xung đột với hợp đồng nào trong kho không?"},
        {"label": "LAW_PORTFOLIO", "text": "Tóm tắt ý chính của thông tư thuế mới nạp kèm dẫn chiếu điều khoản quy định hóa đơn điện tử."},
        # ALERTS_DECLARATIONS (2)
        {"label": "ALERTS_DECLARATIONS", "text": "Hệ thống hiện đang có bao nhiêu cảnh báo đỏ khẩn cấp và điểm Health Score đạt bao nhiêu phần trăm?"},
        {"label": "ALERTS_DECLARATIONS", "text": "Tờ khai thuế GTGT hay báo cáo BHXH kỳ này có hồ sơ nào sắp quá hạn nộp hoặc thiếu file XML không?"},
        # APP_GUIDE (2)
        {"label": "APP_GUIDE", "text": "Hướng dẫn các bước tải lên file PDF hợp đồng mới để chạy quét rủi ro và checklist trên web này."},
        {"label": "APP_GUIDE", "text": "Trong hệ thống LegalFlow, trang nào dùng để so sánh phiên bản hợp đồng V1 với V2 và xuất báo cáo?"},
        # OUT_OF_SCOPE (2)
        {"label": "OUT_OF_SCOPE", "text": "Gợi ý lịch trình du lịch Đà Lạt 3 ngày 2 đêm và quán ăn sáng ngon gần trung tâm."},
        {"label": "OUT_OF_SCOPE", "text": "Giải giúp tôi bài toán tích phân từng phần và viết hàm Python sắp xếp nổi bọt."},
    ],
}


def save_independent_eval(output_dir: Path | None = None) -> Path:
    target = (output_dir or DATA_DIR) / "independent_eval.json"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(INDEPENDENT_BENCHMARK, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return target


def verify_no_training_overlap(data_dir: Path | None = None) -> dict[str, int]:
    root = data_dir or DATA_DIR
    seen_corpus: set[str] = set()
    dataset_files = [
        "contracts_dataset.json",
        "clauses_risk_dataset.json",
        "law_domains_dataset.json",
        "chatbot_intents_dataset.json",
        "golden_eval.json",
    ]
    for name in dataset_files:
        fp = root / name
        if not fp.exists():
            continue
        raw = json.loads(fp.read_text(encoding="utf-8"))
        rows = raw if isinstance(raw, list) else [item for group in raw.values() if isinstance(group, list) for item in group]
        for row in rows:
            txt = normalize_text(str(row.get("text", ""))).lower()
            if txt:
                seen_corpus.add(txt)

    overlaps: list[str] = []
    counts: dict[str, int] = {}
    for task, rows in INDEPENDENT_BENCHMARK.items():
        counts[task] = len(rows)
        for row in rows:
            norm = normalize_text(row["text"]).lower()
            if norm in seen_corpus:
                overlaps.append(f"{task}: {row['text'][:60]}")
    if overlaps:
        raise AssertionError(f"Detected overlap with training/golden datasets: {overlaps}")
    return counts


def run_independent_benchmark(engine: Any, data_dir: Path | None = None) -> dict[str, Any]:
    root = data_dir or DATA_DIR
    save_independent_eval(root)
    verify_no_training_overlap(root)

    task_models = {
        "contracts": ("contract_classifier", engine.contract_model),
        "clauses": ("clause_risk_classifier", engine.clause_model),
        "law_domains": ("law_domain_classifier", engine.law_domain_model),
        "chat_intents": ("chatbot_intent_classifier", engine.chat_intent_model),
    }

    per_task: dict[str, Any] = {}
    total_samples = 0
    total_correct = 0
    total_hybrid_correct = 0

    for dataset_key, (metric_key, model) in task_models.items():
        rows = INDEPENDENT_BENCHMARK[dataset_key]
        texts = [normalize_text(r["text"]) for r in rows]
        y_true = [r["label"] for r in rows]
        probs = model.predict_proba(texts)
        classes = [str(c) for c in model.classes_]

        y_pred: list[str] = []
        hybrid_correct = 0
        errors: list[dict[str, Any]] = []
        for idx, row in enumerate(rows):
            best_i = int(probs[idx].argmax())
            pred_label = classes[best_i]
            conf = round(float(probs[idx][best_i]), 4)
            y_pred.append(pred_label)
            if pred_label != row["label"]:
                errors.append(
                    {
                        "index": idx,
                        "expected": row["label"],
                        "predicted": pred_label,
                        "confidence": conf,
                        "text": row["text"],
                    }
                )

            # Danh gia he thong ket hop thuc te (Hybrid: ML + Rule Engine / Domain / Chat Router)
            if metric_key == "clause_risk_classifier":
                line_rules = check_line_rules(1, row["text"])
                detected_risk = bool(line_rules) or (pred_label != "safe_standard")
                expected_risk = row["label"] != "safe_standard"
                if detected_risk == expected_risk:
                    hybrid_correct += 1
            elif metric_key == "law_domain_classifier":
                resolved_domain, _ = _resolve_law_domain(pred_label, conf, text=row["text"])
                if resolved_domain == row["label"]:
                    hybrid_correct += 1
            elif metric_key == "chatbot_intent_classifier":
                chat_out = engine.chat_assistant(row["text"])
                if chat_out.get("intent") == row["label"]:
                    hybrid_correct += 1
            else:
                if pred_label == row["label"]:
                    hybrid_correct += 1

        acc = round(float(accuracy_score(y_true, y_pred)), 4)
        f1 = round(float(f1_score(y_true, y_pred, average="macro", zero_division=0)), 4)
        correct = sum(1 for a, b in zip(y_true, y_pred) if a == b)
        hybrid_acc = round(hybrid_correct / max(1, len(rows)), 4)
        total_samples += len(rows)
        total_correct += correct
        total_hybrid_correct += hybrid_correct
        per_task[metric_key] = {
            "sampleCount": len(rows),
            "correctCount": correct,
            "accuracy": acc,
            "f1Macro": f1,
            "hybridCorrectCount": hybrid_correct,
            "hybridAccuracy": hybrid_acc,
            "errorCount": len(errors),
            "errors": errors,
        }

    overall_acc = round(total_correct / max(1, total_samples), 4)
    overall_hybrid_acc = round(total_hybrid_correct / max(1, total_samples), 4)
    return {
        "datasetFile": "data/independent_eval.json",
        "totalSamples": total_samples,
        "totalCorrect": total_correct,
        "overallAccuracy": overall_acc,
        "totalHybridCorrect": total_hybrid_correct,
        "overallHybridAccuracy": overall_hybrid_acc,
        "overlapWithTrainOrGolden": 0,
        "tasks": per_task,
    }


if __name__ == "__main__":
    from .inference import LegalFlowAIEngine

    eng = LegalFlowAIEngine()
    print(json.dumps(run_independent_benchmark(eng), ensure_ascii=False, indent=2))
