"""Cac engine AI/ML chuyen biet cho toan bo quy trinh LegalFlow (WF06, WF08, WF09, WF10, WF12, WF14)."""

from __future__ import annotations

import re
from typing import Any

import numpy as np

from .embeddings import encode_normalized
from .legal_knowledge import CLAUSE_SECTION_LABELS, COMPLIANCE_CRITERIA, LAW_DOMAIN_LABELS, VN_LAW_KB
from .rules import (
    check_line_rules,
    check_party_identities,
    clean_scraped_legal_text,
    extract_dates,
    extract_numeric_vnd_amounts,
    extract_percentages,
    is_metadata_or_heading,
    normalize_text,
    split_lines,
    split_sentences_vi,
)


def _cosine_matrix(texts_a: list[str], texts_b: list[str]) -> np.ndarray:
    if not texts_a or not texts_b:
        return np.zeros((len(texts_a), len(texts_b)), dtype=np.float32)
    emb_a = encode_normalized(texts_a, prefix="passage: ")
    emb_b = encode_normalized(texts_b, prefix="passage: ")
    return emb_a @ emb_b.T


def compare_contract_versions(
    content_v1: str,
    content_v2: str,
    *,
    clause_model: Any,
    model_version: str = "legalflow-ml-v3.0-full",
) -> dict[str, Any]:
    """WF06: Doi chieu ngu nghia V1 vs V2 bang E5 Embedding + Rule-Engine + ML Risk."""
    lines_v1 = [x["text"] for x in split_lines(content_v1)]
    lines_v2 = [x["text"] for x in split_lines(content_v2)]
    if not lines_v1 or not lines_v2:
        raise ValueError("Cả hai phiên bản hợp đồng cần có ít nhất 1 dòng nội dung.")

    set_v1 = {x.lower() for x in lines_v1}
    set_v2 = {x.lower() for x in lines_v2}
    unmatched_v1 = [(idx + 1, txt) for idx, txt in enumerate(lines_v1) if txt.lower() not in set_v2]
    unmatched_v2 = [(idx + 1, txt) for idx, txt in enumerate(lines_v2) if txt.lower() not in set_v1]

    if not unmatched_v1 and not unmatched_v2:
        return {
            "summaryChanges": "Hai phiên bản trùng khớp 100%, không có thay đổi nội dung.",
            "addedClauses": [],
            "removedClauses": [],
            "modifiedClauses": [],
            "riskImpact": "LOW",
            "recommendation": "Hai bản hoàn toàn giống nhau, không cần đàm phán lại.",
            "diffStats": {"v1Lines": len(lines_v1), "v2Lines": len(lines_v2), "added": 0, "removed": 0, "modified": 0},
            "modelVersion": model_version,
        }

    modified_clauses: list[dict[str, Any]] = []
    used_v1: set[int] = set()
    used_v2: set[int] = set()

    if unmatched_v1 and unmatched_v2:
        _stop = {"của", "và", "với", "cho", "trong", "các", "bên", "này", "được", "không", "hoặc", "theo", "từ", "đến", "về", "hợp", "đồng", "điều", "khoản"}
        def _lex_tokens(s: str) -> set[str]:
            return {w for w in re.findall(r"[a-zđáàảãạăắằẳẵặâấầẩẫậéèẻẽẹêếềểễệíìỉĩịóòỏõọôốồổỗộơớờởỡợúùủũụưứừửữựýỳỷỹỵ]+", s.lower()) if len(w) >= 2 and w not in _stop}
        def _clause_num(s: str) -> str:
            m = re.match(r"^(?:điều|khoản|mục)\s+(\d+)", s.strip(), re.I)
            return m.group(1) if m else ""

        sim = _cosine_matrix([t for _, t in unmatched_v1], [t for _, t in unmatched_v2])
        toks_v1 = [_lex_tokens(t) for _, t in unmatched_v1]
        toks_v2 = [_lex_tokens(t) for _, t in unmatched_v2]
        cnum_v1 = [_clause_num(t) for _, t in unmatched_v1]
        cnum_v2 = [_clause_num(t) for _, t in unmatched_v2]

        pairs: list[tuple[float, int, int]] = []
        for i in range(len(unmatched_v1)):
            for j in range(len(unmatched_v2)):
                score = float(sim[i, j])
                union_sz = len(toks_v1[i] | toks_v2[j])
                lex = (len(toks_v1[i] & toks_v2[j]) / union_sz) if union_sz else 0.0
                same_num = bool(cnum_v1[i] and cnum_v1[i] == cnum_v2[j])
                diff_num = bool(cnum_v1[i] and cnum_v2[j] and cnum_v1[i] != cnum_v2[j])
                if diff_num and lex < 0.35 and score < 0.90:
                    continue
                if (same_num and score >= 0.62 and (lex >= 0.08 or score >= 0.75)) or (score >= 0.74 and lex >= 0.24):
                    pairs.append((score + 0.12 * lex + (0.08 if same_num else 0.0), i, j))
        pairs.sort(reverse=True)
        for pair_rank, i, j in pairs:
            if i in used_v1 or j in used_v2:
                continue
            used_v1.add(i)
            used_v2.add(j)
            l1, t1 = unmatched_v1[i]
            l2, t2 = unmatched_v2[j]
            impact_desc, sev = _assess_clause_change_impact(t1, t2, clause_model)
            modified_clauses.append({
                "clause": _guess_clause_label(t2 or t1, l2),
                "v1_content": t1,
                "v2_content": t2,
                "similarity": round(float(sim[i, j]), 4),
                "severity": sev,
                "impact": impact_desc,
            })

    removed_clauses = [t for idx, (_, t) in enumerate(unmatched_v1) if idx not in used_v1]
    added_clauses = [t for idx, (_, t) in enumerate(unmatched_v2) if idx not in used_v2]

    high_triggers = sum(1 for m in modified_clauses if m["severity"] == "HIGH")
    med_triggers = sum(1 for m in modified_clauses if m["severity"] == "MEDIUM")

    # Phat hien xoa bo dieu khoan bao ve quan trong tu V1
    if removed_clauses:
        for rem in removed_clauses:
            if re.search(r"(bảo\s*mật|độc\s*quyền|bảo\s*hành|hoàn\s*trả|tranh\s*chấp|bồi\s*thường)", rem, re.I):
                med_triggers += 1

    # Kiem tra xem phan them moi o V2 co tao ra rui ro moi khong
    if added_clauses:
        for idx, txt in enumerate(added_clauses, start=1):
            r_issues = check_line_rules(idx, txt)
            if any(i.get("severity") == "high" for i in r_issues):
                high_triggers += 1
            elif r_issues:
                med_triggers += 1
            elif clause_model is not None and len(txt) >= 20:
                probs = clause_model.predict_proba([txt])[0]
                pred = str(clause_model.classes_[int(probs.argmax())])
                if pred != "safe_standard" and float(probs.max()) >= 0.60:
                    high_triggers += 1

    if high_triggers > 0:
        risk_impact = "HIGH"
    elif med_triggers > 0 or len(removed_clauses) >= 2 or len(modified_clauses) >= 2:
        risk_impact = "MEDIUM"
    else:
        risk_impact = "LOW"

    summary_parts = [
        f"Đối chiếu V1 ({len(lines_v1)} dòng) và V2 ({len(lines_v2)} dòng): "
        f"{len(modified_clauses)} điều khoản sửa đổi, {len(added_clauses)} nội dung thêm mới, {len(removed_clauses)} nội dung bị lược bỏ."
    ]
    if high_triggers > 0:
        summary_parts.append(f"Phát hiện {high_triggers} thay đổi có rủi ro pháp lý/tài chính cao cần pháp chế kiểm tra.")

    rec = (
        "Cảnh báo: V2 có thay đổi bất lợi hoặc rủi ro cao — yêu cầu rà soát và giữ lại điều khoản bảo vệ trước khi ký."
        if risk_impact == "HIGH"
        else (
            "Kiểm tra kỹ các mục sửa đổi và nội dung lược bỏ giữa hai bản để bảo đảm quyền lợi thống nhất."
            if risk_impact == "MEDIUM"
            else "Các thay đổi ở V2 mang tính điều chỉnh nhỏ hoặc an toàn; có thể tiếp tục quy trình duyệt ký."
        )
    )

    return {
        "summaryChanges": " ".join(summary_parts),
        "addedClauses": added_clauses[:20],
        "removedClauses": removed_clauses[:20],
        "modifiedClauses": modified_clauses[:20],
        "riskImpact": risk_impact,
        "recommendation": rec,
        "diffStats": {
            "v1Lines": len(lines_v1),
            "v2Lines": len(lines_v2),
            "added": len(added_clauses),
            "removed": len(removed_clauses),
            "modified": len(modified_clauses),
        },
        "modelVersion": model_version,
    }


def _guess_clause_label(text: str, line_num: int) -> str:
    m = re.match(r"((?:Điều|Khoản|Mục)\s+\d+[^:.\n]{0,40})", text, re.IGNORECASE)
    return m.group(1).strip() if m else f"Dòng {line_num}"


def _score_single_risk(text: str, clause_model: Any) -> tuple[str, float]:
    rules = check_line_rules(1, text)
    if any(r.get("severity") == "high" for r in rules):
        return str(rules[0].get("rule_code", "RULE_HIGH")), 0.96
    if clause_model is not None and len(text) >= 18:
        probs = clause_model.predict_proba([text])[0]
        idx = int(probs.argmax())
        return str(clause_model.classes_[idx]), float(probs[idx])
    return "safe_standard", 0.5


