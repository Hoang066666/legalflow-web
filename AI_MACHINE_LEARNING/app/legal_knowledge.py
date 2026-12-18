"""Du lieu phap ly Viet Nam, 12 tieu chi tuan thu C01-C12, 6 linh vuc luat va 3 nhom phan vai ben chiu trach nhiem."""

from __future__ import annotations

import json
import random
from pathlib import Path
from typing import Any

DATA_DIR = Path(__file__).resolve().parent.parent / "data"

LAW_DOMAIN_LABELS: dict[str, dict[str, str]] = {
    "LAO_DONG_TIEN_LUONG": {
        "field": "Lao động & Tiền lương",
        "law_basis": "Bộ luật Lao động 2019 & Nghị định 145/2020/NĐ-CP",
    },
    "CONG_NGHE_DU_LIEU": {
        "field": "Công nghệ & Dữ liệu",
        "law_basis": "Nghị định 13/2023/NĐ-CP về Bảo vệ dữ liệu cá nhân & Luật Giao dịch điện tử 2023",
    },
    "THUE_HOA_DON": {
        "field": "Thuế & Hóa đơn",
        "law_basis": "Luật Quản lý thuế 2019, Nghị định 123/2020/NĐ-CP & Nghị định 126/2020/NĐ-CP",
    },
    "BAT_DONG_SAN": {
        "field": "Bất động sản & Đất đai",
        "law_basis": "Luật Đất đai 2024, Luật Nhà ở 2023 & Luật Kinh doanh Bất động sản 2023",
    },
    "THUONG_MAI_DICH_VU": {
        "field": "Thương mại & Dịch vụ",
        "law_basis": "Bộ luật Dân sự 2015, Luật Thương mại 2005 & Pháp lệnh Ngoại hối",
    },
    "DOANH_NGHIEP_DAU_TU": {
        "field": "Doanh nghiệp & Đầu tư",
        "law_basis": "Luật Doanh nghiệp 2020, Luật Đầu tư 2020 & Luật Sở hữu trí tuệ 2022",
    },
}

# Bo 12 tieu chi chuan LegalFlow WF10 (C01 - C12) + OTHER
COMPLIANCE_CRITERIA: dict[str, dict[str, Any]] = {
    "C01": {
        "title": "Tư cách pháp lý và thông tin doanh nghiệp",
        "lawReference": "Điều 74, 92 BLDS 2015",
        "categoryId": "authority",
        "keywords": ["đăng ký kinh doanh", "đkkd", "mã số thuế", "mst", "địa chỉ trụ sở", "cccd", "căn cước"],
    },
    "C02": {
        "title": "Thẩm quyền của người ký hợp đồng",
        "lawReference": "Điều 137, 138 BLDS 2015",
        "categoryId": "authority",
        "keywords": ["đại diện theo pháp luật", "giấy ủy quyền", "giám đốc", "tổng giám đốc", "ký tên", "đóng dấu"],
    },
    "C03": {
        "title": "Phạm vi công việc và sản phẩm bàn giao rõ ràng",
        "lawReference": "Điều 513, 514 BLDS 2015",
        "categoryId": "scope",
        "keywords": ["phạm vi công việc", "mô tả công việc", "đối tượng hợp đồng", "sản phẩm bàn giao", "quy cách"],
    },
    "C04": {
        "title": "Quy trình và tiêu chuẩn nghiệm thu công việc",
        "lawReference": "Điều 517 BLDS 2015",
        "categoryId": "scope",
        "keywords": ["nghiệm thu", "biên bản nghiệm thu", "tiêu chuẩn chất lượng", "chạy thử", "uat"],
    },
    "C05": {
        "title": "Đơn vị tiền tệ thanh toán hợp lệ (VNĐ)",
        "lawReference": "Điều 22 Pháp lệnh Ngoại hối",
        "categoryId": "finance",
        "keywords": ["vnđ", "vnd", "đồng việt nam", "việt nam đồng", "usd", "ngoại tệ", "eur"],
    },
    "C06": {
        "title": "Tiến độ thanh toán và hóa đơn GTGT",
        "lawReference": "Nghị định 123/2020/NĐ-CP",
        "categoryId": "finance",
        "keywords": ["tiến độ thanh toán", "thanh toán", "đợt", "hóa đơn", "gtgt", "vat", "chuyển khoản"],
    },
    "C07": {
        "title": "Mức phạt vi phạm không vượt quá trần luật định (8%)",
        "lawReference": "Điều 301 Luật Thương mại 2005",
        "categoryId": "liability",
        "keywords": ["phạt vi phạm", "phạt hợp đồng", "mức phạt", "trần phạt", "8%"],
    },
    "C08": {
        "title": "Giới hạn và trách nhiệm bồi thường thiệt hại",
        "lawReference": "Điều 302 Luật Thương mại 2005",
        "categoryId": "liability",
        "keywords": ["bồi thường thiệt hại", "thiệt hại thực tế", "tổn thất", "giới hạn trách nhiệm", "bồi thường"],
    },
    "C09": {
        "title": "Điều khoản bảo mật thông tin và dữ liệu (NDA)",
        "lawReference": "Điều 387 BLDS 2015 & Nghị định 13/2023/NĐ-CP",
        "categoryId": "confidentiality",
        "keywords": ["bảo mật", "bí mật kinh doanh", "tiết lộ thông tin", "thông tin mật", "dữ liệu cá nhân"],
    },
    "C10": {
        "title": "Quyền sở hữu trí tuệ đối với sản phẩm tạo ra",
        "lawReference": "Luật Sở hữu trí tuệ 2005 (sđ 2022)",
        "categoryId": "confidentiality",
        "keywords": ["sở hữu trí tuệ", "bản quyền", "quyền tác giả", "mã nguồn", "sáng chế", "nhãn hiệu"],
    },
    "C11": {
        "title": "Sự kiện bất khả kháng và thủ tục thông báo",
        "lawReference": "Điều 156 BLDS & Điều 294 LTM 2005",
        "categoryId": "dispute",
        "keywords": ["bất khả kháng", "thiên tai", "dịch bệnh", "chiến tranh", "hỏa hoạn", "phong tỏa"],
    },
    "C12": {
        "title": "Cơ chế giải quyết tranh chấp hợp pháp",
        "lawReference": "Luật Trọng tài thương mại 2010",
        "categoryId": "dispute",
        "keywords": ["tranh chấp", "thương lượng", "hòa giải", "trọng tài", "tòa án", "viac", "khởi kiện"],
    },
}

