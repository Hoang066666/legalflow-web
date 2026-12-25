"""Tang 1: Rule-Engine va Toan hoc phap che Viet Nam nang cao cho hop dong."""

from __future__ import annotations

import re
import unicodedata
from datetime import datetime
from typing import Any


def normalize_text(value: str) -> str:
    return re.sub(r"\s+", " ", unicodedata.normalize("NFC", value or "")).strip()


def split_lines(text: str) -> list[dict[str, Any]]:
    raw_lines = re.split(r"\r\n|\n|\r", text or "")
    items: list[dict[str, Any]] = []
    for idx, raw in enumerate(raw_lines, start=1):
        cleaned = normalize_text(raw)
        if cleaned:
            items.append({"line": idx, "text": cleaned})
    return items


_VI_DIGITS = {
    "không": 0, "linh": 0, "lẻ": 0,
    "một": 1, "mốt": 1,
    "hai": 2,
    "ba": 3,
    "bốn": 4, "tư": 4,
    "năm": 5, "lăm": 5, "nhăm": 5,
    "sáu": 6,
    "bảy": 7, "bẩy": 7,
    "tám": 8,
    "chín": 9,
}


def parse_vietnamese_money_words(phrase: str) -> int | None:
    """Chuyen cum chu tieng Viet (vd: 'Muoi lam trieu ruoi dong', 'Hai nghin ty') sang so nguyen VND."""
    text = normalize_text(phrase).lower()
    text = re.sub(r"\b(việt nam đồng|vnđ|vnd|đồng chẵn|đồng)\b", " ", text)
    text = re.sub(r"[,.;:()\"']", " ", text)
    tokens = [t for t in text.split() if t]
    if not tokens:
        return None

    scale_map = {"tỷ": 1_000_000_000, "tỉ": 1_000_000_000, "triệu": 1_000_000, "nghìn": 1_000, "ngàn": 1_000}
    if not any(t in scale_map for t in tokens):
        return None

    total = 0
    chunk = 0
    current = 0
    seen_num = False
    last_scale = 0
    last_chunk_scale = 0

    i = 0
    while i < len(tokens):
        tok = tokens[i]
        if tok == "mười":
            seen_num = True
            current += 10
        elif tok == "mươi":
            seen_num = True
            current = (current * 10) if current > 0 else 10
        elif tok == "trăm":
            seen_num = True
            current = (current * 100) if current > 0 else 100
        elif tok in _VI_DIGITS:
            seen_num = True
            val = _VI_DIGITS[tok]
            if i + 1 < len(tokens) and tokens[i + 1] == "mươi":
                current += val * 10
                i += 1
            elif i + 1 < len(tokens) and tokens[i + 1] == "trăm":
                current += val * 100
                i += 1
            else:
                current += val
        elif tok in scale_map:
            if not seen_num:
                return None
            scale = scale_map[tok]
            val = current if current > 0 else (0 if chunk > 0 else 1)
            if scale >= 1_000_000_000:
                total += (chunk + val) * scale
                chunk = 0
                last_chunk_scale = 0
            elif last_chunk_scale and scale > last_chunk_scale:
                # Xu ly cum don vi tang dan nhu "hai nghin trieu" / "mot nghin nam tram trieu"
                chunk = (chunk + val) * scale
                last_chunk_scale = scale
            else:
                chunk += val * scale
                last_chunk_scale = scale
            last_scale = scale
            current = 0
        elif tok == "rưỡi" and last_scale > 0:
            if last_scale >= 1_000_000_000:
                total += last_scale // 2
            else:
                chunk += last_scale // 2
        elif tok == "chẵn":
            pass
        else:
            if seen_num and tok not in {"lẻ", "linh"}:
                break
        i += 1

    result = total + chunk + current
    return result if result >= 10_000 else None


def extract_numeric_vnd_amounts(line_text: str) -> list[int]:
    """Trich xuat so tien VND dang day du hoac viet tat (15.000.000 VND, 15tr, 2.5 ty)."""
    amounts: list[int] = []
    for m in re.finditer(
        r"(\d{1,3}(?:[.,]\d{3})+|\d{5,})\s*(?:vnđ|vnd|đồng|đ\b)",
        line_text,
        flags=re.IGNORECASE,
    ):
        digits = re.sub(r"[.,]", "", m.group(1))
        if digits.isdigit():
            amounts.append(int(digits))

    for m in re.finditer(
        r"(\d+(?:[.,]\d+)?)\s*(triệu|trđ|tr|tỷ|tỉ)\s*(?:vnđ|vnd|đồng|đ)?\b",
        line_text,
        flags=re.IGNORECASE,
    ):
        raw_num = m.group(1).replace(",", ".")
        try:
            num = float(raw_num)
        except ValueError:
            continue
        unit = m.group(2).lower()
        mult = 1_000_000_000 if unit in {"tỷ", "tỉ"} else 1_000_000
        amounts.append(int(round(num * mult)))
    return amounts


def extract_dates(text: str) -> list[str]:
    return list(dict.fromkeys(re.findall(r"\b\d{1,2}/\d{1,2}/\d{4}\b", text or "")))


def extract_percentages(text: str) -> list[float]:
    vals: list[float] = []
    for m in re.finditer(r"(\d+(?:[.,]\d+)?)\s*%", text or ""):
        try:
            vals.append(float(m.group(1).replace(",", ".")))
        except ValueError:
            continue
    return vals