def _assess_clause_change_impact(v1: str, v2: str, clause_model: Any) -> tuple[str, str]:
    notes: list[str] = []
    sev = "LOW"

    amts1 = extract_numeric_vnd_amounts(v1)
    amts2 = extract_numeric_vnd_amounts(v2)
    if amts1 and amts2 and amts1[0] != amts2[0]:
        delta = amts2[0] - amts1[0]
        direction = "tăng" if delta > 0 else "giảm"
        notes.append(f"Số tiền thay đổi từ {amts1[0]:,} VNĐ sang {amts2[0]:,} VNĐ ({direction} {abs(delta):,} VNĐ).")
        sev = "MEDIUM"

    pct1 = extract_percentages(v1)
    pct2 = extract_percentages(v2)
    if pct1 and pct2 and pct1[0] != pct2[0]:
        notes.append(f"Tỷ lệ phần trăm thay đổi từ {pct1[0]}% sang {pct2[0]}%.")
        if pct2[0] > 8 and re.search(r"phạt", v2.lower()):
            notes.append("Vượt mức trần phạt 8% theo Điều 301 Luật Thương mại 2005.")
            sev = "HIGH"
        elif sev == "LOW":
            sev = "MEDIUM"

    lbl1, conf1 = _score_single_risk(v1, clause_model)
    lbl2, conf2 = _score_single_risk(v2, clause_model)
    if lbl2 != "safe_standard" and conf2 >= 0.58 and (lbl1 == "safe_standard" or lbl2 != lbl1):
        notes.append(f"Bản mới V2 phát sinh dấu hiệu rủi ro nhóm '{lbl2}' (độ tin cậy {round(conf2 * 100)}%).")
        sev = "HIGH"
    elif lbl1 != "safe_standard" and lbl2 == "safe_standard" and conf2 >= 0.58:
        notes.append("Bản mới V2 đã giảm nhẹ rủi ro điều khoản so với V1.")

    # Nhan dien thay doi cau chu khong doi con so %: gioi han boi thuong / dao ben chiu chi phi
    v1_low, v2_low = v1.lower(), v2.lower()
    cap_excl_re = re.compile(
        r"(?:(?:tổng\s*mức|giới\s*hạn\s*trách\s*nhiệm|mức\s*bồi\s*thường\s*tối\s*đa)[^.\n]{0,50}"
        r"(?:không\s*(?:vượt\s*)?quá|tối\s*đa\s*(?:bằng)?|\d+\s*tháng)|"
        r"miễn\s*(?:trừ\s*)?trách\s*nhiệm\s*bồi\s*thường|"
        r"không\s*chịu\s*trách\s*nhiệm\s*(?:đối\s*với\s*)?(?:thiệt\s*hại\s*gián\s*tiếp|mất\s*lợi\s*nhuận))",
        re.IGNORECASE,
    )
    if cap_excl_re.search(v2_low) and not cap_excl_re.search(v1_low):
        notes.append("V2 thu hẹp hoặc đặt trần giới hạn/miễn trừ trách nhiệm bồi thường thiệt hại so với V1.")
        sev = "HIGH"

    subj_re = re.compile(r"\b(bên\s*[ab])\s+(?:phải\s+|có\s+trách\s+nhiệm\s+|sẽ\s+)?(?:chịu|chi\s+trả|nộp|thanh\s+toán|gánh\s+chịu|bảo\s+hành)", re.I)
    s1 = {m.group(1).lower().replace("  ", " ") for m in subj_re.finditer(v1_low)}
    s2 = {m.group(1).lower().replace("  ", " ") for m in subj_re.finditer(v2_low)}
    if s1 and s2 and s1 != s2 and len(s1) == 1 and len(s2) == 1:
        notes.append(f"Đảo chủ thể chịu nghĩa vụ/chi phí từ {next(iter(s1)).upper()} sang {next(iter(s2)).upper()} so với V1.")
        sev = "HIGH"

    trap_v2_re = re.compile(r"(?:tự\s*động\s*gia\s*hạn|không\s*hoàn\s*(?:trả|cọc)|đơn\s*phương\s*thay\s*đổi)", re.I)
    if trap_v2_re.search(v2_low) and not trap_v2_re.search(v1_low):
        notes.append("V2 bổ sung điều kiện bất lợi mới (tự động gia hạn / không hoàn trả / đơn phương thay đổi).")
        sev = "HIGH"

    if not notes:
        notes.append("Điều chỉnh câu chữ/thông số trong điều khoản; cần đối chiếu nghĩa vụ chi tiết giữa hai bản.")
    return " ".join(notes), sev


def _resolve_law_domain(
    model_field_code: str,
    model_conf: float,
    *,
    text: str,
    law_title: str = "",
    law_code: str = "",
) -> tuple[str, float]:
    """Deterministic domain override prioritizing code/title/header over body mentions."""
    clean_text = normalize_text(text or "").lower()
    code_up = (law_code or "").upper()
    header = normalize_text(f"{law_code or ''} {law_title or ''} {clean_text[:450]}").lower()
    combined = normalize_text(f"{law_title or ''} {law_code or ''} {text or ''}").lower()
    conf = float(model_conf)

    if "BGTVT" in code_up or re.search(r"\bPPP\b", code_up):
        return "THUONG_MAI_DICH_VU", max(conf, 0.95)

    domain_rules: list[tuple[str, re.Pattern[str], float]] = [
        (
            "THUONG_MAI_DICH_VU",
            re.compile(
                r"(?:giao\s*thông\s*(?:vận\s*tải|đường\s*bộ|đường\s*thủy|hàng\s*không|đường\s*sắt)|"
                r"đường\s*bộ|đường\s*thủy\s*nội\s*địa|cao\s*tốc|vận\s*tải|phương\s*tiện\s*giao\s*thông|"
                r"đăng\s*kiểm|đối\s*tác\s*công\s*tư|\bppp\b)"
            ),
            0.95,
        ),
        (
            "CONG_NGHE_DU_LIEU",
            re.compile(
                r"(?:dữ\s*liệu(?:\s*cá\s*nhân|\s*khách\s*hàng|\s*người\s*dùng|\s*nhạy\s*cảm)?|bảo\s*vệ\s*dữ\s*liệu|"
                r"an\s*ninh\s*mạng|không\s*gian\s*mạng|công\s*nghệ\s*(?:thông\s*tin|số)|"
                r"chuyển\s*đổi\s*số|phần\s*mềm|viễn\s*thông|thương\s*mại\s*điện\s*tử|giao\s*dịch\s*điện\s*tử|chữ\s*ký\s*số)"
            ),
            0.95,
        ),
        (
            "THUE_HOA_DON",
            re.compile(
                r"(?:thuế(?:\s*(?:gtgt|tndn|tncn|thu\s*nhập|giá\s*trị\s*gia\s*tăng|xuất\s*khẩu|nhập\s*khẩu))?|"
                r"hóa\s*đơn|\bgtgt\b|\bvat\b|hải\s*quan|lệ\s*phí|phí\s*và\s*lệ\s*phí)"
            ),
            0.95,
        ),
        (
            "LAO_DONG_TIEN_LUONG",
            re.compile(
                r"(?:lao\s*động|tiền\s*lương|lương\s*tối\s*thiểu|bảo\s*hiểm\s*xã\s*hội|bảo\s*hiểm\s*y\s*tế|"
                r"công\s*đoàn|an\s*toàn(?:,\s*|\s+)vệ\s*sinh\s*lao\s*động|nhân\s*sự)"
            ),
            0.92,
        ),
        (
            "BAT_DONG_SAN",
            re.compile(
                r"(?:đất\s*đai|bất\s*động\s*sản|nhà\s*ở|kinh\s*doanh\s*bất\s*động\s*sản|quyền\s*sử\s*dụng\s*đất)"
            ),
            0.92,
        ),
        (
            "THUONG_MAI_DICH_VU",
            re.compile(
                r"(?:hợp\s*đồng\s*thương\s*mại|mua\s*bán\s*hàng\s*hóa|cung\s*ứng\s*dịch\s*vụ|luật\s*thương\s*mại)"
            ),
            0.92,
        ),
        (
            "DOANH_NGHIEP_DAU_TU",
            re.compile(
                r"(?:doanh\s*nghiệp|đầu\s*tư(?:\s*nước\s*ngoài|\s*công)?|đấu\s*thầu|phá\s*sản|hợp\s*tác\s*xã|khu\s*công\s*nghệ\s*cao)"
            ),
            0.88,
        ),
    ]

    for target_domain, pattern, min_conf in domain_rules:
        if pattern.search(header):
            return target_domain, max(conf, min_conf)

    if conf < 0.70:
        for target_domain, pattern, min_conf in domain_rules:
            if pattern.search(combined):
                return target_domain, max(conf, min_conf)

    return model_field_code, conf