COMPLIANCE_CRITERIA_WITH_OTHER: dict[str, str] = {
    **{k: v["title"] for k, v in COMPLIANCE_CRITERIA.items()},
    "OTHER": "Câu giới thiệu / điều khoản chung ngoài 12 tiêu chí",
}

PARTY_ROLE_LABELS: dict[str, str] = {
    "PARTY_A": "Bên A / Bên sử dụng / Bên thuê / Người SDLĐ / Bên mua",
    "PARTY_B": "Bên B / Nhà cung cấp / Bên cho thuê / Người lao động / Bên bán",
    "BOTH": "Hai bên cùng phối hợp thực hiện",
}

CLAUSE_SECTION_LABELS: dict[str, str] = {
    "PARTIES_PREAMBLE": "Thông tin chủ thể & Căn cứ ký kết",
    "SCOPE_DELIVERABLE": "Phạm vi công việc, Đối tượng & Bàn giao",
    "PRICE_PAYMENT": "Giá trị, Đặt cọc, Thanh toán & Hóa đơn",
    "ACCEPTANCE_WARRANTY": "Nghiệm thu, KPI & Bảo hành / Bảo trì",
    "DURATION_RENEWAL": "Thời hạn hiệu lực, Gia hạn & Hoàn trả",
    "PENALTY_LIABILITY": "Phạt vi phạm & Bồi thường thiệt hại",
    "TERMINATION": "Đơn phương chấm dứt & Thanh lý hợp đồng",
    "CONFIDENTIALITY_IP": "Bảo mật thông tin (NDA) & Sở hữu trí tuệ",
    "FORCE_MAJEURE": "Sự kiện Bất khả kháng & Miễn trách",
    "DISPUTE_GENERAL": "Giải quyết tranh chấp & Điều khoản chung",
}

# Tri thuc phap luat Viet Nam chuan hoa cho WF09, WF12, WF14
VN_LAW_KB: list[dict[str, str]] = [
    {
        "code": "BLDS-2015-22",
        "fieldCode": "THUONG_MAI_DICH_VU",
        "legalBasis": "Điều 137, 138 & Điều 401 Bộ luật Dân sự 2015",
        "topic": "Thẩm quyền đại diện ký kết, hiệu lực hợp đồng và giao dịch dân sự",
        "recommendation": "Kiểm tra giấy ủy quyền hợp lệ và thông tin đại diện theo pháp luật của cả hai bên trước khi ký.",
    },
    {
        "code": "LTM-2005-301",
        "fieldCode": "THUONG_MAI_DICH_VU",
        "legalBasis": "Điều 301 & Điều 302 Luật Thương mại 2005",
        "topic": "Trần phạt vi phạm hợp đồng tối đa 8%, chậm thanh toán và bồi thường thiệt hại trực tiếp",
        "recommendation": "Điều chỉnh mức phạt vi phạm xuống không quá 8% giá trị phần nghĩa vụ bị vi phạm và tách rõ điều khoản bồi thường thiệt hại.",
    },
    {
        "code": "NH-22",
        "fieldCode": "THUONG_MAI_DICH_VU",
        "legalBasis": "Điều 22 Pháp lệnh Ngoại hối 2005 (sửa đổi 2013)",
        "topic": "Hạn chế sử dụng ngoại tệ USD EUR trong niêm yết giá và thanh toán nội địa",
        "recommendation": "Chuyển đổi toàn bộ đơn giá niêm yết và điều khoản thanh toán sang Đồng Việt Nam (VNĐ).",
    },
    {
        "code": "TT-123",
        "fieldCode": "THUE_HOA_DON",
        "legalBasis": "Luật Quản lý thuế 2019, Nghị định 123/2020/NĐ-CP & Nghị định 125/2020/NĐ-CP",
        "topic": "Xuất hóa đơn điện tử GTGT VAT, kê khai thuế GTGT tháng quý, tạm nộp thuế TNDN và xử phạt chậm nộp",
        "recommendation": "Đối chiếu chứng từ đầu vào/đầu ra, xuất hóa đơn điện tử đúng thời điểm và nộp tờ khai XML qua eTax trước hạn để tránh tiền chậm nộp 0,03%/ngày.",
    },
    {
        "code": "LD-145",
        "fieldCode": "LAO_DONG_TIEN_LUONG",
        "legalBasis": "Bộ luật Lao động 2019, Nghị định 145/2020/NĐ-CP & Nghị định 12/2022/NĐ-CP",
        "topic": "Hợp đồng lao động, lương thử việc, báo cáo sử dụng lao động 6 tháng đầu cuối năm và bảo hiểm xã hội BHXH",
        "recommendation": "Hoàn tất rà soát danh sách hợp đồng thử việc, chứng từ chuyển tiền BHXH và nộp báo cáo qua Cổng DVC Quốc gia trước ngày 05/06 hoặc 05/12.",
    },
    {
        "code": "CN-13",
        "fieldCode": "CONG_NGHE_DU_LIEU",
        "legalBasis": "Nghị định 13/2023/NĐ-CP về Bảo vệ dữ liệu cá nhân & Luật Giao dịch điện tử 2023",
        "topic": "Xử lý dữ liệu cá nhân khách hàng, bảo mật hệ thống, chữ ký số và an toàn thông tin",
        "recommendation": "Bổ sung phụ lục cam kết bảo vệ dữ liệu cá nhân, thời hạn lưu trữ và gia hạn chữ ký số USB Token trước khi giao dịch điện tử.",
    },
    {
        "code": "BDS-2024",
        "fieldCode": "BAT_DONG_SAN",
        "legalBasis": "Luật Đất đai 2024, Luật Nhà ở 2023 & Điều 472-482 Bộ luật Dân sự 2015",
        "topic": "Thuê mặt bằng, đặt cọc thuê nhà, bảo trì kết cấu công trình và quyền sử dụng đất",
        "recommendation": "Ghi rõ điều kiện hoàn cọc, trách nhiệm sửa chữa kết cấu lớn thuộc bên cho thuê và thời hạn báo trước ít nhất 30 ngày khi trả mặt bằng.",
    },
    {
        "code": "DN-SHTT",
        "fieldCode": "DOANH_NGHIEP_DAU_TU",
        "legalBasis": "Luật Doanh nghiệp 2020, Luật Sở hữu trí tuệ 2022 & Luật Trọng tài thương mại 2010",
        "topic": "Tư cách pháp nhân, mã số thuế ĐKKD, quyền sở hữu trí tuệ phần mềm mã nguồn và cơ chế giải quyết tranh chấp VIAC Tòa án",
        "recommendation": "Ghi đầy đủ MST/ĐKKD các bên, tách biệt IP nền tảng có sẵn với sản phẩm bàn giao và giữ nguyên quyền khởi kiện tại Tòa án/VIAC.",
    },
]