def extract_deadline_phrases(text: str) -> list[str]:
    """Trich xuat cum han dinh ky / tuong doi (vd: 'trong vong 05 ngay', 'hang thang')."""
    pats = re.findall(
        r"(?:trước\s+ngày\s+\d{1,2}(?:/\d{1,2}(?:/\d{4})?)?|trong\s+vòng\s+\d+\s*(?:ngày|giờ|tuần|tháng)"
        r"|chậm\s+nhất\s+(?:ngày\s+)?\d{1,2}(?:/\d{1,2}(?:/\d{4})?)?|hàng\s+(?:tháng|quý|năm)|định\s+kỳ\s+\d+\s*(?:tháng|ngày|quý))",
        text or "",
        flags=re.IGNORECASE,
    )
    return list(dict.fromkeys(normalize_text(p) for p in pats if normalize_text(p)))


def _parse_date_vi(s: str) -> datetime | None:
    try:
        return datetime.strptime(s.strip(), "%d/%m/%Y")
    except ValueError:
        return None


def check_line_rules(line_num: int, line_text: str) -> list[dict[str, Any]]:
    """Chay cac quy tac phap che xac dinh (Rule-Engine) tren mot dong hop dong."""
    issues: list[dict[str, Any]] = []
    low = line_text.lower()

    # R01: Mau thuan so tien bang so vs bang chu trong cung dong
    paren_match = re.search(
        r"\((?:bằng chữ\s*:?\s*)?([^)]{4,140}(?:đồng|vnđ|vnd|triệu|tỷ|tỉ|nghìn|ngàn|rưỡi)[^)]{0,30})\)",
        line_text,
        flags=re.IGNORECASE,
    )
    if paren_match:
        words_val = parse_vietnamese_money_words(paren_match.group(1))
        nums_before = extract_numeric_vnd_amounts(line_text[: paren_match.start()])
        if words_val and nums_before:
            num_val = nums_before[-1]
            if num_val != words_val:
                issues.append({
                    "line": line_num,
                    "category": "inconsistency",
                    "severity": "high",
                    "confidence": 0.99,
                    "source": "rule_engine",
                    "rule_code": "R01_AMOUNT_MISMATCH",
                    "evidence": line_text,
                    "message": (
                        f"Mâu thuẫn số tiền bằng số ({num_val:,} VNĐ) và bằng chữ "
                        f"({words_val:,} VNĐ) trên cùng dòng {line_num}."
                    ),
                    "recommendation": (
                        "Đối chiếu lại và thống nhất giá trị bằng số với giá trị bằng chữ "
                        "để tránh tranh chấp thanh toán."
                    ),
                })
    else:
        words_clause = re.search(
            r"bằng\s+chữ\s*(?:là|:)?\s*([^.,;\n]{4,120}(?:đồng|vnđ|vnd|triệu|tỷ|tỉ|nghìn|ngàn|rưỡi)(?!\s*(?:đất|viên))[^.,;\n]{0,18})",
            line_text,
            flags=re.IGNORECASE,
        )
        if words_clause:
            words_val = parse_vietnamese_money_words(words_clause.group(1))
            outside_text = f"{line_text[:words_clause.start()]} {line_text[words_clause.end():]}"
            nums_other = extract_numeric_vnd_amounts(outside_text)
            if words_val and nums_other and all(n != words_val for n in nums_other):
                num_val = nums_other[0]
                issues.append({
                    "line": line_num,
                    "category": "inconsistency",
                    "severity": "high",
                    "confidence": 0.97,
                    "source": "rule_engine",
                    "rule_code": "R01_AMOUNT_MISMATCH",
                    "evidence": line_text,
                    "message": (
                        f"Mâu thuẫn số tiền bằng số ({num_val:,} VNĐ) và bằng chữ "
                        f"({words_val:,} VNĐ) trên cùng dòng {line_num}."
                    ),
                    "recommendation": (
                        "Đối chiếu lại và thống nhất giá trị bằng số với giá trị bằng chữ "
                        "để tránh tranh chấp thanh toán."
                    ),
                })

    # R02: Phat vi pham vuot tran 8% (Dieu 301 Luat Thuong mai 2005)
    if re.search(r"(phạt\s+vi\s+phạm|mức\s+phạt|phạt\s+hợp\s+đồng|chịu\s+phạt|phạt\s+chậm)", low):
        pcts = extract_percentages(low)
        over_8 = [
            p for p in pcts
            if p > 8.0 and not re.search(rf"không\s+(?:vượt\s+)?quá\s+{int(p) if p.is_integer() else p}\s*%", low)
        ]
        if over_8:
            max_p = max(over_8)
            issues.append({
                "line": line_num,
                "category": "compliance_violation",
                "severity": "high",
                "confidence": 0.98,
                "source": "rule_engine",
                "rule_code": "R02_PENALTY_OVER_8_PCT",
                "evidence": line_text,
                "message": (
                    f"Mức phạt vi phạm ghi nhận {max_p:g}% vượt trần tối đa 8% "
                    "theo Điều 301 Luật Thương mại 2005."
                ),
                "recommendation": "Điều chỉnh mức phạt vi phạm về tối đa 8% giá trị phần nghĩa vụ hợp đồng bị vi phạm.",
            })

    # R03: Thanh toan ngoai te (co loai tru cau phu dinh)
    has_fx = bool(re.search(r"\b(usd|eur|đô la|ngoại tệ)\b|\$", low))
    has_fx_negation = bool(
        re.search(r"(không\s+(?:được\s+)?(?:thanh\s+toán|ghi\s+giá|sử\s+dụng)\s+(?:bằng\s+)?(?:usd|eur|ngoại\s+tệ)|chỉ\s+thanh\s+toán\s+bằng\s+(?:vnđ|đồng\s+việt\s+nam))", low)
    )
    if has_fx and not has_fx_negation and not re.search(r"(tỷ\s+giá\s+quy\s+đổi|quy\s+đổi\s+(?:ra|sang)\s+(?:vnđ|vnd))", low):
        issues.append({
            "line": line_num,
            "category": "compliance_violation",
            "severity": "high",
            "confidence": 0.95,
            "source": "rule_engine",
            "rule_code": "R03_FOREIGN_CURRENCY",
            "evidence": line_text,
            "message": "Phát hiện quy định giá/thanh toán bằng ngoại tệ có nguy cơ vô hiệu theo Pháp lệnh Ngoại hối.",
            "recommendation": "Chuyển đổi đơn vị niêm yết và thanh toán sang Đồng Việt Nam (VNĐ).",
        })

    # R06: Thoi han bao truoc cham dut / ban giao qua ngan (< 3 ngay hoac <= 48 gio)
    urgent_match = re.search(
        r"(?:chấm\s+dứt|dọn\s+đi|bàn\s+giao\s+lại|rời\s+khỏi|tăng\s+giá).*?(?:trong\s+(?:vòng\s+)?|báo\s+trước\s+)(\d+)\s*(giờ|tiếng|ngày)",
        low,
    )
    if urgent_match:
        val = int(urgent_match.group(1))
        unit = urgent_match.group(2)
        hours = val if unit in {"giờ", "tiếng"} else val * 24
        if hours <= 48 and not re.search(r"(sửa\s+chữa\s+khẩn|khắc\s+phục\s+sự\s+cố|thanh\s+toán)", low):
            issues.append({
                "line": line_num,
                "category": "commercial_risk",
                "severity": "medium",
                "confidence": 0.90,
                "source": "rule_engine",
                "rule_code": "R06_SHORT_NOTICE_PERIOD",
                "evidence": line_text,
                "message": f"Thời hạn báo trước hoặc yêu cầu xử lý quá gấp ({val} {unit}), gây bất lợi cho bên thực hiện.",
                "recommendation": "Kéo dài thời hạn thông báo trước hợp lý (tối thiểu 15-30 ngày đối với chấm dứt hoặc trả mặt bằng).",
            })

    # R07: Mau thuan thoi han so thang vs moc ngay bat dau - ket thuc trong cung dong
    dur_m = re.search(r"thời\s+hạn\s+(\d+)\s*tháng", low)
    range_m = re.search(r"từ\s+(?:ngày\s+)?(\d{1,2}/\d{1,2}/\d{4})\s+đến\s+(?:ngày\s+)?(\d{1,2}/\d{1,2}/\d{4})", low)
    if dur_m and range_m:
        months = int(dur_m.group(1))
        d1 = _parse_date_vi(range_m.group(1))
        d2 = _parse_date_vi(range_m.group(2))
        if d1 and d2 and d2 > d1:
            actual_months = (d2.year - d1.year) * 12 + (d2.month - d1.month) + (d2.day - d1.day) / 30.0
            if abs(actual_months - months) >= 1.5:
                issues.append({
                    "line": line_num,
                    "category": "inconsistency",
                    "severity": "high",
                    "confidence": 0.97,
                    "source": "rule_engine",
                    "rule_code": "R07_DURATION_DATE_MISMATCH",
                    "evidence": line_text,
                    "message": (
                        f"Mâu thuẫn thời hạn hợp đồng: ghi {months} tháng nhưng khoảng ngày "
                        f"{range_m.group(1)} đến {range_m.group(2)} tương đương khoảng {actual_months:.1f} tháng."
                    ),
                    "recommendation": "Đối chiếu lại ngày bắt đầu, ngày kết thúc và tổng số tháng hiệu lực cho thống nhất.",
                })

    # R08: Tu bo / han che quyen khoi kien tai Toa an hoac Trong tai (Dieu 4 BLTTDS 2015)
    waive_court = re.search(
        r"(?:từ\s*bỏ|khước\s*từ|bỏ\s*quyền|mất\s*quyền|cam\s*kết\s*không|không\s*được\s*(?:quyền\s*)?|không\s+đưa\s+(?:vụ\s+việc\s+)?ra)"
        r"[^.\n]{0,75}(?:khởi\s*kiện|tòa\s*án|toà\s*án|trọng\s*tài|khiếu\s*kiện|cơ\s*quan\s*nhà\s*nước)",
        low,
    )
    exclusive_suit = re.search(
        r"(?:chỉ\s+(?:riêng\s+)?bên\s*a\s*(?:mới\s*)?(?:có\s*)?(?:quyền|thẩm\s+quyền)\s*(?:phán\s+quyết|khởi\s*kiện)|"
        r"bên\s*(?:b|thuê|mua|nhận)\s+không\s+(?:có\s+)?quyền\s+(?:phản\s+đối|khiếu\s+kiện|khởi\s*kiện))",
        low,
    )
    if waive_court or exclusive_suit:
        issues.append({
            "line": line_num,
            "category": "dispute_ip_restriction",
            "severity": "high",
            "confidence": 0.98,
            "source": "rule_engine",
            "rule_code": "R08_WAIVE_COURT_RIGHTS",
            "evidence": line_text,
            "message": "Điều khoản hạn chế hoặc tước bỏ quyền khởi kiện tại Tòa án/Trọng tài trái Điều 4 Bộ luật Tố tụng Dân sự 2015.",
            "recommendation": "Khôi phục quyền giải quyết tranh chấp bình đẳng tại Tòa án nhân dân hoặc Trọng tài thương mại (VIAC).",
        })

    # R09: Tu y huy / doi lai tai san nhung van giu tron tien dat coc
    if (
        re.search(r"(?:đặt\s*cọc|tiền\s*cọc)", low)
        and re.search(r"(?:tự\s*ý|đơn\s*phương|chính\s*(?:bên\s*[ab]|mình|họ|chủ\s*nhà))[^.\n]{0,45}(?:hủy|đòi\s*lại|chấm\s*dứt|không\s*giao)", low)
        and re.search(r"(?:vẫn\s*(?:giữ|thuộc\s*về)|toàn\s*quyền\s*giữ|không\s*(?:phải\s*)?hoàn)", low)
    ):
        issues.append({
            "line": line_num,
            "category": "commercial_risk",
            "severity": "high",
            "confidence": 0.95,
            "source": "rule_engine",
            "rule_code": "R09_ONE_SIDED_DEPOSIT_FORFEIT",
            "evidence": line_text,
            "message": "Điều khoản giữ tiền cọc bất bình đẳng ngay cả khi chính bên nhận cọc tự ý hủy hoặc vi phạm.",
            "recommendation": "Áp dụng đúng Điều 328 BLDS 2015: nếu bên nhận cọc đơn phương hủy không do lỗi bên kia phải hoàn cọc và đền bù tương đương.",
        })

    # R04_LINE: Truong hop dong ghi ro MST/CCCD: (trong) tren 1 dong
    if re.search(
        r"(?:mã\s*số\s*thuế|mst|ms\s*dn|msdn|đkkd|cccd|cmnd|căn\s*cước)\s*(?:số|\/cmnd)?\s*[:\-]\s*\(\s*(?:trống|chưa\s*điền|đang\s*cập\s*nhật|chưa\s*có|null|n\/a)\s*\)",
        low,
    ):
        issues.append({
            "line": line_num,
            "category": "missing_verification",
            "severity": "medium",
            "confidence": 0.94,
            "source": "rule_engine",
            "rule_code": "R04_MISSING_ENTITY_ID",
            "evidence": line_text,
            "message": f"Phát hiện thông tin định danh pháp lý (MST/CCCD) bị để trống tại dòng {line_num}.",
            "recommendation": "Điền đầy đủ Mã số thuế hoặc số CCCD/CMND hợp lệ trước khi ký kết hợp đồng.",
        })

    # R12: Tu dong truy cap / sao chep / chuyen du lieu khach hang khong can dong y
    if re.search(
        r"(?:tự\s*động|tự\s*ý)\s*(?:truy\s*cập|sao\s*chép|thu\s*thập|chuyển)[^.\n]{0,90}(?:dữ\s*liệu|thông\s*tin)[^.\n]{0,70}(?:không\s*cần\s*(?:xin\s*phép|đồng\s*ý)|nước\s*ngoài|bên\s*thứ\s*ba)",
        low,
    ):
        issues.append({
            "line": line_num,
            "category": "unilateral_price_access",
            "severity": "high",
            "confidence": 0.95,
            "source": "rule_engine",
            "rule_code": "R12_UNILATERAL_DATA_ACCESS",
            "evidence": line_text,
            "message": "Điều khoản cho phép một bên tự ý truy cập, sao chép hoặc chuyển dữ liệu sang máy chủ đối tác/nước ngoài không cần xin phép.",
            "recommendation": "Ràng buộc sự đồng ý bằng văn bản của chủ thể dữ liệu và tuân thủ Nghị định 13/2023/NĐ-CP về chuyển dữ liệu ra nước ngoài.",
        })

    return issues