_NEGATED_PII_RE = re.compile(
    r"(?:không|miễn|cấm|tuyệt\s*đối\s*không|không\s*được\s*phép|không\s*thực\s*hiện)[^.\n;]{0,45}"
    r"(?:thu\s*thập|lưu(?:\s*trữ)?|xử\s*lý|chia\s*sẻ|khai\s*thác|tiếp\s*cận|sao\s*chép|chuyển\s*(?:giao|dữ\s*liệu)?|sử\s*dụng)[^.\n;]{0,40}"
    r"(?:dữ\s*liệu\s*cá\s*nhân|dữ\s*liệu\s*khách\s*hàng|dữ\s*liệu\s*người\s*dùng|thông\s*tin\s*cá\s*nhân|thông\s*tin\s*khách\s*hàng|hồ\s*sơ\s*khách\s*hàng|\bpii\b)",
    re.IGNORECASE,
)
_POSITIVE_PII_PROCESS_RE = re.compile(
    r"(?:thu\s*thập|lưu(?:\s*trữ|\s*giữ)?|xử\s*lý|chia\s*sẻ|khai\s*thác|tiếp\s*cận|sao\s*chép|chuyển\s*(?:giao|dữ\s*liệu)?|truyền|đăng\s*tải|sử\s*dụng|cung\s*cấp|ghi\s*nhận|quản\s*lý|lưu\s*trên|nhập\s*vào|cơ\s*sở\s*dữ\s*liệu|hệ\s*thống|bảo\s*vệ)",
    re.IGNORECASE,
)
_CORE_PII_TERM_RE = re.compile(
    r"(?:dữ\s*liệu\s*cá\s*nhân|dữ\s*liệu\s*khách\s*hàng|dữ\s*liệu\s*người\s*dùng|thông\s*tin\s*cá\s*nhân|thông\s*tin\s*khách\s*hàng|hồ\s*sơ\s*khách\s*hàng|thông\s*tin\s*người\s*dùng|\bpii\b)",
    re.IGNORECASE,
)
_DIRECT_PII_ID_RE = re.compile(
    r"(?:\bemail\b|e-mail|\bcccd\b|căn\s*cước(?:\s*công\s*dân)?|số\s*điện\s*thoại|điện\s*thoại|số\s*tài\s*khoản|hộ\s*chiếu|ngày\s*sinh)",
    re.IGNORECASE,
)
_CONTACT_OR_SIGNATURE_LINE_RE = re.compile(
    r"^\s*(?:bên\s*[ab]\s*[:：\-]|đại\s*diện(?:\s*theo\s*pháp\s*luật)?\s*[:：\-]|người\s*đại\s*diện\s*[:：\-]|"
    r"người\s*ký\s*[:：\-]|chức\s*vụ\s*[:：\-]|chức\s*danh\s*[:：\-]|điện\s*thoại\s*[:：\-]|"
    r"số\s*điện\s*thoại\s*[:：\-]|tel\s*[:：\-]|fax\s*[:：\-]|email\s*[:：\-]|e-mail\s*[:：\-]|"
    r"hòm\s*thư\s*[:：\-]|liên\s*hệ\s*[:：\-]|người\s*liên\s*hệ\s*[:：\-]|địa\s*chỉ\s*[:：\-]|"
    r"mã\s*số\s*thuế\s*[:：\-]|mst\s*[:：\-]|cccd\s*[:：\-]|căn\s*cước(?:\s*công\s*dân)?\s*[:：\-]|"
    r"số\s*tài\s*khoản\s*[:：\-]|tài\s*khoản\s*[:：\-])",
    re.IGNORECASE,
)
_SIGNATURE_BLOCK_RE = re.compile(
    r"^\s*(?:tm\.?|kt\.?|ký\s*tên|đóng\s*dấu|chủ\s*tịch|giám\s*đốc|tổng\s*giám\s*đốc|theo\s*ủy\s*quyền)\b",
    re.IGNORECASE,
)


def _split_contract_clauses(line: str) -> list[str]:
    return [part.strip() for part in re.split(r"(?<=[.;!?])\s+|\s*;\s*", normalize_text(line)) if part.strip()]


def _is_contact_or_signature_line(line: str) -> bool:
    low = normalize_text(line).lower()
    if not low:
        return False
    if _CONTACT_OR_SIGNATURE_LINE_RE.search(low) or _SIGNATURE_BLOCK_RE.search(low):
        return True
    if len(low) <= 140 and re.search(r"(?:email|e-mail|cccd|căn\s*cước|điện\s*thoại|liên\s*hệ|người\s*ký|đại\s*diện)", low):
        if not _POSITIVE_PII_PROCESS_RE.search(low):
            return True
    return False


def _clause_has_positive_pii(clause: str) -> bool:
    low = normalize_text(clause).lower()
    if not low:
        return False
    if _is_contact_or_signature_line(low) and not _POSITIVE_PII_PROCESS_RE.search(low):
        return False
    if _CORE_PII_TERM_RE.search(low):
        return True
    if _DIRECT_PII_ID_RE.search(low) and _POSITIVE_PII_PROCESS_RE.search(low):
        return True
    return False


def summarize_law_document(
    text: str,
    *,
    law_title: str = "",
    law_code: str = "",
    law_domain_model: Any,
    model_version: str = "legalflow-ml-v3.0-full",
) -> dict[str, Any]:
    """WF08: Tom tat van ban phap luat bang E5 Salience + MMR va phan loai linh vuc."""
    filtered_text, removed_noise = clean_scraped_legal_text(text)
    cleaned = normalize_text(filtered_text)
    if len(cleaned) < 50:
        raise ValueError("Nội dung văn bản pháp luật quá ngắn (tối thiểu 50 ký tự) để tóm tắt.")

    # 1. Phan loai linh vuc luat bang ML model
    probs = law_domain_model.predict_proba([cleaned])[0]
    classes = [str(c) for c in law_domain_model.classes_]
    best_idx = int(probs.argmax())
    field_code = classes[best_idx]
    field_conf = round(float(probs[best_idx]), 4)
    field_code, field_conf = _resolve_law_domain(
        field_code,
        field_conf,
        text=cleaned,
        law_title=law_title,
        law_code=law_code,
    )
    field_conf = round(float(field_conf), 4)
    meta = LAW_DOMAIN_LABELS.get(field_code, {"field": field_code, "law_basis": ""})

    # 2. Tach cau nguyen van tren TOAN BO van ban (scan den 400 cau, chon toi da 24 cau salience cao nhat cho E5 CPU < 15s)
    sentences = split_sentences_vi(filtered_text, min_len=28)
    if not sentences:
        sentences = [cleaned]

    salience_re = re.compile(
        r"(điều\s+\d+|khoản\s+\d+|nghị\s+định|thông\s+tư|luật\s+|hiệu\s+lực|bắt\s+buộc|phải\s+|nghiêm\s+cấm|"
        r"phạt\s+tiền|đình\s+chỉ|xử\s+phạt|vi\s+phạm|không\s+quá|tối\s+đa|tối\s+thiểu|chậm\s+nộp|\d+%|\d+\s*(?:ngày|giờ|tháng|năm|triệu|tỷ))",
        re.IGNORECASE,
    )
    pool_sents = sentences[:400]
    max_e5_candidates = 24
    head_keep = min(6, len(pool_sents))
    if len(pool_sents) > max_e5_candidates:
        ranked_tail = sorted(
            range(head_keep, len(pool_sents)),
            key=lambda i: (len(salience_re.findall(pool_sents[i])), 1 if i >= len(pool_sents) - 20 else 0),
            reverse=True,
        )
        picked_indices = sorted([*range(head_keep), *ranked_tail[: max_e5_candidates - head_keep]])
        candidates = [pool_sents[i] for i in picked_indices]
    else:
        candidates = pool_sents

    emb = encode_normalized(candidates, prefix="passage: ")
    centroid = emb.mean(axis=0, keepdims=True)
    centroid /= np.clip(np.linalg.norm(centroid, axis=1, keepdims=True), 1e-12, None)
    central_scores = (emb @ centroid.T).ravel()

    scored: list[tuple[float, int]] = []
    for idx, sent in enumerate(candidates):
        hits = len(salience_re.findall(sent))
        bonus = min(0.28, hits * 0.06)
        pos_bonus = 0.05 if idx < 5 else 0.0
        scored.append((float(central_scores[idx]) + bonus + pos_bonus, idx))

    # MMR chon toi da 6 cau tieu bieu khong trung y
    selected_idx: list[int] = []
    remaining = set(range(len(candidates)))
    score_lookup = {idx: s for s, idx in scored}
    max_picks = min(6, len(candidates))
    while len(selected_idx) < max_picks and remaining:
        best_pick = None
        best_mmr = -1e9
        for idx in remaining:
            redundancy = max(float(emb[idx] @ emb[p]) for p in selected_idx) if selected_idx else 0.0
            mmr = 0.72 * score_lookup[idx] - 0.28 * redundancy
            if mmr > best_mmr:
                best_mmr = mmr
                best_pick = idx
        if best_pick is None:
            break
        selected_idx.append(best_pick)
        remaining.remove(best_pick)

    ordered_picks = sorted(selected_idx)
    summary_sents = [candidates[i] for i in ordered_picks[:3]]
    summary_text = " ".join(summary_sents)

    key_changes: list[dict[str, str]] = []
    for i in ordered_picks:
        sent = candidates[i]
        m = re.search(r"((?:Điều|Khoản)\s+\d+[^\s,.;]*)", sent, re.IGNORECASE)
        clause_ref = m.group(1) if m else f"Đoạn {i + 1}"
        key_changes.append({
            "clause": clause_ref,
            "change": sent[:160] + ("..." if len(sent) > 160 else ""),
            "note": f"Thuộc nhóm {meta['field']} (trích xuất trực tiếp từ văn bản nguồn).",
            "citation": sent,
        })

    return {
        "lawCode": law_code,
        "title": law_title or meta["field"],
        "fieldCode": field_code,
        "field": meta["field"],
        "fieldConfidence": field_conf,
        "summary": summary_text,
        "keyChanges": key_changes,
        "sentenceCount": len(sentences),
        "removedNoiseLines": removed_noise,
        "modelVersion": model_version,
    }


