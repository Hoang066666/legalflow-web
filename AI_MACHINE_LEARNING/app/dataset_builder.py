"""Tao bo du lieu huan luyen tieng Viet chuyen biet cho LegalFlow (5 loai hop dong, 6 nhom rui ro, 6 nhom nghia vu)."""

from __future__ import annotations

import json
import random
from pathlib import Path
from typing import Any

DATA_DIR = Path(__file__).resolve().parent.parent / "data"

CONTRACT_LABELS: dict[str, dict[str, Any]] = {
    "SERVICE": {
        "label_vi": "Hợp đồng Dịch vụ",
        "tags": ["Dịch vụ", "Cung ứng B2B", "Nghiệm thu"],
    },
    "RENTAL": {
        "label_vi": "Hợp đồng Thuê tài sản / Mặt bằng",
        "tags": ["Thuê mặt bằng", "Đặt cọc", "Bàn giao tài sản"],
    },
    "LABOR": {
        "label_vi": "Hợp đồng Lao động",
        "tags": ["Nhân sự", "Lương & BHXH", "Thử việc"],
    },
    "NDA": {
        "label_vi": "Thỏa thuận Bảo mật Thông tin (NDA)",
        "tags": ["Bảo mật", "Bí mật kinh doanh", "Sở hữu trí tuệ"],
    },
    "SALES": {
        "label_vi": "Hợp đồng Mua bán Hàng hóa",
        "tags": ["Mua bán", "Giao nhận hàng", "Bảo hành"],
    },
}

RISK_METADATA: dict[str, dict[str, str]] = {
    "safe_standard": {
        "title": "Điều khoản hợp lệ / cân bằng",
        "category": "safe",
        "severity": "none",
        "message": "Điều khoản diễn đạt cân bằng quyền và nghĩa vụ giữa các bên.",
        "recommendation": "Có thể giữ nguyên hoặc chỉ rà soát thêm thông số cụ thể.",
    },
    "unfair_termination_penalty": {
        "title": "Rủi ro chấm dứt, giữ cọc hoặc phạt bất bình đẳng",
        "category": "commercial_risk",
        "severity": "high",
        "message": "Điều khoản cho phép chấm dứt đơn phương vô điều kiện, giữ cọc bất hợp lý hoặc miễn trừ lỗi cố ý.",
        "recommendation": "Bổ sung thời hạn báo trước tối thiểu (15-30 ngày), điều kiện hoàn cọc rõ ràng và giới hạn miễn trừ lỗi cố ý.",
    },
    "unilateral_price_access": {
        "title": "Rủi ro tăng giá tùy ý hoặc xâm phạm quyền sử dụng",
        "category": "commercial_risk",
        "severity": "high",
        "message": "Một bên có quyền tăng giá tùy tiện, kiểm tra không báo trước hoặc đẩy nghĩa vụ sửa chữa kết cấu cho bên thuê.",
        "recommendation": "Khóa biên độ điều chỉnh giá theo kỳ thỏa thuận, yêu cầu thông báo trước khi kiểm tra và tách rõ trách nhiệm sửa chữa lớn.",
    },
    "dispute_ip_restriction": {
        "title": "Rủi ro tước quyền khởi kiện hoặc tranh chấp SHTT",
        "category": "commercial_risk",
        "severity": "high",
        "message": "Điều khoản hạn chế quyền tiếp cận Tòa án/Trọng tài, tước quyền sở hữu trí tuệ nền tảng hoặc cấm cạnh tranh quá mức.",
        "recommendation": "Khôi phục quyền giải quyết tranh chấp tại Tòa án/VIAC và phân định rạch ròi tài sản trí tuệ có sẵn với sản phẩm phát sinh.",
    },
    "payment_currency_risk": {
        "title": "Rủi ro điều khoản thanh toán hoặc tiền tệ",
        "category": "compliance_violation",
        "severity": "medium",
        "message": "Điều khoản thanh toán bất cân xứng (thu 100% trước nghiệm thu, thiếu hóa đơn GTGT hoặc liên quan ngoại tệ).",
        "recommendation": "Chia đợt thanh toán gắn với biên bản nghiệm thu, quy định xuất hóa đơn GTGT và thống nhất thanh toán bằng VNĐ.",
    },
    "missing_verification": {
        "title": "Thiếu thông tin định danh, mốc hạn hoặc tiêu chí nghiệm thu",
        "category": "verification",
        "severity": "medium",
        "message": "Điều khoản còn mơ hồ về thời hạn, thẩm quyền ký kết, giấy ủy quyền hoặc tiêu chuẩn nghiệm thu.",
        "recommendation": "Bổ sung số ngày/mốc ngày cụ thể, tiêu chí nghiệm thu đo lường được và thông tin đại diện/ủy quyền hợp lệ.",
    },
}

OBLIGATION_LABELS: dict[str, str] = {
    "payment": "Thanh toán & Đặt cọc",
    "delivery": "Bàn giao & Nghiệm thu",
    "warranty": "Bảo hành & Bảo trì",
    "renewal": "Gia hạn, Hoàn trả & Thanh lý",
    "compliance": "Tuân thủ, Bảo mật & Kê khai",
    "other_general": "Điều khoản chung / Thông tin định danh",
}