def check_party_identities(full_text: str) -> dict[str, Any]:
    """Kiem tra dinh danh (MST/DKKD/CCCD) cua tung ben A va B tren khoi thong tin dau hop dong."""
    lines = split_lines(full_text)
    head = "\n".join(x["text"] for x in lines[:40])[:3500]
    id_pat = re.compile(
        r"(?:mã\s*số\s*thuế|mst|mã\s*số\s*(?:dn|doanh\s*nghiệp)|msdn|giấy\s*(?:chứng\s*nhận\s*)?đk(?:kd|dn)|đkkd|cccd|căn\s*cước|cmnd|hộ\s*chiếu)"
        r"(?:\s*(?:số)?\s*[:\-]?\s*([A-Za-z0-9.\-\/]{6,}))?",
        re.IGNORECASE,
    )

    def _has_valid_id(blk: str) -> bool:
        for m in id_pat.finditer(blk):
            val = m.group(1)
            if not val:
                continue
            if not re.match(r"^(?:x+|0+|chua|chưa|trong|trống|none|null)$", val, re.IGNORECASE) and re.search(r"\d{6,}", re.sub(r"\D", "", val)):
                return True
        return False

    # Uu tien tach block Ben A -> Ben B trong phan mo dau
    m_a = re.search(r"(?:^|\n)\s*(?:[-*#\d.]+\s*)?(?:bên\s+(?:cho\s+thuê|giao|bán|tiết\s+lộ|sử\s+dụng\s+dịch\s+vụ)\s*\()?\s*bên\s*a\b", head, re.I)
    m_b = None
    if m_a:
        after_a = head[m_a.end():]
        m_b_rel = re.search(r"(?:^|\n)\s*(?:[-*#\d.]+\s*)?(?:bên\s+(?:thuê|nhận|mua|cung\s+cấp|tiếp\s+nhận)\s*\()?\s*bên\s*b\b", after_a, re.I)
        if not m_b_rel:
            m_b_rel = re.search(r"(?:^|\n|\s)\s*bên\s*b\s*[:(\-]", after_a, re.I)
        if m_b_rel:
            idx_b = m_a.end() + m_b_rel.start()
            after_b = head[idx_b:]
            end_m = re.search(r"(?:^|\n)\s*(?:[-*#]+\s*)?(?:điều\s*(?:1|i|khoản\s*1)|nội\s*dung\s*hợp\s*đồng|hai\s*bên\s*(?:cùng\s*)?thống\s*nhất)\b", after_b, re.I)
            end_idx = min(end_m.start(), 900) if end_m else min(len(after_b), 900)
            block_a = head[m_a.start():idx_b]
            block_b = after_b[:end_idx]
            missing: list[dict[str, Any]] = []
            line_a = next((x["line"] for x in lines[:25] if re.search(r"\bbên\s*a\b", x["text"], re.I)), 1)
            line_b = next((x["line"] for x in lines[:35] if re.search(r"\bbên\s*b\b", x["text"], re.I)), line_a + 1)
            if not _has_valid_id(block_a):
                missing.append({"party": "Bên A", "line": line_a, "snippet": block_a.strip().splitlines()[0]})
            if not _has_valid_id(block_b):
                missing.append({"party": "Bên B", "line": line_b, "snippet": block_b.strip().splitlines()[0]})
            return {"checked": True, "hasAnyId": _has_valid_id(head), "missingParties": missing}

    # Fallback cho cac hop dong dung nhan chung
    party_header_re = re.compile(
        r"^(?:bên\s*[ab]\b|bên\s+(?:cho\s+)?thuê|bên\s+(?:cung\s+cấp|sử\s+dụng|bán|mua|giao|nhận|tiết\s+lộ)|người\s+(?:sử\s+dụng\s+)?lao\s+động)[^:]{0,40}:",
        re.IGNORECASE,
    )
    missing_fb: list[dict[str, Any]] = []
    for idx, item in enumerate(lines[:20]):
        txt = item["text"]
        if not party_header_re.search(txt):
            continue
        win_lines = [txt]
        for j in range(idx + 1, min(idx + 5, len(lines))):
            if party_header_re.search(lines[j]["text"]) or re.match(r"^(?:điều|khoản)\s+\d+", lines[j]["text"], re.I):
                break
            win_lines.append(lines[j]["text"])
        if not _has_valid_id(" ".join(win_lines)):
            missing_fb.append({"party": txt.split(":")[0].strip(), "line": item["line"], "snippet": txt})
    return {"checked": bool(missing_fb), "hasAnyId": _has_valid_id(head), "missingParties": missing_fb}