def analyze_law_impact(
    law_text: str,
    contract_text: str,
    *,
    law_code: str = "",
    law_title: str = "",
    law_domain_model: Any,
    contract_model: Any,
    model_version: str = "legalflow-ml-v3.0-full",
) -> dict[str, Any]:
    """WF09: Phan tich muc do tac dong cua van ban phap luat len hop dong bang E5 + Rule."""
    filtered_law, removed_noise = clean_scraped_legal_text(law_text)
    law_clean = normalize_text(filtered_law)
    if len(law_clean) < 20:
        raise ValueError("Nội dung văn bản pháp luật quá ngắn (tối thiểu 20 ký tự).")

    raw_c_lines = [x["text"] for x in split_lines(contract_text) if len(x["text"]) >= 18]
    c_lines = [t for t in raw_c_lines if not t.isupper()] or raw_c_lines
    if not c_lines:
        raise ValueError("Hợp đồng cần có ít nhất 1 dòng nội dung đủ dài để đối chiếu.")

    # Nhan dien linh vuc luat va loai hop dong
    law_probs = law_domain_model.predict_proba([law_clean])[0]
    field_code = str(law_domain_model.classes_[int(law_probs.argmax())])
    field_code, _ = _resolve_law_domain(
        field_code,
        float(law_probs.max()),
        text=law_clean,
        law_title=law_title,
        law_code=law_code,
    )
    field_name = LAW_DOMAIN_LABELS.get(field_code, {}).get("field", field_code)

    c_probs = contract_model.predict_proba([normalize_text(contract_text)])[0]
    contract_type = str(contract_model.classes_[int(c_probs.argmax())])

    # Tim dieu khoan trong hop dong khop ngu nghia + tu khoa cao nhat voi van ban luat
    raw_law_sents = split_sentences_vi(filtered_law, min_len=24)[:30]
    law_sents = [s for s in raw_law_sents if not s.isupper()][:25] or raw_law_sents or [law_clean]
    sim = _cosine_matrix(c_lines[:80], law_sents)

    c_toks = [set(re.findall(r"\w+", t.lower())) for t in c_lines[:80]]
    l_toks = [set(re.findall(r"\w+", s.lower())) for s in law_sents]
    hybrid_scores = sim.copy()
    for i, ct in enumerate(c_toks):
        for j, lt in enumerate(l_toks):
            union = len(ct | lt)
            if union:
                hybrid_scores[i, j] += 0.20 * (len(ct & lt) / union)

    best_flat = int(np.argmax(hybrid_scores))
    best_c_idx, best_l_idx = divmod(best_flat, sim.shape[1])
    max_sim = float(sim[best_c_idx, best_l_idx])
    matched_clause = c_lines[best_c_idx]
    matched_law_sent = law_sents[best_l_idx]

    c_low = contract_text.lower()
    l_low = filtered_law.lower()
    conflict_found = False
    reason = ""

    # Quy tac xung dot chuyen sau theo tung linh vuc luat nhu WF09 (theo tung dong/menh de,
    # bo qua dong lien he/chu ky chi co email/cccd/dien thoai ma khong co ngu canh xu ly du lieu).
    pii_lines = [x["text"] for x in split_lines(contract_text)] or c_lines
    has_neg_pii = False
    has_positive_pii = False
    for ln in pii_lines:
        for clause in _split_contract_clauses(ln):
            if _NEGATED_PII_RE.search(clause):
                has_neg_pii = True
                masked_clause = _NEGATED_PII_RE.sub(" ", clause)
            else:
                masked_clause = clause
            if masked_clause.strip() and _clause_has_positive_pii(masked_clause):
                has_positive_pii = True
    explicit_no_pii = bool(has_neg_pii and not has_positive_pii)

    if field_code == "CONG_NGHE_DU_LIEU" and explicit_no_pii:
        conflict_found = False
        reason = f"Hợp đồng nêu rõ không thu thập/lưu trữ dữ liệu khách hàng, ít chịu tác động trực tiếp từ {law_code or field_name}."
    elif field_code == "CONG_NGHE_DU_LIEU" and has_positive_pii:
        has_safeguard = bool(re.search(r"(bảo vệ dữ liệu cá nhân|nghị định 13|đồng ý của chủ thể|72 giờ)", c_low))
        conflict_found = not has_safeguard
        reason = (
            f"Hợp đồng có xử lý dữ liệu khách hàng/người dùng nhưng chưa thấy cam kết tuân thủ chi tiết theo {law_code or field_name}."
            if conflict_found
            else f"Hợp đồng có nội dung bảo vệ dữ liệu cá nhân cần đối chiếu cập nhật với {law_code or field_name}."
        )
    elif field_code == "THUE_HOA_DON" and re.search(r"(không xuất hóa đơn|từ chối xuất hóa đơn|tiền mặt|gtgt|vat)", c_low):
        conflict_found = bool(re.search(r"(không\s+xuất\s+hóa\s+đơn|từ\s+chối\s+(?:xuất\s+)?hóa\s+đơn)", c_low))
        reason = (
            f"Điều khoản thanh toán/hóa đơn trong hợp đồng có nguy cơ xung đột với quy định xuất hóa đơn điện tử của {law_code or field_name}."
            if conflict_found
            else f"Điều khoản thanh toán và hóa đơn GTGT chịu sự điều chỉnh trực tiếp bởi {law_code or field_name}."
        )
    elif field_code == "THUONG_MAI_DICH_VU":
        pcts = extract_percentages(contract_text)
        has_over_8 = any(p > 8.0 for p in pcts) and "phạt" in c_low
        has_usd = bool(re.search(r"\busd\b|đô la mỹ|ngoại tệ", c_low)) and not bool(
            re.search(r"không[^.\n]{0,30}(?:usd|ngoại tệ)", c_low)
        )
        if has_over_8 or has_usd:
            conflict_found = True
            reason = "Hợp đồng có mức phạt vượt 8% hoặc điều khoản ngoại tệ trái quy định Luật Thương mại / Ngoại hối."

    if not reason:
        if conflict_found or max_sim >= 0.81:
            reason = f"Điều khoản hợp đồng tương đồng ngữ nghĩa cao ({round(max_sim * 100, 1)}%) với quy định tại {law_code or law_title or field_name}."
        elif max_sim >= 0.72:
            reason = f"Hợp đồng có nội dung liên quan mức trung bình tới lĩnh vực {field_name}; nên rà soát đối chiếu."
        else:
            reason = f"Mức liên quan trực tiếp với {law_code or field_name} ở mức thấp ({round(max_sim * 100, 1)}%)."

    if conflict_found or ("phạt" in l_low and "phạt" in c_low and max_sim >= 0.85):
        risk_level = "HIGH"
    elif (field_code == "CONG_NGHE_DU_LIEU" and explicit_no_pii) or (
        max_sim < 0.78 and not (
            (field_code == "LAO_DONG_TIEN_LUONG" and contract_type == "LABOR")
            or (field_code == "BAT_DONG_SAN" and contract_type == "RENTAL")
            or (field_code == "CONG_NGHE_DU_LIEU" and contract_type in {"SERVICE", "NDA"})
        )
    ):
        risk_level = "LOW"
    else:
        risk_level = "MEDIUM"

    code_ref = law_code or law_title or field_name
    if risk_level == "HIGH":
        action = f"Ưu tiên pháp chế rà soát điều khoản đã đánh dấu và lập phụ lục sửa đổi ngay để phù hợp với {code_ref}."
        addendum = f"Dự thảo phụ lục tham khảo: \"Các bên thống nhất điều chỉnh điều khoản liên quan nhằm bảo đảm tuân thủ đầy đủ quy định hiện hành tại {code_ref}.\""
    elif risk_level == "MEDIUM":
        action = f"Đối chiếu điều khoản liên quan với nội dung {code_ref} và bổ sung làm rõ nếu thiếu quy trình tuân thủ."
        addendum = f"Gợi ý bổ sung: \"Trong quá trình thực hiện, hai bên tuân thủ các tiêu chuẩn cập nhật của {code_ref}.\""
    else:
        action = "Chưa phát hiện xung đột trực tiếp; duy trì rà soát định kỳ theo danh mục."
        addendum = ""

    return {
        "lawFieldCode": field_code,
        "lawField": field_name,
        "contractType": contract_type,
        "riskLevel": risk_level,
        "conflictFound": conflict_found,
        "similarityScore": round(max_sim, 4),
        "matchedClause": matched_clause,
        "matchedLawExcerpt": matched_law_sent,
        "reason": reason,
        "actionRequired": action,
        "addendumClauseSample": addendum,
        "removedNoiseLines": removed_noise,
        "modelVersion": model_version,
    }