def _build_contract_samples(rng: random.Random) -> list[dict[str, str]]:
    parties_a = [
        "Công ty Cổ phần Công nghệ Minh Phát",
        "Công ty TNHH Thương mại Sao Việt",
        "Ông Nguyễn Văn Hùng",
        "Bà Trần Thị Lan",
        "Công ty TNHH Giải pháp Số Đông Á",
    ]
    parties_b = [
        "Công ty TNHH Dịch vụ Việt An",
        "Công ty Cổ phần Đầu tư An Khang",
        "Ông Lê Minh Tuấn",
        "Bà Phạm Thu Hà",
        "Công ty TNHH Thiết bị Tân Tiến",
    ]

    templates: dict[str, list[list[str]]] = {
        "SERVICE": [
            [
                "HỢP ĐỒNG CUNG CẤP DỊCH VỤ PHẦN MỀM",
                "Bên A (Bên sử dụng dịch vụ): {a}, MST: 0108234561. Bên B (Bên cung cấp dịch vụ): {b}.",
                "Điều 1: Phạm vi công việc bao gồm thiết kế hệ thống quản trị, triển khai máy chủ và đào tạo nhân sự vận hành.",
                "Điều 2: Giá trị gói dịch vụ {amt} VNĐ, thanh toán theo 3 đợt sau khi có biên bản nghiệm thu từng giai đoạn.",
                "Điều 3: Bên B cam kết SLA thời gian hoạt động đạt 99,5% và hỗ trợ kỹ thuật bảo trì trong 12 tháng.",
            ],
            [
                "HỢP ĐỒNG TƯ VẤN VÀ TRIỂN KHAI DỊCH VỤ MARKETING",
                "Hợp đồng dịch vụ giữa {a} và nhà cung cấp {b} về việc chạy chiến dịch truyền thông và tối ưu kênh số.",
                "Thời hạn thực hiện dịch vụ từ {d1} đến {d2}. Hai bên lập biên bản nghiệm thu KPI hàng tháng trước khi xuất hóa đơn GTGT.",
                "Phí dịch vụ hàng tháng là {amt} đồng, chuyển khoản qua ngân hàng bằng Đồng Việt Nam.",
            ],
            [
                "HỢP ĐỒNG BẢO TRÌ HỆ THỐNG CNTT VÀ HỖ TRỢ KỸ THUẬT",
                "Bên thuê dịch vụ {a} ủy thác cho {b} thực hiện bảo dưỡng định kỳ hạ tầng mạng, sao lưu dữ liệu và xử lý sự cố.",
                "Mỗi tháng Bên B gửi báo cáo hiện trạng kỹ thuật và hóa đơn dịch vụ {amt} VNĐ.",
            ],
        ],
        "RENTAL": [
            [
                "HỢP ĐỒNG THUÊ NHÀ Ở VÀ MẶT BẰNG KINH DOANH",
                "Bên cho thuê (Bên A): {a}. Bên thuê (Bên B): {b}.",
                "Điều 1: Bên A đồng ý cho Bên B thuê căn hộ tầng 5 tại quận Cầu Giấy, Hà Nội để làm văn phòng và chỗ ở.",
                "Điều 2: Giá thuê hàng tháng là {amt} VNĐ, thanh toán vào ngày 05 đầu mỗi tháng. Tiền đặt cọc tương đương 02 tháng tiền thuê.",
                "Điều 3: Thời hạn thuê là 24 tháng kể từ ngày bàn giao mặt bằng. Kết thúc hợp đồng Bên B hoàn trả nguyên trạng căn hộ.",
            ],
            [
                "HỢP ĐỒNG THUÊ VĂN PHÒNG LÀM VIỆC",
                "Địa điểm thuê: Tòa nhà văn phòng số 28 đường Nguyễn Văn Linh. Diện tích sử dụng 120 m2.",
                "Tiền thuê văn phòng {amt} VNĐ/tháng chưa bao gồm phí điện, nước và phí quản lý tòa nhà.",
                "Bên thuê đặt cọc đảm bảo thực hiện hợp đồng và nhận bàn giao mặt bằng vào ngày {d1}.",
            ],
            [
                "HỢP ĐỒNG THUÊ KHO BÃI VÀ THIẾT BỊ VẬN HÀNH",
                "Bên A giao kho chứa hàng kèm xe nâng tiêu chuẩn cho Bên B thuê trong thời hạn 12 tháng với đơn giá {amt} đồng/tháng.",
                "Mọi sửa chữa kết cấu mái tôn và nền móng kho do Bên A chịu chi phí; Bên B chịu chi phí bảo dưỡng định kỳ.",
            ],
        ],
        "LABOR": [
            [
                "HỢP ĐỒNG LAO ĐỘNG XÁC ĐỊNH THỜI HẠN",
                "Người sử dụng lao động: {a}. Người lao động: {b}, CCCD: 001098012345.",
                "Điều 1: Công việc phải làm là Chuyên viên Phát triển Phần mềm tại trụ sở công ty. Thời hạn hợp đồng 12 tháng, thử việc 60 ngày.",
                "Điều 2: Mức lương chính hàng tháng {amt} VNĐ cùng phụ cấp ăn trưa, xăng xe và thưởng hiệu suất.",
                "Điều 3: Người lao động làm việc 08 giờ/ngày từ thứ Hai đến thứ Sáu, được đóng đầy đủ BHXH, BHYT, BHTN và nghỉ phép năm 12 ngày.",
            ],
            [
                "HỢP ĐỒNG THỬ VIỆC VÀ CAM KẾT NHÂN SỰ",
                "Công ty {a} tuyển dụng nhân sự {b} vào vị trí Kế toán tổng hợp. Lương trong thời gian thử việc bằng 85% lương chính thức.",
                "Người lao động tuân thủ nội quy lao động, chế độ chấm công, bảo hiểm xã hội và quy định chấm dứt hợp đồng theo Bộ luật Lao động.",
            ],
            [
                "PHỤ LỤC HỢP ĐỒNG LAO ĐỘNG VỀ ĐIỀU CHỈNH LƯƠNG VÀ CHỨC DANH",
                "Hai bên thống nhất bổ nhiệm người lao động giữ chức vụ Trưởng nhóm Pháp chế với mức thu nhập {amt} VNĐ/tháng.",
                "Các chế độ phép năm, bảo hiểm y tế, bảo hiểm thất nghiệp và giờ làm việc giữ nguyên theo hợp đồng gốc.",
            ],
        ],
        "NDA": [
            [
                "THỎA THUẬN BẢO MẬT THÔNG TIN (NDA)",
                "Bên tiết lộ: {a}. Bên tiếp nhận: {b}.",
                "Điều 1: Thông tin mật bao gồm mã nguồn phần mềm, dữ liệu khách hàng, báo cáo tài chính, chiến lược giá và bí mật kinh doanh.",
                "Điều 2: Bên tiếp nhận cam kết không sao chép, không tiết lộ thông tin mật cho bên thứ ba nếu chưa có chấp thuận bằng văn bản.",
                "Điều 3: Nghĩa vụ bảo mật tiếp tục có hiệu lực trong vòng 05 năm kể cả sau khi chấm dứt hợp tác.",
            ],
            [
                "CAM KẾT BẢO MẬT DỮ LIỆU VÀ KHÔNG TIẾT LỘ BÍ MẬT KINH DOANH",
                "Mọi tài liệu kỹ thuật, thiết kế thuật toán, thông tin cá nhân và tài liệu nội bộ trao đổi giữa {a} và {b} đều thuộc phạm vi bảo mật.",
                "Khi chấm dứt dự án, Bên tiếp nhận phải hoàn trả hoặc tiêu hủy toàn bộ bản sao thông tin mật và xác nhận bằng văn bản.",
            ],
            [
                "THỎA THUẬN BẢO MẬT HAI CHIỀU TRONG QUÁ TRÌNH THẨM ĐỊNH ĐẦU TƯ",
                "Hai bên chỉ sử dụng thông tin bảo mật cho mục đích đánh giá cơ hội hợp tác; nghiêm cấm khai thác trái phép hay chuyển giao cho đối thủ cạnh tranh.",
            ],
        ],
        "SALES": [
            [
                "HỢP ĐỒNG MUA BÁN HÀNG HÓA VÀ THIẾT BỊ",
                "Bên bán: {a}. Bên mua: {b}.",
                "Điều 1: Bên bán cung cấp 50 bộ máy chủ và thiết bị mạng đúng chủng loại, xuất xứ, quy cách kỹ thuật kèm CO/CQ.",
                "Điều 2: Tổng giá trị lô hàng là {amt} VNĐ đã bao gồm thuế GTGT 10%. Giao hàng tại kho Bên mua trong 15 ngày kể từ ngày tạm ứng.",
                "Điều 3: Bên bán bảo hành hàng hóa 24 tháng và đổi mới thiết bị nếu có lỗi phần cứng từ nhà sản xuất.",
            ],
            [
                "HỢP ĐỒNG CUNG ỨNG VẬT TƯ VÀ GIAO NHẬN HÀNG HÓA",
                "Bên mua đặt hàng lô nguyên vật liệu đóng gói theo đơn đặt hàng PO. Kiểm đếm số lượng và chất lượng hàng hóa tại cảng giao nhận.",
                "Bên bán xuất hóa đơn GTGT hợp lệ khi bàn giao đủ hàng hóa kèm phiếu giao nhận.",
            ],
            [
                "HỢP ĐỒNG MUA BÁN MÁY MÓC CÔNG NGHIỆP",
                "Tổng giá trị hợp đồng mua bán máy móc là {amt} VNĐ. Tạm ứng 30% khi ký, thanh toán 60% khi nhận hàng và 10% sau lắp đặt.",
                "Hàng hóa mới 100%, bảo hành chính hãng 18 tháng.",
            ],
        ],
    }

    amounts = ["12.000.000", "25.000.000", "45.000.000", "120.000.000", "350.000.000", "850.000.000"]
    dates = [("01/03/2026", "01/03/2027"), ("15/05/2026", "15/11/2026"), ("01/08/2026", "31/07/2028")]

    samples: list[dict[str, str]] = []
    for label, tpls in templates.items():
        for idx in range(90):
            tpl = tpls[idx % len(tpls)]
            a = parties_a[rng.randrange(len(parties_a))]
            b = parties_b[rng.randrange(len(parties_b))]
            amt = amounts[rng.randrange(len(amounts))]
            d1, d2 = dates[rng.randrange(len(dates))]
            lines = [line.format(a=a, b=b, amt=amt, d1=d1, d2=d2) for line in tpl]
            if idx % 2 == 1:
                lines.append("Hai bên ưu tiên thương lượng hòa giải; nếu không thành sẽ giải quyết tại Tòa án nhân dân có thẩm quyền.")
            text = "\n".join(lines)
            samples.append({"text": text, "label": label})

    rng.shuffle(samples)
    return samples