def _fill_variants(patterns: list[str], label: str, target_count: int, rng: random.Random) -> list[dict[str, str]]:
    agencies = ["Chính phủ", "Bộ Tài chính", "Bộ Lao động - TBXH", "Bộ Thông tin và Truyền thông", "Quốc hội", "Tổng cục Thuế"]
    orgs = ["Công ty CP Minh Phát", "Công ty TNHH Sao Việt", "Công ty TNHH Công nghệ Đông Á", "Công ty CP Giải pháp Tân Tiến"]
    partners = ["Đối tác Việt An", "Nhà cung cấp An Khang", "Khách hàng Nam Á", "Đơn vị vận hành Hồng Hà"]
    months = ["3 tháng", "6 tháng", "12 tháng", "24 tháng", "36 tháng"]
    days = ["05 ngày", "07 ngày", "15 ngày", "30 ngày", "45 ngày"]
    pcts = ["5%", "8%", "10%", "15%", "20%", "30%"]
    amts = ["15.000.000 VNĐ", "45 triệu đồng", "120.000.000 VNĐ", "350 triệu đồng", "1,2 tỷ đồng"]
    dates = ["05/06/2026", "30/09/2026", "20/11/2026", "31/12/2026", "01/03/2027"]
    cities = ["Hà Nội", "TP. Hồ Chí Minh", "Đà Nẵng", "Bình Dương", "Hải Phòng"]
    prefixes = [
        "",
        "Điều 1: ",
        "Điều 2. ",
        "Khoản 1: ",
        "Khoản 2: ",
        "Theo thỏa thuận giữa hai bên tại {city}, ",
        "Các bên thống nhất quy định như sau: ",
        "Căn cứ văn bản ký kết tại {city}: ",
        "Mục chi tiết áp dụng tại {city} — ",
        "Ghi nhận điều khoản hiệu lực: ",
        "Nội dung rà soát hợp đồng: ",
        "Quy định áp dụng chung: ",
    ]

    seen: set[str] = set()
    rows: list[dict[str, str]] = []
    tries = 0
    while len(rows) < target_count and tries < target_count * 25:
        tries += 1
        pat = patterns[tries % len(patterns)]
        city = cities[rng.randrange(len(cities))]
        pref = prefixes[rng.randrange(len(prefixes))].format(city=city)
        body = pat.format(
            city=city,
            ag=agencies[rng.randrange(len(agencies))],
            a=orgs[rng.randrange(len(orgs))],
            b=partners[rng.randrange(len(partners))],
            m=months[rng.randrange(len(months))],
            d=days[rng.randrange(len(days))],
            p=pcts[rng.randrange(len(pcts))],
            amt=amts[rng.randrange(len(amts))],
            dt=dates[rng.randrange(len(dates))],
        )
        txt = f"{pref}{body}".strip()
        key = txt.lower()
        if key not in seen:
            seen.add(key)
            rows.append({"text": txt, "label": label})
    return rows