def document_level_rule_checks(full_text: str) -> list[dict[str, Any]]:
    """Kiem tra cac thieu sot va mau thuan xuyen dong o cap do toan van ban hop dong."""
    lines = split_lines(full_text)
    low = normalize_text(full_text).lower()
    findings: list[dict[str, Any]] = []

    if len(low) >= 120:
        party_info = check_party_identities(full_text)
        if not party_info["hasAnyId"]:
            findings.append({
                "line": 1,
                "category": "missing_verification",
                "severity": "medium",
                "confidence": 0.92,
                "source": "rule_engine",
                "rule_code": "R04_MISSING_ENTITY_ID",
                "evidence": "(Toàn văn hợp đồng)",
                "message": "Chưa thấy thông tin định danh pháp lý của các bên (Mã số thuế / Số CCCD / ĐKKD).",
                "recommendation": "Bổ sung đầy đủ Mã số thuế doanh nghiệp hoặc số CCCD, địa chỉ trụ sở và người đại diện hợp pháp.",
            })
        else:
            for mp in party_info["missingParties"]:
                findings.append({
                    "line": mp["line"],
                    "category": "missing_verification",
                    "severity": "medium",
                    "confidence": 0.90,
                    "source": "rule_engine",
                    "rule_code": "R04_MISSING_ENTITY_ID",
                    "evidence": mp["snippet"],
                    "message": f"{mp['party']} thiếu thông tin định danh bắt buộc (Mã số thuế / CCCD / ĐKKD).",
                    "recommendation": "Bổ sung Mã số thuế, địa chỉ trụ sở và thông tin người đại diện của bên này trước khi ký.",
                })

        if not re.search(r"(tranh\s*chấp|tòa\s*án|trọng\s*tài|viac|hòa\s*giải)", low):
            findings.append({
                "line": 1,
                "category": "missing_verification",
                "severity": "medium",
                "confidence": 0.90,
                "source": "rule_engine",
                "rule_code": "R05_MISSING_DISPUTE_CLAUSE",
                "evidence": "(Toàn văn hợp đồng)",
                "message": "Hợp đồng thiếu điều khoản cơ chế giải quyết tranh chấp (Thương lượng / Trọng tài / Tòa án).",
                "recommendation": "Bổ sung điều khoản giải quyết tranh chấp và cơ quan tài phán có thẩm quyền.",
            })

    # R10: Mau thuan gia tri hop dong / gia thue / thoi han giua hai dong khac nhau
    total_val_mentions: list[tuple[int, int, str]] = []
    rent_val_mentions: list[tuple[int, int, str]] = []
    duration_mentions: list[tuple[int, int, str]] = []
    date_ranges: list[tuple[int, datetime, datetime, str]] = []
    vat_incl: list[tuple[int, str]] = []
    vat_excl: list[tuple[int, str]] = []
    start_dates: list[tuple[int, datetime, str]] = []
    end_dates: list[tuple[int, datetime, str]] = []

    for item in lines:
        ln_low = item["text"].lower()
        amts = extract_numeric_vnd_amounts(item["text"])
        if amts and re.search(r"(tổng\s*giá\s*trị\s*(?:hợp\s*đồng|gói\s*thầu)|giá\s*trị\s*hợp\s*đồng\s*(?:là|bằng))", ln_low):
            total_val_mentions.append((item["line"], amts[0], item["text"]))
        if amts and not re.search(r"(đặt\s*cọc|tiền\s*cọc)", ln_low) and re.search(
            r"(?:(?:giá|tiền)\s*thuê\s*(?:hàng\s*tháng|mỗi\s*tháng)|(?:giá|tiền)\s*thuê(?:[^.\n]|\.\d){0,45}(?:/\s*tháng|hàng\s*tháng|mỗi\s*tháng))",
            ln_low,
        ):
            rent_val_mentions.append((item["line"], amts[0], item["text"]))
        dm = re.search(r"thời\s*hạn\s*(?:hợp\s*đồng|thuê)?\s*(?:là)?\s*(\d+)\s*tháng", ln_low)
        if dm and not re.search(r"(gia\s*hạn|bảo\s*hành|bảo\s*mật|thử\s*việc)", ln_low):
            duration_mentions.append((item["line"], int(dm.group(1)), item["text"]))
        for rm in re.finditer(r"từ\s+(?:ngày\s+)?(\d{1,2}/\d{1,2}/\d{4})\s+đến\s+(?:ngày\s+)?(\d{1,2}/\d{1,2}/\d{4})", ln_low):
            d1, d2 = _parse_date_vi(rm.group(1)), _parse_date_vi(rm.group(2))
            if d1 and d2:
                date_ranges.append((item["line"], d1, d2, item["text"]))
        if re.search(r"đã\s+bao\s+gồm\s+(?:thuế\s*)?(?:gtgt|vat)", ln_low):
            vat_incl.append((item["line"], item["text"]))
        elif re.search(r"chưa\s+bao\s+gồm\s+(?:thuế\s*)?(?:gtgt|vat)", ln_low):
            vat_excl.append((item["line"], item["text"]))
        sm = re.search(r"(?:hiệu\s*lực\s*từ|bắt\s*đầu\s*từ)\s*(?:ngày\s*)?(\d{1,2}/\d{1,2}/\d{4})", ln_low)
        if sm and _parse_date_vi(sm.group(1)):
            start_dates.append((item["line"], _parse_date_vi(sm.group(1)), item["text"]))  # type: ignore[arg-type]
        em = re.search(r"(?:hết\s*hạn|ngày\s*kết\s*thúc)\s*(?:vào|là)?\s*(?:ngày\s*)?(\d{1,2}/\d{1,2}/\d{4})", ln_low)
        if em and _parse_date_vi(em.group(1)):
            end_dates.append((item["line"], _parse_date_vi(em.group(1)), item["text"]))  # type: ignore[arg-type]

    for label_name, mentions, unit in [
        ("tổng giá trị hợp đồng", total_val_mentions, "VNĐ"),
        ("giá thuê hàng tháng", rent_val_mentions, "VNĐ"),
        ("thời hạn hiệu lực", duration_mentions, "tháng"),
    ]:
        distinct_vals = list(dict.fromkeys(v for _, v, _ in mentions))
        if len(distinct_vals) >= 2:
            first, second = mentions[0], next(m for m in mentions[1:] if m[1] != mentions[0][1])
            f1 = f"{first[1]:,}" if unit == "VNĐ" else str(first[1])
            f2 = f"{second[1]:,}" if unit == "VNĐ" else str(second[1])
            findings.append({
                "line": second[0],
                "category": "inconsistency",
                "severity": "high",
                "confidence": 0.96,
                "source": "rule_engine",
                "rule_code": "R10_CROSS_CLAUSE_CONTRADICTION",
                "evidence": f"Dòng {first[0]}: {first[2]} || Dòng {second[0]}: {second[2]}",
                "message": f"Mâu thuẫn {label_name} giữa dòng {first[0]} ({f1} {unit}) và dòng {second[0]} ({f2} {unit}).",
                "recommendation": f"Đối chiếu và thống nhất lại cùng một mức {label_name} xuyên suốt toàn bộ hợp đồng.",
            })

    # R11: Dat coc N thang tien thue nhung so tien dat coc khong khop N * gia thue thang
    if rent_val_mentions:
        monthly_rent = rent_val_mentions[0][1]
        for item in lines:
            ln_low = item["text"].lower()
            dep_m = re.search(r"(?:đặt\s*cọc|tiền\s*cọc)(?:[^.\n]|\.\d){0,80}?(\d+)\s*tháng\s*(?:tiền\s*)?thuê", ln_low)
            if dep_m:
                months_dep = int(dep_m.group(1))
                amts_dep = extract_numeric_vnd_amounts(item["text"])
                cand_deps = [a for a in amts_dep if a != monthly_rent] or amts_dep
                if cand_deps and abs(cand_deps[-1] - months_dep * monthly_rent) > 1000:
                    findings.append({
                        "line": item["line"],
                        "category": "inconsistency",
                        "severity": "high",
                        "confidence": 0.96,
                        "source": "rule_engine",
                        "rule_code": "R11_DEPOSIT_MONTHS_MISMATCH",
                        "evidence": item["text"],
                        "message": (
                            f"Mâu thuẫn tiền đặt cọc: quy định {months_dep} tháng tiền thuê "
                            f"({months_dep * monthly_rent:,} VNĐ) nhưng số tiền ghi {cand_deps[-1]:,} VNĐ."
                        ),
                        "recommendation": "Tính lại và thống nhất số tiền đặt cọc đúng bằng số tháng × giá thuê hàng tháng.",
                    })

    # R12: Mau thuan da bao gom VAT vs chua bao gom VAT giua hai dieu khoan
    if vat_incl and vat_excl:
        findings.append({
            "line": vat_excl[0][0],
            "category": "inconsistency",
            "severity": "medium",
            "confidence": 0.91,
            "source": "rule_engine",
            "rule_code": "R12_VAT_OR_FEE_CONTRADICTION",
            "evidence": f"Dòng {vat_incl[0][0]}: {vat_incl[0][1]} || Dòng {vat_excl[0][0]}: {vat_excl[0][1]}",
            "message": f"Mâu thuẫn quy định thuế GTGT/VAT giữa dòng {vat_incl[0][0]} (đã gồm VAT) và dòng {vat_excl[0][0]} (chưa gồm VAT).",
            "recommendation": "Làm rõ giá hợp đồng đã bao gồm thuế GTGT 8%/10% hay chưa để tránh tranh chấp xuất hóa đơn.",
        })

    # R13 / R07 xuyen dong: thoi han thang o dong A vs moc tu ngay-den ngay o dong B, hoac ngay ket thuc <= ngay bat dau
    if duration_mentions and date_ranges:
        for d_line, months, d_txt in duration_mentions[:1]:
            for r_line, d1, d2, r_txt in date_ranges[:2]:
                if d_line != r_line and d2 > d1:
                    actual_months = (d2.year - d1.year) * 12 + (d2.month - d1.month) + (d2.day - d1.day) / 30.0
                    if abs(actual_months - months) >= 1.5:
                        findings.append({
                            "line": r_line,
                            "category": "inconsistency",
                            "severity": "high",
                            "confidence": 0.96,
                            "source": "rule_engine",
                            "rule_code": "R07_DURATION_DATE_MISMATCH",
                            "evidence": f"Dòng {d_line}: {d_txt} || Dòng {r_line}: {r_txt}",
                            "message": f"Mâu thuẫn thời hạn giữa dòng {d_line} ({months} tháng) và dòng {r_line} (~{actual_months:.1f} tháng).",
                            "recommendation": "Đồng bộ lại số tháng hiệu lực với ngày bắt đầu và ngày kết thúc hợp đồng.",
                        })
    for r_line, d1, d2, r_txt in date_ranges:
        if d2 <= d1:
            findings.append({
                "line": r_line,
                "category": "inconsistency",
                "severity": "high",
                "confidence": 0.98,
                "source": "rule_engine",
                "rule_code": "R13_DATE_ORDER_CONFLICT",
                "evidence": r_txt,
                "message": "Ngày kết thúc ghi nhận sớm hơn hoặc trùng với ngày bắt đầu hiệu lực.",
                "recommendation": "Sửa lại thứ tự ngày bắt đầu và ngày kết thúc hợp đồng cho hợp lệ.",
            })
    if start_dates and end_dates and end_dates[0][1] <= start_dates[0][1]:
        findings.append({
            "line": end_dates[0][0],
            "category": "inconsistency",
            "severity": "high",
            "confidence": 0.97,
            "source": "rule_engine",
            "rule_code": "R13_DATE_ORDER_CONFLICT",
            "evidence": f"Dòng {start_dates[0][0]}: {start_dates[0][2]} || Dòng {end_dates[0][0]}: {end_dates[0][2]}",
            "message": "Mâu thuẫn mốc ngày hiệu lực: ngày hết hạn không lớn hơn ngày bắt đầu hiệu lực.",
            "recommendation": "Kiểm tra lại ngày bắt đầu hiệu lực và ngày kết thúc hợp đồng.",
        })

    return findings