def _expand_templates(patterns: list[str], label: str, target_count: int, rng: random.Random) -> list[dict[str, str]]:
    parties = [
        ("Bên A", "Bên B"),
        ("Bên cho thuê", "Bên thuê"),
        ("Bên cung cấp", "Bên sử dụng dịch vụ"),
        ("Bên bán", "Bên mua"),
        ("Công ty", "Đối tác"),
        ("Chủ nhà", "Người thuê"),
        ("Nhà thầu", "Chủ đầu tư"),
        ("Doanh nghiệp", "Nhà cung cấp"),
    ]
    days = ["03 ngày", "05 ngày", "07 ngày", "10 ngày", "15 ngày", "20 ngày", "30 ngày", "45 ngày"]
    pcts = ["12%", "15%", "18%", "20%", "25%", "30%", "50%"]
    safe_pcts = ["2%", "3%", "5%", "6%", "8%"]
    amounts = [
        "10.000.000 VNĐ", "15.000.000 đồng", "25.000.000 VNĐ", "40.000.000 VNĐ",
        "60.000.000 đồng", "120.000.000 VNĐ", "150.000.000 VNĐ", "300.000.000 đồng",
    ]
    months = ["03 tháng", "06 tháng", "12 tháng", "18 tháng", "24 tháng", "36 tháng"]
    dates = ["15/06/2026", "30/07/2026", "01/09/2026", "15/10/2026", "31/12/2026", "31/03/2027"]
    cities = ["Hà Nội", "TP. Hồ Chí Minh", "Đà Nẵng", "Hải Phòng", "Cần Thơ", "Bình Dương"]
    prefixes = ["", "Điều 4: ", "Điều 7. ", "Khoản 2: ", "Mục 3. ", "- "]

    seen: set[str] = set()
    out: list[dict[str, str]] = []
    attempts = 0
    while len(out) < target_count and attempts < target_count * 12:
        attempts += 1
        pat = patterns[attempts % len(patterns)]
        pa, pb = parties[rng.randrange(len(parties))]
        pref = prefixes[rng.randrange(len(prefixes))]
        text = pref + pat.format(
            a=pa,
            b=pb,
            d=days[rng.randrange(len(days))],
            p=pcts[rng.randrange(len(pcts))],
            sp=safe_pcts[rng.randrange(len(safe_pcts))],
            amt=amounts[rng.randrange(len(amounts))],
            m=months[rng.randrange(len(months))],
            dt=dates[rng.randrange(len(dates))],
            city=cities[rng.randrange(len(cities))],
        )
        key = text.lower()
        if key not in seen:
            seen.add(key)
            out.append({"text": text, "label": label})
    return out