def _build_law_domain_samples(rng: random.Random) -> list[dict[str, str]]:
    domain_patterns: dict[str, list[str]] = {
        "LAO_DONG_TIEN_LUONG": [
            "Thông tư của {ag} hướng dẫn mức lương tối thiểu vùng, phụ cấp làm thêm giờ ban đêm và chế độ nghỉ phép năm đối với người lao động.",
            "Doanh nghiệp sử dụng từ 10 người lao động trở lên phải lập nội quy lao động bằng văn bản và gửi báo cáo tình hình sử dụng lao động 6 tháng đầu năm trước ngày {dt}.",
            "Tiền lương trong thời gian thử việc của nhân viên do hai bên thỏa thuận nhưng ít nhất phải bằng 85% mức lương công việc đó; thời gian thử việc không quá 60 ngày.",
            "Người sử dụng lao động phải trích đóng bảo hiểm xã hội bắt buộc, BHYT và bảo hiểm thất nghiệp đúng tỷ lệ quy định theo Luật Việc làm.",
            "Quy định mới về trợ cấp thôi việc, trợ cấp mất việc làm và thủ tục đơn phương chấm dứt hợp đồng lao động theo Bộ luật Lao động 2019.",
            "Nghị định quy định xử phạt hành chính tới {amt} đối với hành vi không giao kết hợp đồng lao động bằng văn bản hoặc chậm đóng BHXH.",
        ],
        "CONG_NGHE_DU_LIEU": [
            "Nghị định của {ag} quy định việc xử lý dữ liệu cá nhân khách hàng phải có sự đồng ý rõ ràng của chủ thể dữ liệu và lập hồ sơ đánh giá tác động.",
            "Doanh nghiệp cung cấp dịch vụ công nghệ thông tin phải áp dụng biện pháp mã hóa, kiểm soát truy cập và thông báo vi phạm dữ liệu cá nhân trong 72 giờ.",
            "Luật Giao dịch điện tử công nhận giá trị pháp lý của hợp đồng điện tử, thông điệp dữ liệu và chữ ký số công cộng trong giao kết thương mại.",
            "Dữ liệu nhạy cảm như thông tin tài chính, sinh trắc học và lịch sử giao dịch người dùng không được chuyển ra nước ngoài khi chưa hoàn tất thủ tục đánh giá.",
            "Các tổ chức vận hành hệ thống thông tin quan trọng phải bảo đảm an toàn an ninh mạng, lưu trữ nhật ký truy cập tối thiểu {m}.",
            "Hướng dẫn về định danh xác thực điện tử, bảo vệ thông tin riêng tư trên nền tảng trực tuyến và trách nhiệm lưu trữ dữ liệu tại Việt Nam.",
        ],
        "THUE_HOA_DON": [
            "Nghị định về hóa đơn, chứng từ yêu cầu tổ chức bán hàng hóa cung cấp dịch vụ phải lập hóa đơn điện tử có mã của cơ quan thuế khi chuyển giao quyền sở hữu.",
            "Người nộp thuế thực hiện kê khai thuế giá trị gia tăng GTGT theo tháng chậm nhất vào ngày 20 của tháng tiếp theo hoặc theo quý chậm nhất ngày cuối tháng đầu quý sau.",
            "Doanh nghiệp tạm nộp thuế thu nhập doanh nghiệp TNDN 4 quý bảo đảm tối thiểu 80% số thuế phải nộp cả năm để tránh bị tính tiền chậm nộp 0,03%/ngày.",
            "Thông tư của {ag} hướng dẫn khấu trừ thuế GTGT đầu vào đối với hóa đơn có giá trị từ {amt} trở lên phải có chứng từ thanh toán không dùng tiền mặt.",
            "Quy định mức phạt vi phạm thủ tục thuế đối với hành vi nộp chậm tờ khai XML trên cổng eTax quá {d} hoặc xuất sai thời điểm hóa đơn.",
            "Hướng dẫn quyết toán thuế thu nhập cá nhân TNCN, giảm trừ gia cảnh và kê khai bổ sung hồ sơ hoàn thuế điện tử.",
        ],
        "BAT_DONG_SAN": [
            "Luật Đất đai sửa đổi quy định nguyên tắc xác định giá đất theo thị trường, cấp giấy chứng nhận quyền sử dụng đất và điều kiện chuyển nhượng quyền thuê đất khu công nghiệp.",
            "Hợp đồng cho thuê nhà ở, sàn văn phòng hoặc kho bãi phải ghi rõ diện tích sàn, mục đích sử dụng, tiền đặt cọc và thời hạn hoàn trả mặt bằng khi hết {m}.",
            "Luật Kinh doanh bất động sản yêu cầu chủ đầu tư công khai thông tin dự án, bảo lãnh ngân hàng khi bán nhà ở hình thành trong tương lai.",
            "Quy định về đăng ký biến động đất đai, thế chấp quyền sử dụng đất tại tổ chức tín dụng và nghĩa vụ nộp tiền thuê đất hàng năm.",
            "Bên cho thuê mặt bằng có nghĩa vụ bảo đảm quyền sử dụng ổn định cho bên thuê và chịu chi phí sửa chữa lớn hư hỏng kết cấu công trình.",
            "Văn bản quy phạm của {ag} hướng dẫn giải tỏa đền bù thu hồi đất, bồi thường tái định cư và khung giá thuê mặt bằng thương mại.",
        ],
        "THUONG_MAI_DICH_VU": [
            "Theo Điều 301 Luật Thương mại 2005, mức phạt đối với vi phạm nghĩa vụ hợp đồng thương mại không được vượt quá 8% giá trị phần nghĩa vụ hợp đồng bị vi phạm.",
            "Pháp lệnh Ngoại hối quy định trên lãnh thổ Việt Nam mọi giao dịch, niêm yết giá và thanh toán trong hợp đồng nội địa phải thực hiện bằng Đồng Việt Nam.",
            "Nghĩa vụ bồi thường thiệt hại phát sinh khi có hành vi vi phạm gây tổn thất thực tế trực tiếp; lãi chậm trả tính theo lãi suất nợ quá hạn trung bình trên thị trường.",
            "Hợp đồng cung ứng dịch vụ thương mại có hiệu lực trong {m}; khi phát sinh sự kiện bất khả kháng phải thông báo bằng văn bản trong vòng {d}.",
            "Bộ luật Dân sự và Luật Bảo vệ quyền lợi người tiêu dùng cấm áp đặt điều khoản hợp đồng mẫu tước bỏ quyền khiếu nại khởi kiện hoặc đơn phương hủy hợp đồng vô lý.",
            "Quy định về giao nhận hàng hóa vận chuyển, chứng từ xuất xứ CO/CQ, bảo hành thiết bị và nghiệm thu dịch vụ giữa {a} với đối tác.",
        ],
        "DOANH_NGHIEP_DAU_TU": [
            "Luật Doanh nghiệp quy định người đại diện theo pháp luật của công ty cổ phần hoặc TNHH chịu trách nhiệm ký kết hợp đồng nhân danh doanh nghiệp theo Điều lệ.",
            "Hồ sơ thay đổi đăng ký kinh doanh ĐKKD, tăng giảm vốn điều lệ và thay đổi mã số thuế chi nhánh phải thông báo tới Phòng Đăng ký kinh doanh trong {d}.",
            "Luật Sở hữu trí tuệ bảo hộ quyền tác giả đối với chương trình máy tính, mã nguồn phần mềm, nhãn hiệu thương mại và sáng chế công nghiệp.",
            "Chế tài xử lý hành vi xâm phạm quyền sở hữu công nghiệp, làm giả nhãn hiệu hàng hóa hoặc sao chép bản quyền phần mềm máy tính trái phép.",
            "Nghị định hướng dẫn về giấy phép đầu tư nước ngoài, góp vốn mua cổ phần và thẩm quyền phê duyệt giao dịch có giá trị lớn bởi Đại hội đồng cổ đông.",
            "Thủ tục giải quyết tranh chấp thương mại đầu tư thông qua Trung tâm Trọng tài Quốc tế Việt Nam VIAC hoặc Tòa án nhân dân có thẩm quyền.",
            "Quy định về giải thể doanh nghiệp, sáp nhập M&A, công bố thông tin quản trị công ty và trách nhiệm liên đới của thành viên Hội đồng quản trị.",
        ],
    }
    samples: list[dict[str, str]] = []
    for lbl, pats in domain_patterns.items():
        samples.extend(_fill_variants(pats, lbl, 55, rng))
    rng.shuffle(samples)
    return samples