def check_compliance_12_criteria(
    text: str,
    *,
    compliance_model: Any,
    clause_model: Any,
    model_version: str = "legalflow-ml-v3.0-full",
) -> dict[str, Any]:
    """WF10: Kiem tra checklist 12 tieu chi C01-C12 bang Rules + ML Compliance + ML Risk."""
    lines = split_lines(text)
    if not lines:
        raise ValueError("Hợp đồng không có nội dung hợp lệ để kiểm tra tuân thủ.")

    line_texts = [x["text"] for x in lines]
    low = normalize_text(text).lower()

    # Du doan tieu chi va rui ro cho tung dong
    comp_probs = compliance_model.predict_proba(line_texts)
    comp_classes = [str(c) for c in compliance_model.classes_]
    risk_probs = clause_model.predict_proba(line_texts)
    risk_classes = [str(c) for c in clause_model.classes_]

    evidence_by_crit: dict[str, list[tuple[str, str, float]]] = {k: [] for k in COMPLIANCE_CRITERIA}
    for item, cp, rp in zip(lines, comp_probs, risk_probs):
        c_idx = int(cp.argmax())
        c_lbl = comp_classes[c_idx]
        c_conf = float(cp[c_idx])
        r_idx = int(rp.argmax())
        r_lbl = risk_classes[r_idx]
        r_conf = float(rp[r_idx])
        if is_metadata_or_heading(item["text"]):
            r_lbl, r_conf = "safe_standard", 0.0
        if c_lbl in evidence_by_crit and c_conf >= 0.42:
            evidence_by_crit[c_lbl].append((item["text"], r_lbl, r_conf))
        # Ket hop keyword hit bo tro cho nhung dong gop nhieu y
        txt_low = item["text"].lower()
        for cid, meta in COMPLIANCE_CRITERIA.items():
            if any(kw in txt_low for kw in meta["keywords"]):
                if not any(x[0] == item["text"] for x in evidence_by_crit[cid]):
                    evidence_by_crit[cid].append((item["text"], r_lbl, r_conf))

    doc_rules = check_line_rules(1, text)
    line_rule_hits: list[dict[str, Any]] = []
    for item in lines:
        line_rule_hits.extend(check_line_rules(item["line"], item["text"]))

    checks: list[dict[str, Any]] = []
    counts = {"pass": 0, "warning": 0, "fail": 0}

    for cid, meta in COMPLIANCE_CRITERIA.items():
        hits = evidence_by_crit[cid]
        status = "warning"
        ev = f"Chưa ghi nhận rõ điều khoản đáp ứng tiêu chí '{meta['title']}'."

        if cid == "C01":
            party_info = check_party_identities(text)
            if not party_info["hasAnyId"]:
                status = "fail"
                ev = "Thiếu thông tin pháp lý định danh (MST / ĐKKD / CCCD) của các bên ký kết theo Điều 74, 92 BLDS 2015."
            elif party_info["missingParties"]:
                status = "fail"
                missing_str = ", ".join(p["party"] for p in party_info["missingParties"])
                ev = f"Thiếu thông tin MST / ĐKKD / CCCD bắt buộc của {missing_str} — không đủ căn cứ xác minh chủ thể."
            else:
                status = "pass"
                ev = hits[0][0] if hits else "Đầy đủ thông tin định danh MST / ĐKKD / CCCD của các bên tham gia."

        elif cid == "C02":
            bad_sign = [h for h in hits if h[1] == "missing_verification" and h[2] >= 0.55]
            if bad_sign:
                status = "fail"
                ev = f"Nguy cơ thiếu thẩm quyền ký / giấy ủy quyền: {bad_sign[0][0]}"
            elif re.search(r"(đại\s*diện\s*theo\s*pháp\s*luật|giấy\s*ủy\s*quyền|tổng\s*giám\s*đốc|giám\s*đốc)", low):
                status = "pass"
                ev = hits[0][0] if hits else "Có thông tin người đại diện / thẩm quyền ký hợp đồng."

        elif cid == "C05":
            if any(r.get("rule_code") == "R03_FOREIGN_CURRENCY" for r in line_rule_hits):
                r3 = next(r for r in line_rule_hits if r.get("rule_code") == "R03_FOREIGN_CURRENCY")
                status = "fail"
                ev = f"Vi phạm đơn vị tiền tệ (Pháp lệnh Ngoại hối): {r3['evidence']}"
            elif re.search(r"(vnđ|vnd|đồng\s*việt\s*nam|việt\s*nam\s*đồng|\d+\s*trđ?|\d+\s*triệu\s*đồng)", low):
                status = "pass"
                ev = hits[0][0] if hits else "Thanh toán và niêm yết giá bằng Đồng Việt Nam (VNĐ)."

        elif cid == "C06":
            bad_pay = [h for h in hits if h[1] == "payment_currency_risk" and h[2] >= 0.55]
            if bad_pay or re.search(r"(không\s+xuất\s+hóa\s+đơn|từ\s+chối\s+xuất\s+hóa\s+đơn)", low):
                status = "fail"
                ev = bad_pay[0][0] if bad_pay else "Điều khoản từ chối/không xuất hóa đơn GTGT."
            elif re.search(r"(thanh\s*toán|đặt\s*cọc|trả\s*tiền)", low) and re.search(r"(hóa\s*đơn|gtgt|vat|đợt|nghiệm\s*thu|ngày\s+\d+|hàng\s+tháng)", low):
                status = "pass"
                ev = hits[0][0] if hits else "Có quy định tiến độ thanh toán / chứng từ hóa đơn."

        elif cid == "C07":
            if any(r.get("rule_code") == "R02_PENALTY_OVER_8_PCT" for r in line_rule_hits):
                r2 = next(r for r in line_rule_hits if r.get("rule_code") == "R02_PENALTY_OVER_8_PCT")
                status = "fail"
                ev = r2["message"]
            elif re.search(r"phạt\s*(?:vi\s*phạm|hợp\s*đồng)", low):
                bad_pen = [h for h in hits if h[1] == "unfair_termination_penalty" and h[2] >= 0.65]
                if bad_pen:
                    status = "fail"
                    ev = bad_pen[0][0]
                else:
                    status = "pass"
                    ev = hits[0][0] if hits else "Có điều khoản phạt vi phạm phù hợp trần 8%."

        elif cid == "C08":
            bad_liab = [h for h in hits if h[1] == "unfair_termination_penalty" and h[2] >= 0.58]
            if bad_liab:
                status = "fail"
                ev = f"Điều khoản miễn trách nhiệm bất hợp lý: {bad_liab[0][0]}"
            elif re.search(r"bồi\s*thường", low) and re.search(r"(thiệt\s*hại|tổn\s*thất)", low):
                status = "pass"
                ev = hits[0][0] if hits else "Có quy định bồi thường thiệt hại thực tế."

        elif cid in {"C10", "C12"}:
            r8 = next((r for r in line_rule_hits if r.get("rule_code") == "R08_WAIVE_COURT_RIGHTS"), None)
            bad_restrict = [h for h in hits if h[1] == "dispute_ip_restriction" and h[2] >= 0.52]
            if cid == "C12" and r8 is not None:
                status = "fail"
                ev = r8["message"]
            elif bad_restrict:
                status = "fail"
                ev = f"Điều khoản hạn chế quyền khởi kiện / tước quyền SHTT: {bad_restrict[0][0]}"
            elif hits:
                status = "pass"
                ev = hits[0][0]

        else:  # C03, C04, C09, C11
            bad_any = [
                h for h in hits
                if h[1] in {"missing_verification", "unilateral_price_access", "dispute_ip_restriction", "unfair_termination_penalty"}
                and h[2] >= 0.62
            ]
            if bad_any:
                status = "fail"
                ev = f"Phát hiện rủi ro ở tiêu chí {cid}: {bad_any[0][0]}"
            elif hits:
                status = "pass"
                ev = hits[0][0]

        counts[status] += 1
        checks.append({
            "criteriaId": cid,
            "title": meta["title"],
            "categoryId": meta["categoryId"],
            "lawReference": meta["lawReference"],
            "status": status,
            "evidence": ev,
        })

    score = round(((counts["pass"] * 1.0 + counts["warning"] * 0.5) / len(COMPLIANCE_CRITERIA)) * 100)
    status_text = (
        "Không đạt — Có lỗi vi phạm nghiêm trọng"
        if counts["fail"] > 0
        else ("Đạt chuẩn cao" if score >= 85 else "Cần bổ sung điều khoản còn thiếu")
    )
    return {
        "score": score,
        "statusText": status_text,
        "summaryCounts": counts,
        "checks": checks,
        "modelVersion": model_version,
    }