def extract_contract_parties(text: str) -> str:
    """Trich xuat thong tin cac ben tham gia hop dong cho WF05."""
    party_re = re.compile(
        r"^(?:bên\s*[ab]\b|bên\s+(?:cho\s+)?thuê|bên\s+(?:cung\s+cấp|sử\s+dụng|bán|mua|tiết\s+lộ|tiếp\s+nhận)|người\s+(?:sử\s+dụng\s+)?lao\s+động)[^:]{0,40}:",
        re.IGNORECASE,
    )
    matched = [item["text"] for item in split_lines(text)[:20] if party_re.search(item["text"])]
    if matched:
        return " | ".join(matched[:4])
    orgs = re.findall(r"(?:Công ty[^,.;\n]{3,65}|Ông\s+[^,.;\n]{2,40}|Bà\s+[^,.;\n]{2,40})", normalize_text(text))
    uniq = list(dict.fromkeys(o.strip() for o in orgs))
    return " | ".join(uniq[:4]) if uniq else "Chưa ghi rõ thông tin định danh các bên ở phần đầu."


def extract_duration_snippet(text: str) -> str:
    """Trich xuat mo ta thoi han / cham dut hop dong cho WF05."""
    dur_re = re.compile(r"(thời\s*hạn|hiệu\s*lực|chấm\s*dứt|gia\s*hạn|từ\s+ngày\s+\d{1,2}/\d{1,2}/\d{4})", re.IGNORECASE)
    hits = [item["text"] for item in split_lines(text) if dur_re.search(item["text"])]
    if hits:
        return " ".join(hits[:2])[:320]
    dates = extract_dates(text)
    if dates:
        return f"Các mốc ngày ghi nhận trong văn bản: {', '.join(dates[:4])}."
    return "Chưa thấy điều khoản quy định rõ thời hạn hiệu lực hoặc điều kiện chấm dứt."