def _build_compliance_criteria_samples(rng: random.Random) -> list[dict[str, str]]:
    crit_patterns: dict[str, list[str]] = {
        "C01": [
            "Bên A là {a}, mã số thuế 0108234567, địa chỉ trụ sở chính ghi đúng trên Giấy chứng nhận đăng ký kinh doanh.",
            "Thông tin pháp nhân của {b} bao gồm tên doanh nghiệp, số ĐKKD, số tài khoản ngân hàng và mã số thuế hợp lệ.",
            "Hai bên ghi đầy đủ số căn cước công dân CCCD, nơi cư trú thường xuyên và mã số thuế cá nhân trong phần thông tin chủ thể.",
            "Giấy chứng nhận đăng ký doanh nghiệp của {a} xác nhận tư cách pháp nhân độc lập và ngành nghề kinh doanh phù hợp.",
        ],
        "C02": [
            "Hợp đồng được ký tên và đóng dấu tròn bởi Tổng Giám đốc đại diện theo pháp luật của {a} và Giám đốc {b}.",
            "Người ký thay mặt {b} xuất trình giấy ủy quyền hợp lệ bằng văn bản do Chủ tịch Hội đồng thành viên ký và đóng dấu.",
            "Chủ thể ký kết phải có đủ thẩm quyền đại diện theo pháp luật hoặc giấy ủy quyền còn hiệu lực tại thời điểm ký kết ngày {dt}.",
            "Bà Trần Thị Thu — Phó Giám đốc ký kết hợp đồng căn cứ theo văn bản ủy quyền số 18/UQ-2026 đính kèm phụ lục.",
        ],
        "C03": [
            "Phạm vi công việc bao gồm thiết kế, lập trình và bàn giao hệ thống quản lý theo đúng danh mục tính năng tại Phụ lục 01.",
            "Đối tượng hợp đồng là cung cấp lô thiết bị máy chủ đúng model, quy cách kỹ thuật và số lượng chi tiết trong đơn đặt hàng.",
            "{a} thực hiện gói dịch vụ tư vấn thuế và kiểm toán báo cáo tài chính hàng quý cho {b} theo phạm vi công việc đã thống nhất.",
            "Sản phẩm bàn giao cụ thể gồm mã nguồn đóng gói, tài liệu hướng dẫn quản trị và tập tin thiết kế gốc.",
        ],
        "C04": [
            "Sau khi {b} bàn giao sản phẩm, hai bên tiến hành kiểm thử chạy thử UAT và ký biên bản nghiệm thu trong vòng {d}.",
            "Quy trình nghiệm thu gồm 2 bước: kiểm tra tiêu chuẩn chất lượng kỹ thuật và lập biên bản xác nhận hoàn thành có chữ ký đại diện.",
            "Hạng mục chỉ được coi là hoàn tất khi đáp ứng đủ KPI và tiêu chuẩn nghiệm thu ghi nhận tại Phụ lục 02.",
            "Nếu phát hiện lỗi trong quá trình chạy thử nghiệm thu, {b} có thời hạn {d} để khắc phục trước khi ký biên bản.",
        ],
        "C05": [
            "Tổng giá trị hợp đồng là {amt} và mọi khoản thanh toán đều được niêm yết, thực hiện bằng Đồng Việt Nam (VNĐ).",
            "Hai bên thống nhất thanh toán hoàn toàn bằng VNĐ qua chuyển khoản ngân hàng, tuyệt đối không quy đổi hoặc trả bằng ngoại tệ USD.",
            "Đơn giá dịch vụ và tiền đặt cọc được xác định bằng Việt Nam Đồng phù hợp với quy định tại Pháp lệnh Ngoại hối.",
            "Giá hợp đồng tạm tính theo 15.000 USD nhưng thanh toán trực tiếp bằng tiền mặt ngoại tệ USD vào tài khoản cá nhân.",
        ],
        "C06": [
            "Tiến độ thanh toán chia làm 3 đợt theo mốc nghiệm thu; {b} xuất hóa đơn GTGT VAT hợp lệ trước mỗi đợt chuyển khoản.",
            "Trong vòng {d} kể từ khi nhận đủ chứng từ đề nghị thanh toán và hóa đơn điện tử GTGT, {a} chuyển khoản thanh toán cho {b}.",
            "Điều kiện thanh toán mỗi kỳ bao gồm biên bản nghiệm thu giai đoạn, giấy đề nghị thanh toán và hóa đơn đỏ VAT đúng quy định.",
            "Không xuất hóa đơn tài chính GTGT dù khách hàng đã chuyển khoản qua tài khoản công ty.",
        ],
        "C07": [
            "Nếu bên nào vi phạm nghĩa vụ hợp đồng sẽ chịu mức phạt vi phạm là {p} nhưng tổng mức phạt tối đa không vượt quá 8% giá trị phần nghĩa vụ vi phạm.",
            "Mức phạt chậm tiến độ giao hàng được ấn định bằng 20% tổng giá trị hợp đồng, vượt quá giới hạn trần phạt theo Luật Thương mại.",
            "Hai bên thống nhất áp dụng chế tài phạt vi phạm hợp đồng ở mức 5% phần nghĩa vụ bị vi phạm đúng Điều 301 LTM 2005.",
            "Bất kỳ vi phạm nhỏ nào đều phải nộp phạt hợp đồng 15% tổng giá trị gói thầu cộng dồn theo ngày.",
        ],
        "C08": [
            "Bên có lỗi gây ra tổn thất phải bồi thường toàn bộ thiệt hại thực tế trực tiếp phát sinh cho bên bị vi phạm theo Điều 302 LTM.",
            "Tổng giới hạn trách nhiệm bồi thường thiệt hại của mỗi bên không vượt quá giá trị hợp đồng đã thanh toán, trừ trường hợp cố ý.",
            "Ngoài khoản phạt vi phạm, bên vi phạm nghĩa vụ còn phải đền bù các chi phí khắc phục hậu quả và thiệt hại thực tế có hóa đơn chứng từ.",
            "Nhà cung cấp được miễn trách nhiệm bồi thường thiệt hại hoàn toàn ngay cả khi gây mất mát dữ liệu do lỗi cố ý.",
        ],
        "C09": [
            "Các bên cam kết giữ bảo mật tuyệt đối mọi thông tin mật, bí mật kinh doanh và dữ liệu khách hàng trong suốt {m} sau thanh lý.",
            "Bên tiếp nhận không được tiết lộ tài liệu kỹ thuật, giá thành hay thông tin mật cho bên thứ ba nếu chưa có văn bản chấp thuận.",
            "Mọi thông tin cá nhân và dữ liệu người dùng được bảo vệ nghiêm ngặt tuân thủ Nghị định 13/2023/NĐ-CP và thỏa thuận NDA.",
            "Nghĩa vụ bảo mật không áp dụng đối với thông tin đã công khai hợp pháp hoặc khi phải cung cấp theo yêu cầu của Tòa án.",
        ],
        "C10": [
            "Quyền sở hữu trí tuệ và bản quyền tác giả đối với mã nguồn phần mềm phát triển mới thuộc về {a} sau khi thanh toán đủ giá trị hợp đồng.",
            "Các công cụ nền tảng có sẵn từ trước vẫn thuộc bản quyền sở hữu trí tuệ của bên cung cấp; không tự động chuyển nhượng.",
            "{b} cam kết sản phẩm thiết kế không xâm phạm nhãn hiệu, sáng chế hay quyền tác giả của bất kỳ bên thứ ba nào.",
            "Mọi thư viện và quyền sở hữu trí tuệ tạo lập trước ngày ký hợp đồng của nhà thầu mặc nhiên thuộc về bên thuê.",
        ],
        "C11": [
            "Trường hợp xảy ra sự kiện bất khả kháng như thiên tai, bão lụt, dịch bệnh hoặc phong tỏa, bên bị ảnh hưởng được miễn trách nhiệm nếu báo trong {d}.",
            "Khi chiến tranh, hỏa hoạn hoặc thay đổi pháp luật đột ngột làm hợp đồng không thể thực hiện, hai bên cùng bàn bạc điều chỉnh tiến độ.",
            "Bên gặp sự kiện bất khả kháng phải gửi thông báo bằng văn bản kèm xác nhận của cơ quan chức năng trong vòng {d}.",
            "Ngay cả khi xảy ra thiên tai bất khả kháng, bên thực hiện vẫn phải bồi thường toàn bộ tổn thất không giới hạn.",
        ],
        "C12": [
            "Mọi tranh chấp phát sinh ưu tiên giải quyết bằng thương lượng hòa giải; nếu không thành sau {d} sẽ đưa ra Trung tâm Trọng tài Quốc tế VIAC.",
            "Trường hợp bất đồng không thể tự hòa giải, một trong hai bên có quyền khởi kiện ra Tòa án nhân dân có thẩm quyền tại Hà Nội giải quyết.",
            "Án phí và chi phí trọng tài thương mại do bên thua kiện chịu theo phán quyết có hiệu lực của Hội đồng Trọng tài.",
            "Nếu phát sinh tranh chấp, hai bên tự giải quyết nội bộ và bên thuê từ bỏ quyền khởi kiện tại Tòa án nhân dân.",
        ],
        "OTHER": [
            "CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM - Độc lập - Tự do - Hạnh phúc.",
            "Hợp đồng này được lập thành 02 bản gốc bằng tiếng Việt có giá trị pháp lý ngang nhau, mỗi bên giữ 01 bản.",
            "Hiệu lực hợp đồng bắt đầu kể từ ngày {dt} sau khi đại diện hợp pháp hai bên hoàn tất ký tên.",
            "Thỏa thuận này thay thế toàn bộ bản nháp, email và trao đổi miệng trước đây giữa hai công ty.",
        ],
    }
    samples: list[dict[str, str]] = []
    for crit, pats in crit_patterns.items():
        samples.extend(_fill_variants(pats, crit, 60, rng))
    rng.shuffle(samples)
    return samples