def advise_alerts_and_declarations(
    items: list[dict[str, Any]],
    *,
    law_domain_model: Any,
    model_version: str = "legalflow-ml-v3.0-full",
) -> dict[str, Any]:
    """WF12 & WF14: Tu van can cu phap ly VN va ke hoach hanh dong cho canh bao / ke khai."""
    if not items:
        raise ValueError("Danh sách cảnh báo hoặc tờ khai không được để trống.")

    kb_texts = [f"{k['topic']} {k['legalBasis']}" for k in VN_LAW_KB]
    kb_emb = encode_normalized(kb_texts, prefix="passage: ")

    queries = [
        normalize_text(f"{it.get('title', '')} {it.get('description', '')} {it.get('category', '')} {' '.join(it.get('missingDocs', []) or [])}")
        for it in items
    ]
    q_emb = encode_normalized(queries, prefix="query: ")
    sims = q_emb @ kb_emb.T

    domain_probs = law_domain_model.predict_proba(queries)
    domain_classes = [str(c) for c in law_domain_model.classes_]

    results: list[dict[str, Any]] = []
    action_plan: list[dict[str, str]] = []
    urgent_count = 0

    for idx, it in enumerate(items):
        q_low = queries[idx].lower()
        cat_raw = str(it.get("category", "")).lower()
        d_idx = int(domain_probs[idx].argmax())
        domain_code = domain_classes[d_idx]
        if "tax" in cat_raw or re.search(r"(thuế|gtgt|vat|tờ\s*khai|tndn|hóa\s*đơn)", q_low):
            domain_code = "THUE_HOA_DON"
        elif "insurance" in cat_raw or re.search(r"(bhxh|bảo\s*hiểm|lao\s*động|tiền\s*lương|nhân\s*sự)", q_low):
            domain_code = "LAO_DONG_TIEN_LUONG"
        elif re.search(r"(dữ\s*liệu\s*cá\s*nhân|chữ\s*ký\s*số|bảo\s*mật|nghị\s*định\s*13)", q_low):
            domain_code = "CONG_NGHE_DU_LIEU"
        elif re.search(r"(phạt\s*\d+|trần\s*8%|tòa\s*án|trọng\s*tài|khởi\s*kiện|sở\s*hữu\s*trí\s*tuệ)", q_low):
            domain_code = "THUONG_MAI_DICH_VU" if "phạt" in q_low else "DOANH_NGHIEP_DAU_TU"
        elif re.search(r"(thuê\s*nhà|mặt\s*bằng|đặt\s*cọc|đất\s*đai)", q_low):
            domain_code = "BAT_DONG_SAN"

        scored_kb = [
            float(sims[idx, j]) + (0.28 if VN_LAW_KB[j]["fieldCode"] == domain_code else 0.0)
            for j in range(len(VN_LAW_KB))
        ]
        best_kb_idx = int(np.argmax(scored_kb))
        kb = VN_LAW_KB[best_kb_idx]

        days_rem = it.get("daysRemaining")
        missing_docs = it.get("missingDocs") or []
        is_overdue = (isinstance(days_rem, (int, float)) and days_rem < 0) or str(it.get("severity", "")).lower() == "critical"
        if is_overdue:
            urgent_count += 1

        if missing_docs:
            action = f"Bổ sung ngay {len(missing_docs)} hồ sơ còn thiếu ({'; '.join(str(d) for d in missing_docs[:3])}) và kiểm tra lại hạn nộp."
        elif is_overdue:
            action = f"Xử lý khẩn cấp ngay trong 24 giờ để giảm thiểu nguy cơ phạt chậm nộp/vi phạm theo {kb['legalBasis']}."
        else:
            action = kb["recommendation"]

        title_str = str(it.get("title") or it.get("declarationCode") or f"Mục #{idx + 1}")
        results.append({
            "id": it.get("id") or it.get("declarationCode") or f"ITEM-{idx + 1}",
            "title": title_str,
            "domainCode": domain_code,
            "domain": LAW_DOMAIN_LABELS.get(domain_code, {}).get("field", domain_code),
            "legalBasis": it.get("legalBasis") or kb["legalBasis"],
            "priority": "CRITICAL" if is_overdue else ("HIGH" if missing_docs or (isinstance(days_rem, (int, float)) and days_rem <= 7) else "NORMAL"),
            "recommendation": action,
            "similarity": round(float(sims[idx, best_kb_idx]), 4),
        })

        if len(action_plan) < 6:
            action_plan.append({
                "title": title_str[:90],
                "detail": f"[{results[-1]['legalBasis']}] {action}",
            })

    exec_summary = (
        f"Đã phân tích {len(items)} đầu mục cảnh báo/kê khai; phát hiện {urgent_count} sự vụ mức độ khẩn cấp (CRITICAL) "
        f"cần xử lý ưu tiên để bảo đảm tuân thủ pháp luật Việt Nam."
    )
    return {
        "executiveSummary": exec_summary,
        "itemCount": len(results),
        "urgentCount": urgent_count,
        "items": results,
        "actionPlan30Days": action_plan,
        "modelVersion": model_version,
    }


def generate_portfolio_executive_report(
    contracts: list[dict[str, Any]],
    alerts: list[dict[str, Any]],
    *,
    law_domain_model: Any,
    model_version: str = "legalflow-ml-v4.0-full",
) -> dict[str, Any]:
    """WF12: Tinh Health Score danh muc hop dong & tong hop bao cao dieu hanh + ke hoach 30 ngay."""
    total_contracts = len(contracts)
    active_alerts = [a for a in alerts if str(a.get("status", "new")).lower() not in {"resolved", "dismissed"}]
    critical_count = sum(1 for a in active_alerts if str(a.get("severity", "")).lower() == "critical")
    warning_count = sum(1 for a in active_alerts if str(a.get("severity", "")).lower() == "warning")
    resolved_count = sum(1 for a in alerts if str(a.get("status", "")).lower() == "resolved")
    dismissed_count = sum(1 for a in alerts if str(a.get("status", "")).lower() == "dismissed")

    health_score = max(10, min(100, round(100 - (critical_count * 15 + warning_count * 5))))
    if critical_count > 0 or health_score < 70:
        health_status = "Rủi ro cao — Cần hành động khẩn cấp"
    elif warning_count > 0 or health_score < 85:
        health_status = "Cần chú ý theo dõi & rà soát"
    else:
        health_status = "An toàn cao"

    advised_items: list[dict[str, Any]] = []
    action_plan: list[dict[str, str]] = []
    if active_alerts:
        adv = advise_alerts_and_declarations(active_alerts, law_domain_model=law_domain_model, model_version=model_version)
        advised_items = adv["items"]
        action_plan = adv["actionPlan30Days"][:4]
    elif alerts:
        action_plan = [{
            "title": "Duy trì giám sát định kỳ",
            "detail": "Toàn bộ cảnh báo hiện có đã được xử lý; tiếp tục rà soát hợp đồng sắp đến hạn gia hạn hàng tháng.",
        }]

    exec_summary = (
        f"Danh mục gồm {total_contracts} hợp đồng đạt điểm sức khỏe pháp lý {health_score}/100 ({health_status}), "
        f"ghi nhận {critical_count} cảnh báo khẩn cấp, {warning_count} cảnh báo cần rà soát và {resolved_count}/{len(alerts)} cảnh báo đã xử lý."
    )
    if advised_items:
        top = advised_items[0]
        exec_summary += f" Trọng tâm ưu tiên: {top['title']} ({top['legalBasis']})."

    return {
        "portfolioStats": {
            "totalContracts": total_contracts,
            "totalAlerts": len(alerts),
            "criticalCount": critical_count,
            "warningCount": warning_count,
            "resolvedCount": resolved_count,
            "dismissedCount": dismissed_count,
            "healthScore": health_score,
            "healthStatus": health_status,
        },
        "executiveSummary": exec_summary,
        "enrichedAlerts": advised_items,
        "actionPlan30Days": action_plan,
        "modelVersion": model_version,
    }


def audit_mandatory_declarations(
    declarations: list[dict[str, Any]],
    *,
    law_domain_model: Any,
    model_version: str = "legalflow-ml-v4.0-full",
) -> dict[str, Any]:
    """WF14: Ra soat ho so ke khai bat buoc (Thue, BHXH, Lao dong) truoc khi nop."""
    if not declarations:
        raise ValueError("Danh sách tờ khai bắt buộc cần kiểm tra không được để trống.")

    adv = advise_alerts_and_declarations(declarations, law_domain_model=law_domain_model, model_version=model_version)
    audited: list[dict[str, Any]] = []
    overdue_count = 0
    due_soon_count = 0
    ready_count = 0
    missing_docs_total = 0

    for raw, adv_item in zip(declarations, adv["items"]):
        code = str(raw.get("declarationCode") or raw.get("code") or adv_item["id"])
        cat = str(raw.get("category") or adv_item.get("domainCode") or "").lower()
        days_rem = raw.get("daysRemaining")
        missing_docs = list(raw.get("missingDocs") or [])
        submitted = bool(raw.get("submittedAt") or str(raw.get("status", "")).lower() in {"submitted", "archived"})
        checklist_passed = bool(raw.get("checklistPassed", len(missing_docs) == 0))

        is_overdue = not submitted and isinstance(days_rem, (int, float)) and days_rem < 0
        is_due_soon = not submitted and isinstance(days_rem, (int, float)) and 0 <= days_rem <= 7
        if is_overdue:
            overdue_count += 1
        elif is_due_soon:
            due_soon_count += 1
        if not missing_docs and checklist_passed:
            ready_count += 1
        missing_docs_total += len(missing_docs)

        if is_overdue or (is_due_soon and missing_docs):
            risk_level = "CRITICAL"
        elif missing_docs or is_due_soon:
            risk_level = "HIGH"
        elif not checklist_passed and not submitted:
            risk_level = "MEDIUM"
        else:
            risk_level = "LOW"

        if "tax" in cat or "thue" in cat or "gtgt" in adv_item["title"].lower():
            penalty_risk = "Phạt vi phạm hành chính 2–25 triệu đồng & tính tiền chậm nộp 0,03%/ngày theo NĐ 125/2020/NĐ-CP."
        elif "insurance" in cat or "bhxh" in cat or "labor" in cat:
            penalty_risk = "Phạt chậm đóng/báo tăng BHXH và truy thu lãi chậm đóng theo Luật BHXH & NĐ 12/2022/NĐ-CP."
        else:
            penalty_risk = f"Nguy cơ xử phạt hành chính do chậm hoặc thiếu chứng từ theo {adv_item['legalBasis']}."

        if submitted:
            priority_action = "Đã nộp thành công; niêm phong biên nhận và tờ khai vào kho lưu trữ theo kỳ."
            pre_check = "Hồ sơ đã hoàn tất thủ tục nộp."
        elif missing_docs:
            priority_action = f"Bổ sung ngay {len(missing_docs)} chứng từ thiếu ({', '.join(str(x) for x in missing_docs[:2])}) và ký số trước hạn."
            pre_check = f"Chưa đủ điều kiện nộp: còn thiếu {', '.join(str(x) for x in missing_docs[:3])}."
        elif is_overdue:
            priority_action = "Nộp khẩn cấp ngay trong ngày và đối chiếu số tiền chậm nộp phát sinh."
            pre_check = f"Đã quá hạn {abs(int(days_rem))} ngày; nguy cơ cao bị xử phạt chậm nộp."
        else:
            priority_action = "Hồ sơ đủ điều kiện; tiến hành ký số nộp đúng hạn trên cổng cơ quan tiếp nhận."
            pre_check = "Checklist tài liệu đạt 100%, sẵn sàng nộp."

        audited.append({
            "declarationCode": code,
            "title": adv_item["title"],
            "riskLevel": risk_level,
            "checklistPassed": checklist_passed and len(missing_docs) == 0,
            "missingDocsCount": len(missing_docs),
            "legalBasis": adv_item["legalBasis"],
            "penaltyRisk": penalty_risk,
            "priorityAction": priority_action,
            "preCheckNote": pre_check,
        })

    overall_risk = "CRITICAL" if overdue_count > 0 else ("HIGH" if missing_docs_total > 0 or due_soon_count > 0 else "LOW")
    return {
        "summary": {
            "total": len(audited),
            "overdueCount": overdue_count,
            "dueSoonCount": due_soon_count,
            "readyCount": ready_count,
            "missingDocsTotal": missing_docs_total,
            "overallRisk": overall_risk,
        },
        "auditedDeclarations": audited,
        "modelVersion": model_version,
    }


