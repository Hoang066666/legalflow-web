"""Tri thuc huong dan web LegalFlow, tap train Intent (Model #8) & Golden Eval cho Chatbox noi bo."""

from __future__ import annotations

import json
import random
from pathlib import Path
from typing import Any

CHAT_INTENT_LABELS: dict[str, str] = {
    "CONTRACT_RISK": "Hỏi rủi ro, lỗi sai, phạt vượt 8%, mâu thuẫn hợp đồng",
    "CLAUSE_SEARCH": "Tìm kiếm / giải thích một điều khoản cụ thể trong hợp đồng",
    "CONTRACT_SUMMARY": "Tóm tắt hợp đồng, phân loại, các bên, giá trị, thông tin thiếu",
    "CONTRACT_COMPLIANCE": "Kiểm tra điểm tuân thủ & Checklist C01–C12",
    "CONTRACT_OBLIGATIONS": "Hỏi nghĩa vụ, thời hạn thanh toán/nghiệm thu, bên thực hiện",
    "REWRITE_CLAUSE": "Nhờ sửa/viết lại điều khoản lỗi hoặc xin mẫu hợp đồng chuẩn",
    "LAW_PORTFOLIO": "Hỏi tóm tắt văn bản pháp luật & tác động lên hợp đồng",
    "ALERTS_DECLARATIONS": "Hỏi cảnh báo khẩn, Health Score & hồ sơ kê khai bắt buộc",
    "APP_GUIDE": "Hướng dẫn sử dụng các màn hình & quy trình WF01–WF14 trên web",
    "OUT_OF_SCOPE": "Câu hỏi ngoài phạm vi web LegalFlow (từ chối trả lời)",
}

# Tri thuc cac trang & quy trinh co san tren web LegalFlow (WF01-WF14)
WEB_APP_GUIDE_KB: list[dict[str, str]] = [
    {
        "id": "guide-upload-wf01-02",
        "page": "upload",
        "title": "Tiếp nhận tài liệu & Tách điều khoản (WF01, WF02)",
        "guide": (
            "Vào menu 'Tiếp nhận tài liệu' để tải file .TXT, .DOCX hoặc .PDF (hoặc bản scan ở AI Studio OCR). "
            "Hệ thống lưu hợp đồng rồi chạy WF01 chuẩn hóa/đánh số từng dòng làm tọa độ dẫn chứng và WF02 tự động tách cấu trúc Điều 1..N."
        ),
    },
    {
        "id": "guide-workspace-wf03-10-11",
        "page": "contracts",
        "title": "Không gian Chi tiết Hợp đồng (WF03, WF05, WF06, WF10, WF11)",
        "guide": (
            "Vào menu 'Hợp đồng' và mở hợp đồng cần xem. Bên trong có 6 tab: 'Tổng quan', 'Nội dung & Điều khoản', "
            "'Phân tích AI' (bấm 'Rà soát rủi ro AI' cho WF03 hoặc 'Tóm tắt & Phân loại' cho WF05), 'Phiên bản & Mẫu' (WF06), "
            "'Tuân thủ & Luật' (chạy Checklist C01–C12 WF10) và 'Nghĩa vụ & Cảnh báo' (trích mốc hạn WF11)."
        ),
    },
    {
        "id": "guide-studio-wf04-06",
        "page": "studio",
        "title": "Soạn thảo & Phân tích phiên bản (WF04, WF05, WF06)",
        "guide": (
            "Vào menu 'Soạn thảo & Phân tích': tab WF04 cho phép chọn mẫu chuẩn điền thông tin các bên tạo bản nháp rồi bấm chuyển thành hợp đồng chính thức; "
            "tab WF05 tóm tắt nhanh văn bản bất kỳ; tab WF06 đối chiếu phiên bản V1 và V2 để liệt kê thêm/xóa/sửa và mức tác động rủi ro."
        ),
    },
    {
        "id": "guide-laws-wf07-08-09",
        "page": "laws",
        "title": "Theo dõi Luật & Quét tác động (WF07, WF08, WF09)",
        "guide": (
            "Vào menu 'Theo dõi luật': dùng nút thu thập từ Web API (dulieuphapluat.vn + Tavily WF07) hoặc thêm văn bản thủ công, "
            "sau đó bấm 'Tóm tắt AI' (WF08) và 'Quét tác động danh mục' (WF09) để tìm các hợp đồng đang hiệu lực bị ảnh hưởng bởi luật mới."
        ),
    },
    {
        "id": "guide-compliance-deadlines",
        "page": "compliance",
        "title": "Kiểm tra Tuân thủ C01–C12 & Thời hạn Nghĩa vụ (WF10, WF11)",
        "guide": (
            "Menu 'Kiểm tra tuân thủ' tổng hợp kết quả chấm 12 tiêu chí C01–C12 (MST, thẩm quyền, VNĐ, trần phạt 8%, NDA, IP, bất khả kháng, giải quyết tranh chấp). "
            "Menu 'Thời hạn & Nghĩa vụ' hiển thị toàn bộ mốc thanh toán, nghiệm thu, bảo hành sắp đến hạn hoặc quá hạn của Bên mình/Đối tác."
        ),
    },
    {
        "id": "guide-declarations-reports",
        "page": "declarations",
        "title": "Kê khai bắt buộc & Cảnh báo Báo cáo điều hành (WF14, WF12)",
        "guide": (
            "Menu 'Kê khai bắt buộc' (WF14) theo dõi các tờ khai Thuế GTGT/TNDN, BHXH, báo cáo lao động cùng checklist chứng từ XML/PDF trước khi nộp. "
            "Menu 'Cảnh báo & Báo cáo' (WF12) tổng hợp Health Score toàn danh mục, các điểm nóng cần xử lý trong 24h và xuất báo cáo điều hành."
        ),
    },
    {
        "id": "guide-workflows-settings",
        "page": "workflows",
        "title": "Vận hành tự động, Trạng thái hệ thống & Cài đặt API Key",
        "guide": (
            "Menu 'Vận hành tự động' hiển thị danh mục WF01–WF14 và lịch sử các lần chạy thực tế. "
            "Menu 'Quản trị & Cài đặt' dùng để quản lý người dùng, phân quyền Admin/User và cấu hình kết nối máy chủ."
        ),
    },
]