def _build_party_role_samples(rng: random.Random) -> list[dict[str, str]]:
    patterns: dict[str, list[str]] = {
        "PARTY_A": [
            "Bên A có trách nhiệm tạm ứng 30% giá trị hợp đồng ({amt}) cho Bên B trong vòng {d} kể từ ngày ký.",
            "Bên thuê (Bên A) thanh toán tiền dịch vụ đúng hạn vào ngày 05 hàng tháng bằng chuyển khoản ngân hàng.",
            "Bên A kiểm tra hóa đơn GTGT đầu vào và thực hiện lệnh thanh toán qua ngân hàng trong thời hạn {d}.",
            "Bên sử dụng dịch vụ bàn giao mặt bằng, tài liệu đầu vào và cấp quyền truy cập hệ thống cho nhà cung cấp trước ngày {dt}.",
            "Người mua (Bên A) cử nhân sự phối hợp kiểm đếm hàng hóa, nghiệm thu sản phẩm và hoàn tất tất toán công nợ trong {d}.",
            "Bên thuê mặt bằng chịu trách nhiệm nộp tiền thuê nhà hàng tháng đúng kỳ và thanh toán chi phí điện nước theo đồng hồ riêng.",
            "Công ty sử dụng lao động (Bên A) thực hiện chi trả lương, phụ cấp và đóng bảo hiểm xã hội BHXH đầy đủ cho nhân viên hàng tháng.",
            "Bên A thông báo trước {d} bằng văn bản nếu có nhu cầu gia hạn hợp đồng sang chu kỳ {m} tiếp theo.",
        ],
        "PARTY_B": [
            "Bên B chịu trách nhiệm thiết kế, lập trình và bàn giao toàn bộ mã nguồn sản phẩm hoàn chỉnh trước ngày {dt}.",
            "Nhà cung cấp (Bên B) phát hành hóa đơn điện tử GTGT hợp lệ cho Bên A trong vòng {d} kể từ khi nhận đủ tiền.",
            "Bên cho thuê (Bên B) bàn giao nguyên trạng căn hộ, thẻ từ, chìa khóa và bảo trì sửa chữa hư hỏng kết cấu lớn trong suốt {m}.",
            "Bên bán thực hiện bảo hành miễn phí toàn bộ lỗi kỹ thuật phần cứng trong thời hạn {m} và đổi mới thiết bị hỏng do lỗi sản xuất.",
            "Người lao động (Bên B) hoàn thành chỉ tiêu công việc được giao, giữ bí mật tài liệu và bàn giao công việc trước khi nghỉ việc.",
            "Bên cung cấp dịch vụ cam kết hỗ trợ khắc phục sự cố hệ thống 24/7 và bảo dưỡng thiết bị định kỳ hàng quý.",
            "Bên nhận thầu (Bên B) hoàn trả tiền đặt cọc {amt} hoặc đền bù thiệt hại nếu chậm giao hàng quá {d}.",
            "Nhân viên nhận việc tuân thủ nội quy giờ giấc của công ty và bàn giao đầy đủ tài liệu khi chấm dứt hợp đồng.",
        ],
        "BOTH": [
            "Hai bên cùng phối hợp tổ chức chạy thử UAT và lập biên bản nghiệm thu giai đoạn trước ngày {dt}.",
            "Bên A và Bên B cam kết giữ bí mật tuyệt đối toàn bộ thông tin tài chính, kỹ thuật và dữ liệu khách hàng trong {m}.",
            "Khi kết thúc thời hạn hợp đồng hoặc chấm dứt trước hạn, hai bên tiến hành đối chiếu công nợ và ký biên bản thanh lý.",
            "Cả hai bên có nghĩa vụ thông báo ngay bằng văn bản trong vòng {d} khi xảy ra sự kiện bất khả kháng.",
            "Hai bên tuân thủ đầy đủ quy định về an toàn lao động, phòng cháy chữa cháy và luật bảo vệ dữ liệu cá nhân.",
            "Mọi sửa đổi bổ sung hợp đồng phải được cả Bên A và Bên B thống nhất bằng phụ lục văn bản có chữ ký hợp lệ.",
            "Các bên cùng chịu trách nhiệm rà soát, đối chiếu hồ sơ kê khai và cập nhật thay đổi quy định pháp luật liên quan.",
        ],
    }
    samples: list[dict[str, str]] = []
    for lbl, pats in patterns.items():
        samples.extend(_fill_variants(pats, lbl, 100, rng))
    rng.shuffle(samples)
    return samples