def _build_clause_risk_samples(rng: random.Random) -> list[dict[str, str]]:
    safe_patterns = [
        "{a} có quyền đơn phương chấm dứt hợp đồng nếu thông báo bằng văn bản cho {b} trước ít nhất {d}.",
        "Tổng mức phạt vi phạm hợp đồng giữa {a} và {b} không vượt quá {sp} giá trị phần nghĩa vụ bị vi phạm theo Điều 301 Luật Thương mại.",
        "Giá trị thanh toán {amt} được thanh toán bằng Đồng Việt Nam (VNĐ) sau khi có biên bản nghiệm thu và hóa đơn GTGT.",
        "{a} và {b} cam kết bảo mật toàn bộ thông tin tài chính, kỹ thuật và không tiết lộ cho bên thứ ba trừ trường hợp pháp luật yêu cầu.",
        "Trường hợp phát sinh tranh chấp, hai bên ưu tiên thương lượng hòa giải trong {d} trước khi đưa ra Tòa án nhân dân có thẩm quyền.",
        "Khi hợp đồng chấm dứt trước hạn do lỗi của {a}, {a} phải hoàn trả toàn bộ tiền đặt cọc cho {b} trong vòng {d}.",
        "{a} được vào kiểm tra tài sản thuê sau khi đã thông báo trước cho {b} ít nhất {d} vào giờ hành chính.",
        "Mọi sửa chữa kết cấu chịu lực, mái nhà và hệ thống ngầm do {a} chịu trách nhiệm; {b} thực hiện bảo dưỡng định kỳ thông thường.",
        "Nếu phát sinh sự kiện bất khả kháng như thiên tai, dịch bệnh, bên bị ảnh hưởng phải thông báo bằng văn bản trong {d} để xem xét miễn trách.",
        "Bên mua giữ quyền sở hữu trí tuệ nền tảng có sẵn của mình; sản phẩm phát triển riêng theo đơn đặt hàng được chuyển giao sau khi tất toán.",
        "Hợp đồng được ký bởi đại diện theo pháp luật của {a} (MST: 0109283746) và đại diện theo giấy ủy quyền hợp lệ của {b}.",
        "Hai bên tiến hành nghiệm thu sản phẩm bàn giao trong thời hạn {d} kể từ ngày {a} nhận được thông báo bàn giao.",
        "Thanh toán hoàn toàn bằng Đồng Việt Nam, tuyệt đối không thanh toán bằng USD hay ngoại tệ dưới mọi hình thức.",
        "{a} bảo hành sản phẩm và khắc phục miễn phí các lỗi kỹ thuật phát sinh trong thời hạn {m} kể từ ngày nghiệm thu.",
        "Khi hết hạn hợp đồng, nếu hai bên có nhu cầu gia hạn phải ký phụ lục gia hạn bằng văn bản trước ngày kết thúc {d}.",
        # Hard Negatives (cau chua tu nhay cam nhung hoan toan hop le & cong bang)
        "Hai bên không được tự ý hủy bỏ hợp đồng nếu không có sự đồng ý bằng văn bản hoặc báo trước tối thiểu 30 ngày.",
        "Mức phạt chậm thanh toán hoặc vi phạm không được phép vượt quá 8% theo đúng quy định pháp luật hiện hành.",
        "{a} không được quyền tự ý tăng giá thuê hoặc thay đổi đơn giá trong suốt thời hạn {m} trừ khi ký phụ lục thống nhất.",
        "Khi chấm dứt hợp đồng không do lỗi của {b}, {a} phải hoàn lại toàn bộ tiền cọc và chi phí đã tạm ứng chưa sử dụng.",
        "Chi phí gia cố tường nứt, chống dột mái tôn hay sửa chữa đường ống ngầm do chủ sở hữu tài sản chi trả hoàn toàn.",
        "Hai bên đều giữ đầy đủ quyền khiếu nại và khởi kiện tại Tòa án nhân dân nếu thương lượng không thành.",
        "Mức giá có tham khảo theo mặt bằng chung nhưng chỉ thanh toán bằng VNĐ, không giao dịch ngoại tệ trực tiếp.",
        "Bên nhận bảo mật được phép cung cấp tài liệu khi có yêu cầu bằng văn bản hợp lệ của Tòa án hoặc Cơ quan Thuế.",
        "Phiên bản phần mềm nền tảng có sẵn trước ngày {dt} thuộc quyền sở hữu của {b}; không chuyển giao tự động sang {a}.",
        "HĐ thanh toán chuyển khoản {amt} qua tài khoản công ty, xuất hóa đơn đỏ VAT đầy đủ đúng quy định.",
        "Chủ sở hữu hoặc {a} trực tiếp thanh toán mọi chi phí sửa chữa phần kết cấu mái nhà, nền móng và đường ống ngầm xuống cấp.",
        "Bên cho thuê chịu hoàn toàn trách nhiệm bảo trì kết cấu chịu lực, chống thấm dột tự nhiên của công trình.",
        "Hợp đồng ghi đầy đủ mã số thuế doanh nghiệp, địa chỉ trụ sở trên giấy ĐKKD và chữ ký Giám đốc đại diện pháp luật.",
        "Người ký hợp đồng là Tổng Giám đốc hoặc đại diện hợp pháp kèm giấy ủy quyền và thông tin MST, CCCD rõ ràng.",
        "Sau khi khách hàng chuyển khoản, bên bán phát hành hóa đơn VAT hợp lệ trong vòng {d}.",
        "Trường hợp bên cho thuê tự ý thu hồi tài sản trước thời hạn mà bên thuê không có lỗi thì phải bồi thường gấp đôi số tiền đã đặt cọc.",
        "Nếu {a} chủ động đòi lại mặt bằng trước kỳ hạn dù {b} không vi phạm, {a} có nghĩa vụ hoàn cọc và đền bù một khoản tương đương tiền đặt cọc.",
    ]

    term_penalty_patterns = [
        "{a} có quyền đơn phương chấm dứt hợp đồng ngay lập tức vào bất kỳ lúc nào mà không cần lý do và không cần báo trước.",
        "{a} được toàn quyền giữ lại 100% tiền đặt cọc kể cả khi chính {a} là bên tự ý hủy bỏ hợp đồng trước thời hạn.",
        "Nếu vi phạm bất kỳ điều khoản nhỏ nào, {b} chịu mức phạt hợp đồng {p} tổng giá trị hợp đồng và mất toàn bộ tiền cọc.",
        "{a} được miễn trừ hoàn toàn mọi trách nhiệm bồi thường thiệt hại, kể cả đối với lỗi cố ý hoặc gây thiệt hại nghiêm trọng cho {b}.",
        "Trong mọi trường hợp chấm dứt hợp đồng sớm, {b} không được hoàn trả bất kỳ khoản tiền nào đã thanh toán trước đó.",
        "{a} có thể hủy ngang hợp đồng bất cứ lúc nào mà không phải bồi thường hay hoàn trả tiền đặt cọc cho {b}.",
        "Phạt vi phạm được áp dụng ở mức {p} tổng giá trị hợp đồng, không giới hạn trần 8% và cộng thêm mọi chi phí phát sinh.",
        "Bên giữ cọc không có nghĩa vụ hoàn tiền cọc ngay cả khi giao kết không thể thực hiện do lỗi chủ quan của chính bên giữ cọc.",
        "{b} phải gánh toàn bộ rủi ro và bồi thường không giới hạn ngay cả đối với những sự kiện bất khả kháng ngoài tầm kiểm soát.",
        "{a} được quyền dừng thực hiện hoặc cắt ngang hợp đồng qua tin nhắn mà không cần giải trình hay thanh toán phần việc đã xong.",
        "Mọi khoản phí đã nộp trước của {b} sẽ bị tịch thu mất trắng nếu {a} đơn phương ngừng hợp tác.",
        "Vi phạm nhỏ cũng bị phạt {p} giá trị HĐ và chịu thêm toàn bộ thiệt hại gián tiếp không giới hạn.",
        "Khi {a} tự ý lấy lại tài sản thuê trước thời hạn thì số tiền cọc của {b} vẫn thuộc quyền sở hữu của {a}.",
        "{a} có quyền ngừng hợp đồng hoặc ngừng cho thuê vào bất cứ ngày nào cần thiết mà không cần giải thích hay thông báo trước.",
        "Ngay cả trường hợp {a} đơn phương thu hồi mặt bằng giữa chừng không do lỗi của {b}, khoản tiền cọc vẫn do {a} toàn quyền giữ lại.",
        "Bên nhận tiền đặt cọc không phải hoàn trả tiền cọc dù chính mình chủ động hủy hợp tác giữa kỳ.",
        "Nếu {a} tự ý đòi lại tài sản đang cho thuê giữa chừng thì {b} vẫn mất trắng toàn bộ tiền đặt cọc ban đầu.",
        "Phạt chậm trả tiền hoặc chậm bàn giao được tính 5% cho mỗi ngày chậm không có mức trần tối đa 8%.",
        "Hợp đồng tự động tái gia hạn thêm {m} và tự động trừ tiền qua tài khoản nếu {b} không báo trước đúng 90 ngày.",
    ]

    price_access_patterns = [
        "{a} được quyền tự ý điều chỉnh tăng giá dịch vụ hoặc tiền thuê lên bất kỳ mức nào vào bất cứ thời điểm nào mà không cần sự đồng ý của {b}.",
        "{a} có quyền vào kiểm tra mặt bằng, nhà ở hoặc hệ thống của {b} bất cứ lúc nào kể cả ban đêm mà không cần thông báo trước.",
        "{b} phải tự bỏ chi phí sửa chữa toàn bộ hư hỏng kết cấu tòa nhà, tường chịu lực, móng nhà và hệ thống điện nước ngầm của công trình.",
        "{a} có quyền đơn phương thay đổi phạm vi công việc, tăng khối lượng yêu cầu mà không phải thanh toán thêm chi phí cho {b}.",
        "{b} không được phép từ chối bất kỳ đợt kiểm tra đột xuất nào vào mọi khung giờ trong ngày kể cả ngày nghỉ lễ của {a}.",
        "Giá thuê có thể tăng thêm {p} bất cứ lúc nào theo thông báo đơn phương của {a}, nếu {b} không chấp nhận phải dọn đi trong 24 giờ.",
        "Mọi hư hỏng tự nhiên do xuống cấp kết cấu công trình cũ đều thuộc trách nhiệm tự chi trả toàn bộ của {b}.",
        "Đơn giá thuê phòng hoặc phí dịch vụ có thể thay đổi theo quyết định một chiều của chủ sở hữu tại {city} bất cứ tháng nào.",
        "{a} giữ chìa khóa dự phòng và có quyền mở cửa vào kiểm tra nơi ở hoặc kho hàng của {b} lúc nửa đêm.",
        "Nếu mái tôn dột, nền móng lún hay cột dầm bị nứt vỡ theo thời gian, {b} phải tự bỏ tiền gia cố sửa chữa.",
        "Toàn bộ kinh phí sửa chữa hoặc nâng cấp kết cấu chịu lực lâu năm của tòa nhà đều do bên thuê gánh chịu.",
        "Khách hàng có quyền bổ sung yêu cầu và giao thêm đầu việc phát sinh ngoài phạm vi ban đầu nhưng không tăng giá trị thanh toán.",
        "Bên nhận dịch vụ buộc phải hoàn thành các hạng mục công việc phát sinh theo chỉ đạo của {a} mà không được tính thêm tiền.",
        "{b} bị nghiêm cấm cho thuê lại hoặc chuyển nhượng mặt bằng dù được sự đồng ý, trong khi {a} tự ý tăng giá 40% bất kỳ lúc nào.",
        "{a} được toàn quyền chuyển nhượng hợp đồng hoặc tăng phụ phí quản lý gấp đôi mà {b} bắt buộc chấp nhận vô điều kiện.",
    ]

    dispute_ip_patterns = [
        "Mọi tranh chấp hai bên tự giải quyết nội bộ, {b} cam kết từ bỏ hoàn toàn quyền khởi kiện tại Tòa án nhân dân hoặc Trọng tài.",
        "Quyền quyết định cuối cùng đối với mọi bất đồng thuộc về {a}; {b} không có quyền khiếu nại lên cơ quan nhà nước.",
        "Toàn bộ quyền sở hữu trí tuệ nền tảng, mã nguồn có sẵn từ trước của {b} đều mặc nhiên chuyển sang thuộc quyền sở hữu vĩnh viễn của {a}.",
        "{b} bị cấm làm việc hoặc cung cấp dịch vụ cho bất kỳ khách hàng nào trong cùng ngành trên toàn lãnh thổ trong 10 năm mà không có bồi thường.",
        "{b} không được phép tiết lộ nội dung hợp đồng ngay cả khi có yêu cầu bắt buộc bằng văn bản từ Cơ quan Thuế hoặc Tòa án.",
        "Chỉ {a} có quyền lựa chọn cơ quan tài phán và hủy bỏ phán quyết nếu kết quả giải quyết tranh chấp bất lợi cho {a}.",
        "Khi có mâu thuẫn xảy ra, {b} chấp nhận phán quyết nội bộ của ban giám đốc {a} và không đưa vụ việc ra tòa.",
        "Các bộ thư viện, công cụ kỹ thuật và tài sản trí tuệ tạo lập trước ngày {dt} của {b} đều mặc định thuộc về {a}.",
        "Cấm {b} hợp tác với doanh nghiệp cùng ngành nghề trên toàn quốc trong {m} sau thanh lý mà không trả khoản hỗ trợ nào.",
        "{b} không được phép tham gia mọi dự án tương tự trên phạm vi toàn cầu trong nhiều năm sau thanh lý dù không có đền bù tài chính.",
    ]

    payment_fx_patterns = [
        "Giá hợp đồng được niêm yết là 25.000 USD và {b} thanh toán trực tiếp bằng ngoại tệ USD theo yêu cầu của {a}.",
        "{b} phải thanh toán trước 100% giá trị hợp đồng ({amt}) ngay khi ký và không được hoàn lại dù {a} chưa bàn giao nghiệm thu.",
        "{a} không có nghĩa vụ xuất hóa đơn GTGT cho các khoản thanh toán của {b} trong suốt thời hạn hợp đồng.",
        "{a} được quyền giữ lại vô thời hạn các đợt thanh toán đã đến hạn mà không phải chịu bất kỳ lãi suất chậm trả nào.",
        "Mức giá thuê và phí dịch vụ được quy đổi cố định theo USD tại thời điểm thanh toán bằng tiền mặt ngoại tệ.",
        "Chậm thanh toán quá 1 ngày bị phạt ngay {p} tổng giá trị hợp đồng mỗi tuần cho đến khi thanh toán đủ.",
        "Khách hàng thanh toán bằng tiền mặt đô la Mỹ hoặc EUR trực tiếp, bên bán không xuất hóa đơn đỏ VAT.",
        "Bên bán từ chối hoặc không phát hành hóa đơn GTGT hay hóa đơn đỏ VAT dù đã nhận thanh toán chuyển khoản công ty.",
        "Với các khoản phụ phí hoặc chi phí phát sinh ngoài, {a} không xuất hóa đơn tài chính VAT kể cả khi nhận chuyển khoản qua ngân hàng.",
        "{a} từ chối cung cấp hóa đơn VAT đỏ cho toàn bộ giá trị đơn hàng dù bên mua đã chuyển tiền vào tài khoản doanh nghiệp.",
        "{b} phải chuyển đủ 100% số tiền {amt} trước khi nhận hàng và chấp nhận mất tiền nếu hàng giao lỗi hoặc chậm.",
        "{a} được quyền treo công nợ vô thời hạn không tính lãi chậm trả và tự ý khấu trừ vào tiền của {b}.",
    ]

    missing_verif_patterns = [
        "{a} và {b} sẽ tự thỏa thuận miệng sau về đơn giá dịch vụ, tiến độ thanh toán và tiêu chuẩn nghiệm thu.",
        "Hợp đồng giữa {a} và {b} không quy định thời hạn bàn giao hay ngày kết thúc; giao khi nào thuận tiện.",
        "Người ký thay mặt {b} không cần chức danh đại diện theo pháp luật và không cần giấy ủy quyền bằng văn bản.",
        "Trường hợp ký thay Giám đốc nhưng hợp đồng không bắt buộc xuất trình hay đính kèm văn bản ủy quyền.",
        "Nhân viên ký thay {a} dù không phải Giám đốc và không có giấy ủy quyền hợp lệ đi kèm hợp đồng.",
        "{a} và {b} để trống thông tin Mã số thuế, số CCCD, địa chỉ trụ sở tại {city} và tài khoản ngân hàng.",
        "Không có quy trình kiểm thử hay biên bản nghiệm thu; {a} tự xác định hoàn thành không cần đối chiếu tiêu chuẩn.",
        "Chi phí phát sinh và phụ phí điện nước của {b} sẽ được {a} tự ước lượng sau mỗi tháng không cần hóa đơn chứng từ.",
        "Phạm vi công việc và danh mục sản phẩm bàn giao cho {b} được ghi chung chung, sẽ trao đổi qua điện thoại sau.",
        "Tiền đặt cọc và thời điểm {a} hoàn trả tiền cọc cho {b} không được nêu rõ trong hợp đồng này.",
        "{b} ký hợp đồng thay mặt doanh nghiệp mà thiếu dấu tròn, thiếu văn bản ủy quyền hợp lệ và thiếu mã số thuế.",
        "Thiếu thông số kỹ thuật, số lượng cụ thể và địa điểm giao hàng tại {city} khiến nghĩa vụ bàn giao của {a} chưa rõ.",
        "Không ghi ngày bắt đầu hiệu lực, thời điểm bàn giao hay cách nghiệm thu kết quả làm việc.",
        "Các khoản thu chi phụ phí hàng tháng tính theo ước lượng cảm tính không cần chứng từ đối chiếu.",
        "Hợp đồng thiếu chữ ký đại diện pháp luật, thiếu đóng dấu mộc công ty và thiếu địa chỉ giao dịch chính thức.",
        "Nội dung đầu việc chỉ mô tả sơ sài chung chung, không quy định cụ thể kết quả đầu ra hay thời hạn bàn giao.",
        "Phạm vi công việc diễn đạt đại khái chưa rõ sản phẩm phải giao, cũng không chốt số ngày thực hiện tối đa.",
        "Mức độ hoàn thành công việc đánh giá theo cảm tính một chiều, không có tiêu chuẩn đo lường hay mốc ngày kết thúc.",
    ]

    samples: list[dict[str, str]] = []
    samples.extend(_expand_templates(safe_patterns, "safe_standard", 360, rng))
    samples.extend(_expand_templates(term_penalty_patterns, "unfair_termination_penalty", 220, rng))
    samples.extend(_expand_templates(price_access_patterns, "unilateral_price_access", 160, rng))
    samples.extend(_expand_templates(dispute_ip_patterns, "dispute_ip_restriction", 150, rng))
    samples.extend(_expand_templates(payment_fx_patterns, "payment_currency_risk", 150, rng))
    samples.extend(_expand_templates(missing_verif_patterns, "missing_verification", 200, rng))
    rng.shuffle(samples)
    return samples