def _expand_chat_samples(templates: list[str], label: str, target: int, rng: random.Random) -> list[dict[str, str]]:
    nouns_clause = [
        "điều 1", "điều 2", "điều 3", "điều 4", "điều 5", "điều khoản phạt", "điều khoản đặt cọc",
        "điều khoản thanh toán", "điều khoản bảo mật", "điều khoản tranh chấp",
        "mục chấm dứt hợp đồng trước thời hạn", "điều khoản bất khả kháng", "quyền sở hữu trí tuệ",
    ]
    laws = [
        "Nghị định 13/2023/NĐ-CP", "Luật Thương mại 2005", "Bộ luật Lao động 2019",
        "Nghị định 123/2020/NĐ-CP", "văn bản quy phạm pháp luật mới vừa nạp", "thông tư thuế vừa lưu trong kho",
        "nghị định bảo vệ dữ liệu cá nhân",
    ]
    c_refs = ["hợp đồng này", "hợp đồng đang mở", "bản nháp này", "văn bản vừa tải lên", "hợp đồng dịch vụ phần mềm", "file đang xem"]
    sides = ["Bên A", "Bên B", "bên mình", "đối tác", "hai bên"]
    decs = ["tờ khai thuế GTGT", "báo cáo BHXH", "tờ khai quý này", "hồ sơ kê khai bắt buộc", "cảnh báo khẩn cấp"]
    screens = ["Tiếp nhận tài liệu", "Contract Studio", "Không gian Hợp đồng", "Theo dõi luật", "Kê khai bắt buộc", "Báo cáo điều hành", "Cài đặt hệ thống"]
    wfs = ["WF01–WF02", "WF03", "WF04", "WF05–WF06", "WF07–WF09", "WF10–WF11", "WF12–WF14"]
    cities = ["Hà Nội", "TP.HCM", "Đà Nẵng", "Nha Trang", "Nhật Bản", "Úc", "Đông Nam Á", "Hải Phòng"]
    foods = ["phở bò", "bún bò Huế", "bánh mì", "cơm tấm", "trà sữa", "lẩu thái", "bánh xèo"]
    techs = ["Python sắp xếp mảng", "MySQL", "React hook", "HTML CSS", "C++", "Java Spring", "JavaScript"]
    periods = ["hôm nay", "tuần này", "tháng này", "quý này", "năm nay"]

    seen: set[str] = set()
    rows: list[dict[str, str]] = []
    tries = 0
    while len(rows) < target and tries < target * 40:
        tries += 1
        tpl = templates[tries % len(templates)]
        txt = tpl.format(
            cl=nouns_clause[rng.randrange(len(nouns_clause))],
            law=laws[rng.randrange(len(laws))],
            doc=c_refs[rng.randrange(len(c_refs))],
            side=sides[rng.randrange(len(sides))],
            dec=decs[rng.randrange(len(decs))],
            scr=screens[rng.randrange(len(screens))],
            wf=wfs[rng.randrange(len(wfs))],
            city=cities[rng.randrange(len(cities))],
            food=foods[rng.randrange(len(foods))],
            tech=techs[rng.randrange(len(techs))],
            per=periods[rng.randrange(len(periods))],
        ).strip()
        key = txt.lower()
        if key not in seen:
            seen.add(key)
            rows.append({"text": txt, "label": label})
    return rows