def is_metadata_or_heading(line_text: str) -> bool:
    """Bo qua dong tieu de muc / thong tin hanh chinh thuan tuy khi chay ML de giam bao dong gia."""
    low = normalize_text(line_text).lower()
    if not low or re.search(r"(\d+%|phạt|từ\s*bỏ|đặt\s*cọc|usd|eur|chưa\s*có|trống|miễn\s*trừ|tăng\s*giá)", low):
        return False
    if len(low) <= 95 and re.match(
        r"^(?:cộng\s*hòa\s*xã\s*hội|độc\s*lập\s*-\s*tự\s*do|số\s*:|mã\s*số\s*thuế\s*:|mst\s*:|địa\s*chỉ\s*:|"
        r"đại\s*diện(?:\s+theo\s+pháp\s+luật)?\s*:|chức\s*vụ\s*:|điện\s*thoại\s*:|email\s*:|số\s*tài\s*khoản\s*:|"
        r"hai\s*bên\s+(?:cùng\s+)?thỏa\s+thuận\s+ký\s+kết|căn\s*cứ\b)",
        low,
    ):
        return True
    if len(low) <= 85 and re.match(r"^điều\s+\d+[a-z]?[.:–-]?\s+[^.:;]{3,75}$", low) and ":" not in low:
        return True
    return False