def _build_obligation_samples(rng: random.Random) -> list[dict[str, str]]:
    payment_patterns = [
        "{b} thanh toán tiền thuê {amt} định kỳ vào ngày 05 hàng tháng bằng chuyển khoản ngân hàng.",
        "{a} tạm ứng 30% giá trị hợp đồng ({amt}) trong vòng {d} kể từ ngày ký và thanh toán phần còn lại sau nghiệm thu.",
        "{b} đặt cọc số tiền {amt} trước ngày {dt} để đảm bảo thực hiện nghĩa vụ hợp đồng.",
        "{a} có trách nhiệm xuất hóa đơn GTGT hợp lệ cho {b} trong thời hạn {d} sau mỗi đợt thanh toán.",
        "{b} hoàn tất tất toán công nợ đợt cuối cùng và tiền lương tháng bằng VNĐ trước ngày {dt}.",
        "Hàng tháng {b} chuyển khoản phí dịch vụ {amt} vào tài khoản ngân hàng của {a} tại {city}.",
        "Thanh toán đợt 1 tương ứng 50% tổng giá trị hợp đồng ({amt}) chậm nhất trong {d} sau khi bàn giao.",
    ]
    delivery_patterns = [
        "{a} bàn giao toàn bộ mã nguồn, tài liệu hướng dẫn và môi trường vận hành cho {b} trước ngày {dt}.",
        "Hai bên {a} và {b} tiến hành kiểm tra, chạy thử và ký biên bản nghiệm thu giai đoạn 1 trong thời hạn {d}.",
        "{a} giao đủ số lượng hàng hóa đúng quy cách kỹ thuật tại kho của {b} tại {city} chậm nhất ngày {dt}.",
        "{a} nghiệm thu hoàn thành hạng mục thiết kế giao diện và bàn giao quyền quản trị hệ thống cho {b} trong {d}.",
        "{a} hoàn thành lắp đặt thiết bị tại công trình ở {city} và lập biên bản bàn giao đưa vào sử dụng trước {dt}.",
        "{b} phối hợp kiểm đếm sản phẩm và ký xác nhận biên bản bàn giao mặt bằng trong vòng {d}.",
        "Bên cung cấp thực hiện chạy kiểm thử UAT và bàn giao tài liệu đào tạo cho nhân sự {b} vào ngày {dt}.",
    ]
    warranty_patterns = [
        "{a} thực hiện bảo hành phần mềm miễn phí trong {m} kể từ ngày ký biên bản nghiệm thu cuối với {b}.",
        "{a} cam kết bảo trì định kỳ và khắc phục sự cố nghiêm trọng cho {b} trong vòng {d} làm việc.",
        "{a} đổi mới 1-1 thiết bị phần cứng bị lỗi kỹ thuật từ nhà sản xuất cho {b} trong thời gian bảo hành {m}.",
        "{a} hỗ trợ kỹ thuật, vá lỗi bảo mật và nâng cấp bản vá hệ thống cho {b} trong suốt thời hạn {m}.",
        "Nếu phát hiện sai sót sản phẩm trong thời gian bảo hành {m}, {a} phải sửa chữa miễn phí trong {d}.",
        "{a} chịu trách nhiệm bảo dưỡng định kỳ máy móc tại {city} mỗi quý một lần trong vòng {m}.",
        "Thời gian phản hồi xử lý lỗi hệ thống bảo trì là trong {d} kể từ lúc {b} gửi yêu cầu.",
    ]
    renewal_patterns = [
        "Nếu {a} và {b} có nhu cầu gia hạn hợp đồng, phải gửi thông báo gia hạn bằng văn bản trước ngày {dt}.",
        "Khi kết thúc thời hạn {m} hoặc chấm dứt hợp đồng, hai bên lập biên bản thanh lý trong vòng {d}.",
        "{b} có trách nhiệm hoàn trả mặt bằng, chìa khóa và tài sản thuê tại {city} theo nguyên trạng trước {dt}.",
        "Hợp đồng giữa {a} và {b} tự động gia hạn thêm {m} nếu không bên nào gửi văn bản chấm dứt trước {d}.",
        "{a} hoàn trả tiền đặt cọc {amt} và ký biên bản thanh lý hợp đồng sau khi {b} bàn giao lại tài sản.",
        "Muốn đơn phương chấm dứt hợp đồng trước hạn {m}, bên chấm dứt phải thông báo bằng văn bản trước {d}.",
        "Hai bên tiến hành đối chiếu công nợ và ký kết biên bản thanh lý chấm dứt nghĩa vụ vào ngày {dt}.",
    ]
    compliance_patterns = [
        "{a} có trách nhiệm thực hiện kê khai thuế GTGT, thuế TNDN và nộp hồ sơ BHXH đúng hạn hàng tháng cho {b}.",
        "{a} và {b} cam kết giữ bảo mật tuyệt đối bí mật kinh doanh, dữ liệu khách hàng trong suốt {m}.",
        "{b} phải tuân thủ đầy đủ quy định về an toàn lao động, phòng cháy chữa cháy và nội quy tòa nhà tại {city}.",
        "Định kỳ trước ngày {dt}, bộ phận nhân sự của {a} nộp báo cáo tăng giảm BHXH và quyết toán thuế TNCN.",
        "{b} cam kết bảo vệ thông tin cá nhân và tuân thủ quy định pháp luật về sở hữu trí tuệ trong {m}.",
        "{a} không được tiết lộ tài liệu mật, mã nguồn hay báo cáo tài chính của {b} cho bên thứ ba trong {m}.",
        "Các bên bảo đảm tuân thủ quy định pháp luật lao động, kê khai bảo hiểm xã hội bắt buộc và nộp thuế đầy đủ.",
    ]
    other_patterns = [
        "CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM - Độc lập - Tự do - Hạnh phúc, lập tại {city} ngày {dt}.",
        "{a} và {b} xác nhận trụ sở giao dịch chính đặt tại {city} để nhận thông báo hành chính.",
        "Hợp đồng giữa {a} và {b} được lập thành 02 bản tiếng Việt có giá trị pháp lý như nhau.",
        "Trong văn bản thỏa thuận giữa {a} và {b}, 'Ngày làm việc' là các ngày từ thứ Hai đến thứ Sáu trừ ngày lễ.",
        "Mọi sửa đổi bổ sung thỏa thuận giữa {a} và {b} phải lập thành phụ lục văn bản có chữ ký hợp lệ.",
        "Phần mở đầu ghi nhận thông tin pháp lý cơ bản của {a} và {b} khi ký kết tại {city}.",
        "Hợp đồng này thay thế toàn bộ các trao đổi, thư từ trước đây giữa {a} và {b} liên quan cùng nội dung.",
    ]

    samples: list[dict[str, str]] = []
    samples.extend(_expand_templates(payment_patterns, "payment", 110, rng))
    samples.extend(_expand_templates(delivery_patterns, "delivery", 110, rng))
    samples.extend(_expand_templates(warranty_patterns, "warranty", 110, rng))
    samples.extend(_expand_templates(renewal_patterns, "renewal", 110, rng))
    samples.extend(_expand_templates(compliance_patterns, "compliance", 110, rng))
    samples.extend(_expand_templates(other_patterns, "other_general", 100, rng))
    rng.shuffle(samples)
    return samples


def build_and_save_datasets(seed: int = 42, output_dir: Path | None = None) -> dict[str, Any]:
    out = Path(output_dir or DATA_DIR)
    out.mkdir(parents=True, exist_ok=True)
    rng = random.Random(seed)

    contracts = _build_contract_samples(rng)
    clauses = _build_clause_risk_samples(rng)
    obligations = _build_obligation_samples(rng)

    files = {
        "contracts": out / "contracts_dataset.json",
        "clauses": out / "clauses_risk_dataset.json",
        "obligations": out / "obligations_dataset.json",
    }
    files["contracts"].write_text(json.dumps(contracts, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    files["clauses"].write_text(json.dumps(clauses, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    files["obligations"].write_text(json.dumps(obligations, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    return {
        "contracts_count": len(contracts),
        "clauses_count": len(clauses),
        "obligations_count": len(obligations),
        "files": {k: str(v) for k, v in files.items()},
    }


if __name__ == "__main__":
    summary = build_and_save_datasets()
    print(json.dumps(summary, ensure_ascii=False, indent=2))