def _build_clause_section_samples(rng: random.Random) -> list[dict[str, str]]:
    sec_patterns: dict[str, list[str]] = {
        "PARTIES_PREAMBLE": [
            "Bên A: {a}, địa chỉ trụ sở tại {city}, mã số thuế 0108899112, đại diện theo pháp luật là Giám đốc.",
            "Bên B: {b}, số giấy chứng nhận ĐKKD 0312233445, địa chỉ tại {city}, người đại diện hợp pháp.",
            "Căn cứ Bộ luật Dân sự 2015 và Luật Thương mại 2005, hai bên cùng thỏa thuận ký kết hợp đồng này.",
        ],
        "SCOPE_DELIVERABLE": [
            "Điều 1. Phạm vi công việc: {b} thực hiện thiết kế giao diện website, phát triển API và bàn giao mã nguồn cho {a}.",
            "Bên cho thuê giao căn nhà nguyên căn hoặc mặt bằng diện tích 120m2 kèm chìa khóa và trang thiết bị cho {b} sử dụng.",
            "Hàng hóa gồm 100 bộ thiết bị phần cứng mới nguyên hộp kèm chứng nhận xuất xứ CO/CQ giao tại kho {city}.",
        ],
        "PRICE_PAYMENT": [
            "Điều 2. Giá trị hợp đồng là {amt} bằng Đồng Việt Nam (VNĐ), chia làm 3 đợt chuyển khoản qua ngân hàng.",
            "Bên thuê đặt cọc số tiền {amt} tương đương 02 tháng tiền thuê và thanh toán hàng tháng vào ngày 05 kèm hóa đơn GTGT.",
            "Thanh toán tạm ứng 30% ngay khi ký; xuất hóa đơn đỏ VAT hợp lệ trước khi chuyển khoản các đợt tiếp theo.",
        ],
        "ACCEPTANCE_WARRANTY": [
            "Điều 3. Quy trình nghiệm thu: hai bên chạy thử UAT trong vòng {d} và ký biên bản nghiệm thu đạt yêu cầu.",
            "Bên cung cấp bảo hành sản phẩm và sửa lỗi kỹ thuật miễn phí trong {m} kể từ ngày bàn giao chính thức.",
            "Đơn vị kỹ thuật trực hỗ trợ xử lý sự cố 24/7 và bảo trì hệ thống định kỳ 06 tháng một lần.",
        ],
        "DURATION_RENEWAL": [
            "Điều 4. Thời hạn hợp đồng là {m} tính từ ngày {dt}; hết hạn hai bên bàn giao hoàn trả hiện trạng mặt bằng.",
            "Nếu không có văn bản thông báo ngừng hợp tác trước {d}, hợp đồng sẽ được xem xét gia hạn thêm {m}.",
            "Thời hạn thử việc 60 ngày và thời hạn hợp đồng lao động xác định là 12 tháng kể từ ngày nhận việc.",
        ],
        "PENALTY_LIABILITY": [
            "Điều 5. Phạt vi phạm: bên chậm thực hiện nghĩa vụ chịu phạt tối đa 8% giá trị phần nghĩa vụ bị vi phạm.",
            "Bên vi phạm phải bồi thường toàn bộ thiệt hại thực tế trực tiếp phát sinh cho bên còn lại theo Điều 302 LTM 2005.",
            "Trường hợp chậm thanh toán quá {d}, mức phạt áp dụng không vượt trần 8% và không miễn trừ lỗi cố ý.",
        ],
        "TERMINATION": [
            "Điều 6. Đơn phương chấm dứt: mỗi bên có quyền chấm dứt hợp đồng nếu thông báo bằng văn bản trước ít nhất {d}.",
            "Khi thanh lý hợp đồng trước hạn, hai bên tiến hành đối chiếu công nợ và hoàn trả tiền cọc trong {d}.",
            "Hợp đồng chấm dứt ngay khi một bên mất khả năng thanh toán hoặc vi phạm nghiêm trọng mà không khắc phục sau {d}.",
        ],
        "CONFIDENTIALITY_IP": [
            "Điều 7. Bảo mật thông tin: các bên giữ kín bí mật kinh doanh, dữ liệu khách hàng trong suốt {m} sau thanh lý.",
            "Toàn bộ quyền sở hữu trí tuệ, bản quyền mã nguồn phát triển mới thuộc về {a}; công cụ nền tảng giữ nguyên cho {b}.",
            "Việc xử lý dữ liệu cá nhân người dùng phải tuân thủ Nghị định 13/2023/NĐ-CP và thỏa thuận NDA.",
        ],
        "FORCE_MAJEURE": [
            "Điều 8. Bất khả kháng: thiên tai, bão lụt, hỏa hoạn, dịch bệnh hoặc lệnh phong tỏa làm gián đoạn thực hiện nghĩa vụ.",
            "Bên gặp sự kiện bất khả kháng được miễn trách nhiệm nếu thông báo bằng văn bản cho bên kia trong vòng {d}.",
            "Hai bên phối hợp gia hạn tiến độ tương ứng với thời gian diễn ra sự kiện khách quan bất khả kháng.",
        ],
        "DISPUTE_GENERAL": [
            "Điều 9. Giải quyết tranh chấp: hai bên ưu tiên thương lượng hòa giải trong {d}; nếu không thành đưa ra Trọng tài VIAC.",
            "Mọi tranh chấp không tự hòa giải được sẽ nộp đơn khởi kiện tại Tòa án nhân dân có thẩm quyền tại {city}.",
            "Điều khoản chung: hợp đồng lập thành 02 bản gốc có giá trị pháp lý ngang nhau kể từ ngày ký.",
        ],
    }
    samples: list[dict[str, str]] = []
    for sec, pats in sec_patterns.items():
        samples.extend(_fill_variants(pats, sec, 50, rng))
    rng.shuffle(samples)
    return samples


def build_and_save_v3_datasets(seed: int = 42, output_dir: Path | None = None) -> dict[str, Any]:
    out = Path(output_dir or DATA_DIR)
    out.mkdir(parents=True, exist_ok=True)
    rng = random.Random(seed + 100)

    law_domains = _build_law_domain_samples(rng)
    compliance_criteria = _build_compliance_criteria_samples(rng)
    party_roles = _build_party_role_samples(rng)
    clause_sections = _build_clause_section_samples(rng)

    files = {
        "law_domains": out / "law_domains_dataset.json",
        "compliance_criteria": out / "compliance_criteria_dataset.json",
        "party_roles": out / "party_roles_dataset.json",
        "clause_sections": out / "clause_sections_dataset.json",
    }
    files["law_domains"].write_text(json.dumps(law_domains, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    files["compliance_criteria"].write_text(json.dumps(compliance_criteria, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    files["party_roles"].write_text(json.dumps(party_roles, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    files["clause_sections"].write_text(json.dumps(clause_sections, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    return {
        "law_domains_count": len(law_domains),
        "compliance_criteria_count": len(compliance_criteria),
        "party_roles_count": len(party_roles),
        "clause_sections_count": len(clause_sections),
        "files": {k: str(v) for k, v in files.items()},
    }