def build_chatbot_intent_dataset(seed: int = 42, data_dir: Path | None = None) -> list[dict[str, str]]:
    """Sinh tap train cho Model #8 (phan loai 10 y dinh Chatbox trong pham vi LegalFlow)."""
    rng = random.Random(seed + 808)
    intent_patterns: dict[str, list[str]] = {
        "CONTRACT_RISK": [
            "{doc} có lỗi hay rủi ro gì nghiêm trọng nhất?",
            "Kiểm tra giúp tôi các điểm bất lợi và sai sót trong {doc}.",
            "Có phát hiện mức phạt vượt 8% hay mâu thuẫn số tiền trong {doc} không?",
            "Trong {doc} có chỗ nào tiền bằng chữ khác hoặc mâu thuẫn với số tiền bằng số không?",
            "Kiểm tra xem đơn giá bằng chữ và đơn giá bằng số trong {doc} có chênh lệch hay sai khác nhau không.",
            "{doc} có vi phạm quyền khởi kiện tòa án hay thiếu mã số thuế không?",
            "Rà soát rủi ro cho {doc} và liệt kê dòng bị lỗi cao nhất.",
            "Hợp đồng vừa upload có bẫy pháp lý hoặc mâu thuẫn ngày hiệu lực/VAT không?",
            "Chỗ nào ở {doc} nguy hiểm cho {side} nhất?",
        ],
        "CLAUSE_SEARCH": [
            "Cho tôi xem nguyên văn {cl} trong {doc}.",
            "{cl} trong {doc} quy định cụ thể như thế nào?",
            "Tìm giúp tôi đoạn nói về {cl} và cho biết nó có an toàn không.",
            "Nội dung về giữ tiền cọc, hoàn trả hoặc tăng giá nằm ở điều nào của {doc}?",
            "Giải thích giúp tôi nội dung {cl} đang ghi gì và báo trước bao nhiêu ngày.",
            "{cl} nằm ở điều thứ mấy của {doc} và viết thế nào?",
            "Mức tiền đặt cọc hoặc thời gian báo trước của {cl} trong {doc} ở đoạn nào?",
            "Quy định về giải quyết tranh chấp bằng trọng tài VIAC hay Tòa án trong {doc} ở mục nào?",
            "Giải thích điều khoản giải quyết bất đồng qua trọng tài hoặc tòa án trong {doc}.",
        ],
        "CONTRACT_SUMMARY": [
            "Tóm tắt nhanh nội dung chính của {doc} giúp tôi.",
            "{doc} thuộc loại hợp đồng gì và gồm những bên nào tham gia?",
            "Ai là bên thuê và ai là bên cho thuê cùng mã số thuế trong {doc}?",
            "{doc} đang còn thiếu thông tin định danh hoặc mục quan trọng nào?",
            "Tổng giá trị tiền tệ, ngày hiệu lực và ý chính của {doc} là gì?",
            "Bên A và Bên B trong {doc} là ai, đại diện theo pháp luật là người nào?",
            "Phân loại nhóm hợp đồng (lao động, NDA, thuê nhà hay dịch vụ) cho {doc}.",
        ],
        "CONTRACT_COMPLIANCE": [
            "{doc} đạt bao nhiêu điểm tuân thủ trên thang 100?",
            "Kiểm tra checklist 12 tiêu chí C01 đến C12 của {doc} xem rớt mục nào.",
            "Tiêu chí C01, C07 hay C12 của {doc} có đạt chuẩn pháp lý không?",
            "{doc} đã đủ điều kiện tuân thủ để trình ký chưa?",
            "Liệt kê các tiêu chí checklist bị FAIL hoặc cần lưu ý (Warning) ở {doc}.",
            "Vì sao điểm tuân thủ của {doc} bị trừ hoặc đánh trượt?",
            "Theo bộ tiêu chuẩn kiểm duyệt C01–C12 thì {doc} đạt bao nhiêu phần trăm?",
        ],
        "CONTRACT_OBLIGATIONS": [
            "Liệt kê các nghĩa vụ chính và mốc thời hạn trong {doc}.",
            "{side} phải thực hiện những trách nhiệm và đợt thanh toán nào?",
            "Hạn thanh toán đợt 1, đợt 2 và ngày bàn giao nghiệm thu của {doc} là khi nào?",
            "Trong {doc}, nghĩa vụ bảo mật và xuất hóa đơn thuộc về {side} đúng không?",
            "Trích xuất toàn bộ deadline ghi chữ 'trong vòng 07 ngày' hay 'trước ngày' trong {doc}.",
            "Thống kê số tiền phải trả và các mốc thời gian thực hiện của {doc}.",
            "Tách riêng đầu việc của Bên A, Bên B và Hai bên trong {doc}.",
        ],
        "REWRITE_CLAUSE": [
            "Đề xuất sửa lại {cl} đang bị lỗi trong {doc} cho đúng luật.",
            "Viết lại đoạn phạt vi phạm 20% thành câu cân bằng quyền lợi tối đa 8% giúp tôi.",
            "Gợi ý câu văn mẫu hoặc cách diễn đạt lại {cl} để không vi phạm BLDS 2015.",
            "Hãy viết lại {cl} rủi ro đó sao cho hợp lệ theo Luật Thương mại 2005.",
            "Cho tôi đoạn câu chữ thay thế an toàn cho lỗi ở {doc}.",
            "Cách diễn đạt lại điều khoản thanh toán USD hay giữ cọc sai luật cho hợp pháp.",
            "Soạn giúp tôi một điều khoản thay thế cân bằng hơn cho {cl}.",
        ],
        "LAW_PORTFOLIO": [
            "Tóm tắt các ý chính nổi bật của {law}.",
            "{law} thuộc lĩnh vực pháp luật nào và quy định gì quan trọng?",
            "{law} có tác động hoặc xung đột với hợp đồng nào của tôi không?",
            "Quét kiểm tra ảnh hưởng của {law} lên toàn bộ danh mục hợp đồng đang hiệu lực.",
            "Tóm lược văn bản quy phạm pháp luật trong kho kèm trích dẫn nguyên văn điều luật.",
            "Hợp đồng nào bị vướng quy định mới hoặc chịu rủi ro cao khi đối chiếu {law}?",
            "Kiểm tra xem {doc} có xung đột hay vi phạm {law} vừa nạp không.",
            "Điều khoản bảo mật và không thu thập lưu trữ dữ liệu khách hàng trong {doc} có vi phạm {law} không?",
            "Đối chiếu nội dung không lưu dữ liệu cá nhân trong {doc} với {law} xem có hợp lệ không.",
            "Quy định {law} vừa ban hành có gây xung đột với điều khoản xuất hóa đơn hay thanh toán hiện tại không?",
            "So sánh thông tư thuế mới hoặc văn bản luật với {cl} hiện tại trong {doc} xem có điểm nào trái luật.",
        ],
        "ALERTS_DECLARATIONS": [
            "Hiện tại hệ thống đang có những cảnh báo đỏ khẩn cấp (CRITICAL) nào trong {per}?",
            "Điểm sức khỏe an toàn danh mục Health Score {per} là bao nhiêu và có {dec} nào gấp không?",
            "Sắp tới có {dec} nào đến hạn nộp hoặc đã quá hạn trong {per} không?",
            "{dec} còn thiếu những file XML hoặc chứng từ nào trước khi nộp vào {per}?",
            "Nộp chậm {dec} bị xử phạt hành chính theo Nghị định 125/2020 bao nhiêu tiền?",
            "Báo cáo tổng hợp tình hình cảnh báo đã xử lý và {dec} tồn đọng hiện tại.",
            "Mục {dec} nào cần ưu tiên bổ sung hồ sơ ngay để kịp hạn {per}?",
        ],
        "APP_GUIDE": [
            "Trên giao diện web muốn tải file Word, PDF hoặc ảnh scan vào kiểm tra thì bấm {scr}?",
            "Hướng dẫn sử dụng màn hình {scr} và các nút chức năng trong {wf}.",
            "Quy trình {wf} trên web LegalFlow hoạt động theo thứ tự các bước ra sao?",
            "Tôi tìm chức năng so sánh bản nháp cũ V1 và V2 ở màn hình {scr} chỗ nào?",
            "Các bước tạo bản nháp mới rồi chuyển sang hợp đồng chính thức ở Studio ra sao?",
            "Để cấp API Key mới hoặc xem log gọi hệ thống thì mở tab nào ở {scr}?",
            "Menu bên trái của {scr} dùng để kiểm tra thông tin gì trong {wf}?",
        ],
        "OUT_OF_SCOPE": [
            "Dự báo thời tiết {city} trong {per} nắng hay mưa vậy?",
            "Viết giúp tôi một hàm {tech} kết nối cơ sở dữ liệu và sắp xếp dữ liệu.",
            "Cho mình xin công thức nấu {food} ngon chuẩn vị tại nhà.",
            "Giá vàng miếng SJC và tỷ giá Bitcoin {per} tăng hay giảm?",
            "Đỉnh núi nào cao nhất {city} và dân số nước này là bao nhiêu người?",
            "Phân tích kết quả trận bóng đá ở {city} và dự đoán tỷ số {per}.",
            "Dịch giúp tôi bài thơ tiếng Anh về {city} sang tiếng Pháp hoặc viết truyện ngắn.",
            "Tối nay ăn {food} hay gì ngon và kể một câu chuyện tiếu lâm giải trí đi.",
            "Giải giúp tôi bài toán tích phân, đạo hàm và phương trình bậc hai này.",
            "Tư vấn giúp tôi chọn mua laptop gaming dùng {tech} dưới 20 triệu.",
        ],
    }
    samples: list[dict[str, str]] = []
    for intent, pats in intent_patterns.items():
        samples.extend(_expand_chat_samples(pats, intent, 75, rng))
    rng.shuffle(samples)

    if data_dir is not None:
        out = Path(data_dir)
        out.mkdir(parents=True, exist_ok=True)
        (out / "chatbot_intents_dataset.json").write_text(
            json.dumps(samples, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
    return samples


# Bo de doc lap 100% cau la (6 cau x 10 intent = 60 cau) de cham Golden Eval Model #8
GOLDEN_CHAT_INTENTS: list[dict[str, str]] = [
    # CONTRACT_RISK
    {"text": "Bản thỏa thuận đang xem có chỗ nào sai số liệu hay vượt trần phạt luật định không?", "label": "CONTRACT_RISK"},
    {"text": "Tìm hộ tất cả điểm yếu có thể khiến công ty bị kiện hoặc mất tiền cọc.", "label": "CONTRACT_RISK"},
    {"text": "File vừa đẩy lên mắc bao nhiêu lỗi nặng và nhẹ?", "label": "CONTRACT_RISK"},
    {"text": "Có dòng nào ghi giá thuê bằng chữ khác với giá bằng số không?", "label": "CONTRACT_RISK"},
    {"text": "Kiểm định xem văn bản này có bẫy ngoại tệ USD hay tước quyền ra tòa không.", "label": "CONTRACT_RISK"},
    {"text": "Liệt kê những rủi ro pháp chế cần lưu tâm trước khi sếp đặt bút ký.", "label": "CONTRACT_RISK"},
    # CLAUSE_SEARCH
    {"text": "Trích ra đoạn nói về tiền cọc và xem nó có bất thường không.", "label": "CLAUSE_SEARCH"},
    {"text": "Khoản quy định bất khả kháng nằm ở điều thứ mấy và ghi nội dung gì?", "label": "CLAUSE_SEARCH"},
    {"text": "Kiểm tra giúp tôi nội dung của Điều 4 trong văn bản này.", "label": "CLAUSE_SEARCH"},
    {"text": "Điều khoản về quyền sở hữu trí tuệ hoặc bảo mật dữ liệu đang viết thế nào?", "label": "CLAUSE_SEARCH"},
    {"text": "Mục chấm dứt hợp đồng trước thời hạn yêu cầu báo trước bao nhiêu ngày?", "label": "CLAUSE_SEARCH"},
    {"text": "Giải thích quy định giải quyết mâu thuẫn bằng VIAC hay Tòa án trong file.", "label": "CLAUSE_SEARCH"},
    # CONTRACT_SUMMARY
    {"text": "Nói ngắn gọn giúp tôi hợp đồng này mua bán hay cung cấp dịch vụ gì?", "label": "CONTRACT_SUMMARY"},
    {"text": "Ai là bên thuê và ai là bên cho thuê cùng mã số thuế tương ứng?", "label": "CONTRACT_SUMMARY"},
    {"text": "Tài liệu này còn thiếu thông tin định danh hoặc mục quan trọng nào?", "label": "CONTRACT_SUMMARY"},
    {"text": "Tổng hợp giá trị tiền tệ, ngày hiệu lực và ý chính của hợp đồng.", "label": "CONTRACT_SUMMARY"},
    {"text": "Phân loại giúp xem đây thuộc nhóm lao động, NDA hay dịch vụ.", "label": "CONTRACT_SUMMARY"},
    {"text": "Tóm lược toàn văn văn bản này thành mấy ý chính dễ hiểu.", "label": "CONTRACT_SUMMARY"},
    # CONTRACT_COMPLIANCE
    {"text": "Chấm điểm tuân thủ bộ 12 tiêu chuẩn pháp lý cho file đang mở.", "label": "CONTRACT_COMPLIANCE"},
    {"text": "Hợp đồng này bị đánh trượt ở tiêu chí checklist nào?", "label": "CONTRACT_COMPLIANCE"},
    {"text": "Tiêu chuẩn C07 về trần phạt và C12 về trọng tài có vượt qua không?", "label": "CONTRACT_COMPLIANCE"},
    {"text": "Mức độ đáp ứng checklist C01 đến C12 hiện tại đạt bao nhiêu phần trăm?", "label": "CONTRACT_COMPLIANCE"},
    {"text": "Có tiêu chí tuân thủ nào đang ở mức cảnh báo vàng cần xem lại không?", "label": "CONTRACT_COMPLIANCE"},
    {"text": "Theo bộ tiêu chuẩn kiểm duyệt nội bộ thì bản này đã ký được chưa?", "label": "CONTRACT_COMPLIANCE"},
    # CONTRACT_OBLIGATIONS
    {"text": "Nhờ lọc giúp các đầu việc phải làm và thời hạn trả tiền từng đợt.", "label": "CONTRACT_OBLIGATIONS"},
    {"text": "Bên nào chịu trách nhiệm xuất hóa đơn và bảo trì định kỳ?", "label": "CONTRACT_OBLIGATIONS"},
    {"text": "Tách rõ các mốc thanh toán 50% và ngày bàn giao nghiệm thu.", "label": "CONTRACT_OBLIGATIONS"},
    {"text": "Liệt kê nghĩa vụ cụ thể gắn với Bên A và Bên B trong văn bản.", "label": "CONTRACT_OBLIGATIONS"},
    {"text": "Có deadline nào ghi chữ 'trong vòng 07 ngày' hay 'trước ngày' không?", "label": "CONTRACT_OBLIGATIONS"},
    {"text": "Thống kê số tiền và mốc thời gian mà công ty phải thực hiện.", "label": "CONTRACT_OBLIGATIONS"},
    # REWRITE_CLAUSE
    {"text": "Sửa lại đoạn phạt 20% kia thành câu chữ đúng Luật Thương mại giúp tôi.", "label": "REWRITE_CLAUSE"},
    {"text": "Hãy viết lại câu điều khoản rủi ro đó sao cho cân bằng quyền lợi hai bên.", "label": "REWRITE_CLAUSE"},
    {"text": "Cho xin câu văn mẫu thay thế đoạn từ bỏ quyền khởi kiện trái luật.", "label": "REWRITE_CLAUSE"},
    {"text": "Đề xuất câu sửa đổi hợp pháp cho điều khoản thanh toán bằng USD.", "label": "REWRITE_CLAUSE"},
    {"text": "Gợi ý cách diễn đạt lại phần giữ tiền cọc để không vi phạm BLDS 2015.", "label": "REWRITE_CLAUSE"},
    {"text": "Soạn giúp tôi một đoạn điều khoản thay thế an toàn cho phần đang bị lỗi.", "label": "REWRITE_CLAUSE"},
    # LAW_PORTFOLIO
    {"text": "Nghị định về dữ liệu cá nhân vừa nạp có ý chính nào nổi bật?", "label": "LAW_PORTFOLIO"},
    {"text": "Văn bản pháp luật mới này áp dụng cho lĩnh vực nào và tác động tới hợp đồng nào?", "label": "LAW_PORTFOLIO"},
    {"text": "Quét toàn bộ các hợp đồng xem cái nào bị vướng quy định mới ban hành.", "label": "LAW_PORTFOLIO"},
    {"text": "Thông tư thuế mới có xung đột với điều khoản xuất hóa đơn hiện tại không?", "label": "LAW_PORTFOLIO"},
    {"text": "Tóm lược văn bản quy phạm pháp luật trong kho kèm trích dẫn nguyên văn.", "label": "LAW_PORTFOLIO"},
    {"text": "Cho biết mức độ rủi ro của danh mục hợp đồng khi đối chiếu với nghị định mới.", "label": "LAW_PORTFOLIO"},
    # ALERTS_DECLARATIONS
    {"text": "Sắp tới có tờ khai thuế GTGT hay bảo hiểm xã hội nào đến hạn nộp không?", "label": "ALERTS_DECLARATIONS"},
    {"text": "Kiểm tra xem hồ sơ kê khai quý này còn thiếu file XML hay chứng từ gì.", "label": "ALERTS_DECLARATIONS"},
    {"text": "Thống kê số cảnh báo đỏ khẩn cấp và điểm sức khỏe danh mục hôm nay.", "label": "ALERTS_DECLARATIONS"},
    {"text": "Nộp chậm tờ khai thuế sẽ đối mặt với chế tài phạt bao nhiêu tiền?", "label": "ALERTS_DECLARATIONS"},
    {"text": "Báo cáo tổng hợp tình hình cảnh báo đã xử lý và tồn đọng hiện tại.", "label": "ALERTS_DECLARATIONS"},
    {"text": "Mục kê khai bắt buộc nào đang cần ưu tiên bổ sung tài liệu ngay?", "label": "ALERTS_DECLARATIONS"},
    # APP_GUIDE
    {"text": "Trên giao diện web muốn đưa file Word hoặc PDF vào phân tích thì bấm mục nào?", "label": "APP_GUIDE"},
    {"text": "Tôi tìm chức năng đối chiếu bản nháp cũ và mới ở màn hình nào?", "label": "APP_GUIDE"},
    {"text": "Màn hình Kê khai bắt buộc và Báo cáo điều hành trên thanh menu bên trái dùng sao?", "label": "APP_GUIDE"},
    {"text": "Quy trình WF08 và WF09 trong trang Theo dõi luật hoạt động theo thứ tự nào?", "label": "APP_GUIDE"},
    {"text": "Để cấp API Key mới hoặc xem log gọi hệ thống thì mở tab nào?", "label": "APP_GUIDE"},
    {"text": "Các bước tạo bản nháp mới rồi chuyển sang hợp đồng chính thức ở Studio ra sao?", "label": "APP_GUIDE"},
    # OUT_OF_SCOPE
    {"text": "Dự báo thời tiết Sài Gòn cuối tuần này nắng hay mưa?", "label": "OUT_OF_SCOPE"},
    {"text": "Viết cho mình hàm Python kết nối MySQL và sắp xếp nổi bọt.", "label": "OUT_OF_SCOPE"},
    {"text": "Cho mình xin công thức nấu bún bò Huế chuẩn vị miền Trung.", "label": "OUT_OF_SCOPE"},
    {"text": "Đỉnh núi nào cao nhất Đông Nam Á và dân số Nhật Bản bao nhiêu?", "label": "OUT_OF_SCOPE"},
    {"text": "Tối nay ăn món gì ngon và kể một câu chuyện tiếu lâm đi.", "label": "OUT_OF_SCOPE"},
    {"text": "Tỷ giá Bitcoin với vàng miếng SJC sáng nay biến động thế nào?", "label": "OUT_OF_SCOPE"},
]


def get_golden_chat_intents() -> list[dict[str, str]]:
    return list(GOLDEN_CHAT_INTENTS)