def ingest_contract_document(
    text: str,
    file_name: str = "hop-dong.txt",
    *,
    model_version: str = "legalflow-ml-v5.0-full",
) -> dict[str, Any]:
    """WF01: Chuan hoa, kiem tra ky tu loi va danh so dong tai lieu."""
    cleaned = re.sub(r"^\ufeff", "", text or "")
    if not cleaned.strip():
        raise ValueError("Nội dung tài liệu rỗng.")
    raw_lines = re.split(r"\r\n|\n|\r", cleaned)
    numbered = [{"number": idx, "text": normalize_text(ln)} for idx, ln in enumerate(raw_lines, start=1)]
    non_empty = [ln for ln in numbered if ln["text"]]
    return {
        "fileName": file_name or "hop-dong.txt",
        "byteCount": len(cleaned.encode("utf-8")),
        "lineCount": len(numbered),
        "nonEmptyLineCount": len(non_empty),
        "wordCount": len(normalize_text(cleaned).split()),
        "lines": numbered,
        "modelVersion": model_version,
    }


def parse_contract_clauses(
    text: str,
    *,
    section_model: Any,
    clause_model: Any,
    model_version: str = "legalflow-ml-v5.0-full",
) -> dict[str, Any]:
    """WF02: Tach Preamble + Dieu 1..N kem toa do dong, phan loai nhom dieu khoan & goi y rui ro."""
    raw_lines = re.split(r"\r\n|\n|\r", re.sub(r"^\ufeff", "", text or ""))
    lines = [{"number": idx, "text": normalize_text(ln)} for idx, ln in enumerate(raw_lines, start=1)]
    if not any(ln["text"] for ln in lines):
        raise ValueError("Văn bản hợp đồng không có nội dung để tách điều khoản.")

    headings: list[dict[str, Any]] = []
    heading_re = re.compile(r"^\s*Điều\s+(\d+[A-Za-zÀ-ỹ]?)(?:\s*[.:–-]\s*|\s+|$)(.*)$", re.IGNORECASE)
    for ln in lines:
        m = heading_re.match(ln["text"])
        if m:
            headings.append({"line": ln["number"], "label": m.group(1), "title": m.group(2).strip()})

    first_line = headings[0]["line"] if headings else (len(lines) + 1)
    preamble = [ln for ln in lines[: max(0, first_line - 1)] if ln["text"]]

    clauses: list[dict[str, Any]] = []
    warnings: list[str] = []
    seen_labels: set[str] = set()
    if not headings:
        warnings.append("Không nhận diện được tiêu đề dạng 'Điều 1'; giữ toàn bộ ở preamble.")
    for i, h in enumerate(headings):
        end_line = (headings[i + 1]["line"] - 1) if i + 1 < len(headings) else len(lines)
        block_lines = [ln for ln in lines[h["line"] - 1 : end_line] if ln["text"]]
        block_text = "\n".join(ln["text"] for ln in block_lines)
        if h["label"] in seen_labels:
            warnings.append(f"Trùng số điều: Điều {h['label']}.")
        seen_labels.add(h["label"])

        sec_code = "DISPUTE_GENERAL"
        sec_conf = 0.5
        if section_model is not None and len(block_text) >= 12:
            sp = section_model.predict_proba([block_text])[0]
            sidx = int(sp.argmax())
            sec_code = str(section_model.classes_[sidx])
            sec_conf = round(float(sp[sidx]), 4)

        risk_label, risk_conf = _score_single_risk(block_text, clause_model)
        paragraphs = [
            {"label": pm.group(1), "line": ln["number"]}
            for ln in block_lines[1:]
            if (pm := re.match(r"^\s*(\d+)[.)]\s+", ln["text"]))
        ]
        clauses.append({
            "label": f"Điều {h['label']}",
            "title": h["title"] or CLAUSE_SECTION_LABELS.get(sec_code, sec_code),
            "sectionType": sec_code,
            "sectionNameVi": CLAUSE_SECTION_LABELS.get(sec_code, sec_code),
            "sectionConfidence": sec_conf,
            "startLine": h["line"],
            "endLine": end_line,
            "evidence": block_lines[0]["text"] if block_lines else "",
            "paragraphs": paragraphs,
            "riskHint": risk_label if (risk_label != "safe_standard" and risk_conf >= 0.58) else "safe_standard",
            "riskConfidence": round(risk_conf, 4),
            "text": block_text,
        })

    return {
        "clauseCount": len(clauses),
        "preamble": preamble,
        "clauses": clauses,
        "warnings": warnings,
        "modelVersion": model_version,
    }