def clean_scraped_legal_text(text: str) -> tuple[str, int]:
    """Loc rac HTML/menu/breadcrumb tu trang web phap luat (WF07) truoc khi chay WF08/WF09."""
    raw = re.sub(r"^\ufeff", "", text or "")
    if not raw.strip():
        return "", 0

    cleaned = re.sub(r"(?is)<(script|style)[^>]*>.*?</\1>", " ", raw)
    cleaned = re.sub(r"<[^>]+>", " ", cleaned)
    cleaned = re.sub(r"!\[[^\]]*\]\([^)]*\)", " ", cleaned)
    cleaned = re.sub(r"\[([^\]]+)\]\(https?://[^)]+\)", r"\1", cleaned)
    cleaned = re.sub(r"(?im)^\s*(?:\[?\s*Image\s*\d+\s*:[^\n]*\]?|https?://\S+)\s*$", "", cleaned)
    cleaned = re.sub(r"\[?\s*Image\s*\d+\s*:[^\n\]]*\]?", " ", cleaned, flags=re.IGNORECASE)

    nav_noise_re = re.compile(
        r"(?:trang\s*chủ|giới\s*thiệu|tin\s*tức(?:\s*-\s*sự\s*kiện)?|liên\s*hệ|hỏi\s*đáp|sơ\s*đồ\s*(?:trang|cổng)|"
        r"sitemap|đăng\s*nhập|đăng\s*ký|tìm\s*kiếm\s*nâng\s*cao|văn\s*bản\s*mới|văn\s*bản\s*liên\s*quan|"
        r"công\s*báo(?:\s*chính\s*phủ)?|bản\s*quyền\s*thuộc\s*về|copyright|all\s*rights\s*reserved|"
        r"lượt\s*xem|tải\s*về|in\s*trang|chia\s*sẻ|quay\s*lại\s*đầu\s*trang|skip\s*to\s*(?:main\s*)?content|"
        r"cổng\s*thông\s*tin\s*điện\s*tử|bộ\s*(?:công\s*thương|tư\s*pháp|tài\s*chính|nội\s*vụ|lao\s*động|thông\s*tin)\b|"
        r"chính\s*sách\s*bảo\s*mật|điều\s*khoản\s*sử\s*dụng|cookie|rss)",
        re.IGNORECASE,
    )
    legal_keep_re = re.compile(
        r"(?:^\s*(?:điều|khoản|chương|mục|phần|luật|nghị\s*định|thông\s*tư|quyết\s*định|nghị\s*quyết|chỉ\s*thị)\b|"
        r"\d+/\d{4}/[A-ZĐ-]+|có\s+hiệu\s+lực|ban\s+hành\s+kèm|quy\s+định\s+(?:về|chi\s+tiết)|phạm\s+vi\s+điều\s+chỉnh)",
        re.IGNORECASE,
    )

    raw_lines = re.split(r"\r\n|\n|\r", cleaned)
    # Phat hien dong header/footer ngan lap lai nhieu lan
    norm_counts: dict[str, int] = {}
    for ln in raw_lines:
        k = normalize_text(ln).lower()
        if 3 <= len(k) <= 55:
            norm_counts[k] = norm_counts.get(k, 0) + 1

    kept: list[str] = []
    removed_count = 0
    for ln in raw_lines:
        s = normalize_text(ln)
        if not s:
            continue
        if re.fullmatch(r"[-=*_|•·.]+", s) or re.match(r"^https?://\S+$", s, re.I):
            removed_count += 1
            continue
        low = s.lower()
        if norm_counts.get(low, 0) >= 3 and not legal_keep_re.search(s):
            removed_count += 1
            continue
        # Loai dong menu/nav hoac cum label ngan chi chua ten bo/nganh khong co menh de phap ly
        nav_hits = len(nav_noise_re.findall(s))
        if (nav_hits >= 2 and len(s) < 220 and not legal_keep_re.search(s)) or (
            nav_hits >= 1 and len(s) <= 95 and not legal_keep_re.search(s) and not re.search(r"[.;].{15,}", s)
        ):
            removed_count += 1
            continue
        kept.append(s)

    non_empty_before = sum(1 for ln in raw.splitlines() if ln.strip())
    total_removed = max(removed_count, non_empty_before - len(kept))
    result = "\n".join(kept).strip()
    if len(result) < 40 and len(normalize_text(raw)) >= 40:
        fallback = normalize_text(re.sub(r"!\[[^\]]*\]\([^)]*\)|\[?\s*Image\s*\d+\s*:[^\n\]]*\]?", " ", raw, flags=re.I))
        return fallback, max(0, total_removed)
    return result, total_removed


def split_sentences_vi(text: str, min_len: int = 25) -> list[str]:
    """Tach van ban phap luat dai thanh cac cau nguyen van sach de tom tat / trich dan."""
    lines = split_lines(text)
    sentences: list[str] = []
    for item in lines:
        parts = re.split(r"(?<=[.;!?])\s+(?=[A-ZĐÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴÈÉẸẺẼÊỀẾỆỂỄÌÍỊỈĨÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠÙÚỤỦŨƯỪỨỰỬỮỲÝỴỶỸ0-9])", item["text"])
        for part in parts:
            cleaned = normalize_text(part)
            if len(cleaned) >= min_len:
                sentences.append(cleaned)
    return sentences