def draft_or_rewrite_contract(
    *,
    mode: str = "draft",
    contract_type: str = "SERVICE",
    title: str = "",
    party_a: str = "Bên A",
    mst_a: str = "0101234567",
    party_b: str = "Bên B",
    mst_b: str = "0309876543",
    amount_vnd: int = 100_000_000,
    duration_months: int = 12,
    start_date: str = "01/01/2027",
    risky_clause: str = "",
    clause_model: Any = None,
    model_version: str = "legalflow-ml-v5.0-full",
) -> dict[str, Any]:
    """WF04: Sinh ban nhap hop dong chuan phap ly VN hoac de xuat viet lai dieu khoan loi."""
    if mode == "rewrite" or risky_clause.strip():
        target = normalize_text(risky_clause or title)
        if len(target) < 10:
            raise ValueError("Cần nhập điều khoản cần đề xuất chỉnh sửa an toàn (tối thiểu 10 ký tự).")
        rules = check_line_rules(1, target)
        lbl, conf = _score_single_risk(target, clause_model)
        rule_code = rules[0].get("rule_code") if rules else ""

        if rule_code == "R02_PENALTY_OVER_8_PCT" or (lbl == "unfair_termination_penalty" and "phạt" in target.lower()):
            legal_issue = "Vi phạm trần phạt hợp đồng tối đa 8% theo Điều 301 Luật Thương mại 2005."
            safe_rewrite = (
                "Điều khoản sửa đổi đề xuất: Trường hợp một bên vi phạm nghĩa vụ hợp đồng mà không có lý do bất khả kháng, "
                "bên vi phạm phải chịu mức phạt vi phạm tối đa không vượt quá 8% giá trị phần nghĩa vụ hợp đồng bị vi phạm "
                "và bồi thường thiệt hại thực tế trực tiếp phát sinh theo Điều 301, 302 Luật Thương mại 2005."
            )
        elif rule_code == "R03_FOREIGN_CURRENCY" or (lbl == "payment_currency_risk" and re.search(r"usd|eur|ngoại tệ", target, re.I)):
            legal_issue = "Vi phạm quy định hạn chế sử dụng ngoại tệ tại Điều 22 Pháp lệnh Ngoại hối."
            safe_rewrite = (
                "Điều khoản sửa đổi đề xuất: Toàn bộ giá trị hợp đồng và các đợt thanh toán đều được niêm yết và thực hiện "
                "bằng Đồng Việt Nam (VNĐ) qua tài khoản ngân hàng doanh nghiệp, kèm hóa đơn điện tử GTGT hợp lệ."
            )
        elif rule_code == "R08_WAIVE_COURT_RIGHTS" or lbl == "dispute_ip_restriction":
            legal_issue = "Hạn chế quyền khởi kiện tại Tòa án/Trọng tài (Điều 4 BLTTDS 2015) hoặc chuyển dịch IP bất hợp lý."
            safe_rewrite = (
                "Điều khoản sửa đổi đề xuất: Mọi tranh chấp phát sinh ưu tiên giải quyết bằng thương lượng hòa giải trong 15 ngày; "
                "nếu không thành, mỗi bên có đầy đủ quyền đưa vụ việc ra Trung tâm Trọng tài Quốc tế Việt Nam (VIAC) hoặc Tòa án nhân dân có thẩm quyền."
            )
        elif lbl == "unilateral_price_access":
            legal_issue = "Quyền tăng giá tùy ý, vào kiểm tra không báo trước hoặc đẩy rủi ro sửa chữa kết cấu cho bên thuê."
            safe_rewrite = (
                "Điều khoản sửa đổi đề xuất: Đơn giá giữ ổn định trong thời hạn hợp đồng, chỉ điều chỉnh tối đa 5%/năm khi hai bên ký phụ lục; "
                "việc kiểm tra tài sản chỉ thực hiện vào giờ hành chính sau khi báo trước bằng văn bản ít nhất 02 ngày làm việc."
            )
        elif lbl == "unfair_termination_penalty" or rule_code == "R09_ONE_SIDED_DEPOSIT_FORFEIT":
            legal_issue = "Chấm dứt đơn phương không báo trước hoặc giữ tiền đặt cọc trái Điều 328 Bộ luật Dân sự 2015."
            safe_rewrite = (
                "Điều khoản sửa đổi đề xuất: Bên muốn chấm dứt hợp đồng trước hạn phải thông báo bằng văn bản trước ít nhất 30 ngày. "
                "Nếu bên nhận cọc đơn phương chấm dứt không do lỗi của bên đặt cọc thì phải hoàn trả toàn bộ tiền cọc và bồi thường tương đương theo Điều 328 BLDS 2015."
            )
        else:
            legal_issue = "Thiếu mốc thời hạn, tiêu chí nghiệm thu hoặc thông tin chứng từ kiểm chứng."
            safe_rewrite = (
                "Điều khoản sửa đổi đề xuất: Các bên xác định rõ danh mục sản phẩm bàn giao, mốc ngày hoàn thành cụ thể, "
                "biên bản nghiệm thu có hai chữ ký trong 05 ngày làm việc và xuất hóa đơn điện tử GTGT đầy đủ."
            )
        return {
            "mode": "rewrite",
            "originalClause": target,
            "detectedCategory": rule_code or lbl,
            "confidence": round(max(conf, 0.9 if rule_code else conf), 4),
            "legalIssue": legal_issue,
            "safeRewriteClause": safe_rewrite,
            "complianceChecklistCleared": ["C07", "C05", "C12"] if rule_code else ["C03", "C04"],
            "modelVersion": model_version,
        }

    ctype = contract_type.upper()
    if ctype == "RENTAL":
        doc_title = title or "HỢP ĐỒNG THUÊ TÀI SẢN / MẶT BẰNG KINH DOANH"
        scope = "Bên A cho Bên B thuê mặt bằng/tài sản phục vụ kinh doanh ổn định, bảo đảm quyền sử dụng hợp pháp và hạ tầng kết cấu lớn."
        payment = f"Giá thuê hàng tháng là {amount_vnd:,} VNĐ bằng Đồng Việt Nam. Tiền đặt cọc tương đương 02 tháng tiền thuê ({amount_vnd * 2:,} VNĐ) được hoàn trả đầy đủ khi kết thúc hợp đồng nếu không có vi phạm."
    elif ctype == "LABOR":
        doc_title = title or "HỢP ĐỒNG LAO ĐỘNG XÁC ĐỊNH THỜI HẠN"
        scope = "Bên A tuyển dụng Bên B làm việc chuyên môn toàn thời gian 40 giờ/tuần, hưởng đủ 12 ngày phép năm và đóng đầy đủ BHXH, BHYT, BHTN theo Bộ luật Lao động 2019."
        payment = f"Mức lương chính hàng tháng là {amount_vnd:,} VNĐ/tháng bằng Đồng Việt Nam, chi trả vào ngày 05 hàng tháng qua chuyển khoản."
    elif ctype == "NDA":
        doc_title = title or "THỎA THUẬN BẢO MẬT THÔNG TIN (NDA)"
        scope = "Hai bên cam kết giữ kín bí mật kinh doanh, mã nguồn, dữ liệu cá nhân khách hàng (tuân thủ Nghị định 13/2023/NĐ-CP) trong thời hạn hiệu lực và 24 tháng sau thanh lý."
        payment = f"Nghĩa vụ bảo mật không phát sinh phí; trường hợp vi phạm làm lộ dữ liệu gây thiệt hại thực tế phải bồi thường trực tiếp tối đa tương ứng giá trị bảo vệ {amount_vnd:,} VNĐ."
    elif ctype == "SALES":
        doc_title = title or "HỢP ĐỒNG MUA BÁN HÀNG HÓA & THIẾT BỊ"
        scope = "Bên B cung cấp hàng hóa mới 100% đúng quy cách kỹ thuật kèm giấy chứng nhận CO/CQ và bảo hành chính hãng tối thiểu 12 tháng kể từ ngày ký biên bản bàn giao."
        payment = f"Tổng giá trị hợp đồng là {amount_vnd:,} VNĐ (đã bao gồm thuế GTGT 8%/10%), thanh toán 30% tạm ứng và 70% sau khi nghiệm thu đủ số lượng và nhận hóa đơn điện tử."
    else:
        ctype = "SERVICE"
        doc_title = title or "HỢP ĐỒNG CUNG CẤP DỊCH VỤ"
        scope = "Bên B cung cấp dịch vụ, bàn giao kết quả đúng tiêu chuẩn KPI và phối hợp lập biên bản nghiệm thu trong 05 ngày làm việc."
        payment = f"Tổng giá trị gói dịch vụ là {amount_vnd:,} VNĐ bằng Đồng Việt Nam, thanh toán theo tiến độ nghiệm thu từng đợt kèm hóa đơn điện tử GTGT hợp lệ."

    draft_text = "\n".join([
        doc_title.upper(),
        f"BÊN A: {party_a} — Mã số thuế / CCCD: {mst_a}.",
        f"BÊN B: {party_b} — Mã số thuế / CCCD: {mst_b}.",
        f"Điều 1. Đối tượng và phạm vi thực hiện: {scope}",
        f"Điều 2. Giá trị và thanh toán: {payment}",
        f"Điều 3. Thời hạn và chấm dứt: Thời hạn thực hiện là {duration_months} tháng tính từ ngày {start_date}. Mỗi bên muốn chấm dứt trước hạn phải thông báo bằng văn bản trước ít nhất 30 ngày.",
        "Điều 4. Phạt vi phạm và bồi thường: Mức phạt vi phạm tối đa không vượt quá 8% giá trị phần nghĩa vụ bị vi phạm theo Điều 301 Luật Thương mại 2005; bên gây thiệt hại phải bồi thường thiệt hại thực tế trực tiếp.",
        "Điều 5. Bảo mật, bất khả kháng và tranh chấp: Hai bên giữ bảo mật thông tin theo Điều 387 BLDS 2015, thông báo bằng văn bản trong 05 ngày khi có sự kiện bất khả kháng và giải quyết tranh chấp bằng thương lượng; nếu không thành đưa ra Trọng tài VIAC hoặc Tòa án nhân dân có thẩm quyền.",
    ])
    return {
        "mode": "draft",
        "contractType": ctype,
        "title": doc_title,
        "draftContent": draft_text,
        "safeguardsIncluded": ["Đầy đủ MST/CCCD 2 bên (C01)", "Thanh toán VNĐ + Hóa đơn GTGT (C05-C06)", "Trần phạt tối đa 8% (C07)", "Quyền khởi kiện Tòa án/VIAC hợp pháp (C12)"],
        "modelVersion": model_version,
    }


def scan_law_portfolio(
    law_text: str,
    contracts: list[dict[str, Any]],
    *,
    law_code: str = "",
    law_title: str = "",
    law_domain_model: Any,
    contract_model: Any,
    model_version: str = "legalflow-ml-v5.0-full",
) -> dict[str, Any]:
    """WF09 Portfolio Scan: Quet 1 van ban luat tren nhieu hop dong cung luc."""
    if not contracts:
        raise ValueError("Danh sách hợp đồng cần quét tác động không được để trống.")
    results: list[dict[str, Any]] = []
    high_cnt = 0
    med_cnt = 0
    for idx, c in enumerate(contracts):
        c_text = str(c.get("content") or c.get("text") or "").strip()
        if len(c_text) < 15:
            continue
        imp = analyze_law_impact(
            law_text,
            c_text,
            law_code=law_code,
            law_title=law_title,
            law_domain_model=law_domain_model,
            contract_model=contract_model,
            model_version=model_version,
        )
        if imp["riskLevel"] == "HIGH":
            high_cnt += 1
        elif imp["riskLevel"] == "MEDIUM":
            med_cnt += 1
        results.append({
            "contractId": c.get("id") or f"CONTRACT-{idx + 1}",
            "contractTitle": c.get("title") or imp["contractType"],
            **imp,
        })
    results.sort(key=lambda x: (0 if x["riskLevel"] == "HIGH" else (1 if x["riskLevel"] == "MEDIUM" else 2), -x["similarityScore"]))
    return {
        "lawCode": law_code,
        "lawTitle": law_title,
        "scannedContracts": len(results),
        "highRiskCount": high_cnt,
        "mediumRiskCount": med_cnt,
        "impacts": results,
        "modelVersion": model_version,
    }
