"""Chatbox AI noi bo 100% tu huan luyen (Phuong an A) - chi ho tro du lieu & nghiep vu trong web LegalFlow."""

from __future__ import annotations

import re
from typing import Any

import numpy as np

from .chatbot_knowledge import CHAT_INTENT_LABELS, WEB_APP_GUIDE_KB
from .embeddings import encode_normalized
from .legal_knowledge import VN_LAW_KB
from .rules import clean_scraped_legal_text, normalize_text

OUT_OF_SCOPE_MSG = (
    "Xin lỗi, Trợ lý LegalFlow chỉ hỗ trợ hỏi đáp về hợp đồng, điều khoản, tuân thủ C01–C12, "
    "nghĩa vụ/thời hạn, văn bản pháp luật, cảnh báo/kê khai và hướng dẫn sử dụng ngay trong hệ thống LegalFlow."
)

DEFAULT_SUGGESTIONS: list[str] = [
    "Hợp đồng này có lỗi hay rủi ro gì nghiêm trọng nhất?",
    "Kiểm tra checklist C01–C12 xem rớt mục nào?",
    "Đề xuất sửa lại điều khoản phạt 20% giúp tôi",
    "Tôi muốn tải file PDF/DOCX lên kiểm tra thì vào đâu?",
]

# Tu khoa bao ve ranh gioi: tranh chan nham cau hoi LegalFlow va chan chac cau ngoai le ro rang
_IN_APP_HINT_RE = re.compile(
    r"(hợp\s*đồng|hđ\b|điều\s*\d+|điều\s*khoản|bên\s*[ab]\b|rủi\s*ro|vi\s*phạm|phạt\b|đặt\s*cọc|tiền\s*cọc|"
    r"giá\s*thuê|tiền\s*thuê|bằng\s*chữ|bằng\s*số|mâu\s*thuẫn|chênh\s*lệch|sai\s*sót|trần\s*phạt|bỏ\s*quyền|"
    r"bồi\s*thường|mặt\s*bằng|căn\s*hộ|dữ\s*liệu\s*(?:cá\s*nhân|khách\s*hàng|người\s*dùng)|"
    r"tuân\s*thủ|checklist|c0\d|c1[012]|nghĩa\s*vụ|thời\s*hạn|nghiệm\s*thu|thanh\s*toán|hóa\s*đơn|gtgt|vat|"
    r"tranh\s*chấp|tòa\s*án|viac|bảo\s*mật|sở\s*hữu\s*trí\s*tuệ|bất\s*khả\s*kháng|mst|mã\s*số\s*thuế|"
    r"luật|nghị\s*định|thông\s*tư|tờ\s*khai|kê\s*khai|bhxh|cảnh\s*báo|health\s*score|báo\s*cáo|"
    r"wf\d+|bản\s*nháp|phiên\s*bản|v1|v2|legalflow|api\s*key|tải\s*file|upload|pdf|ocr|menu|tab)",
    re.IGNORECASE,
)

_OFF_TOPIC_HINT_RE = re.compile(
    r"(thời\s*tiết|trời\s*mưa|trời\s*nắng|nấu\s*ăn|công\s*thức\s*(?:nấu|làm\s*bánh)|bún\s*bò|phở\s*bò|"
    r"bóng\s*đá|tỷ\s*số|bitcoin|crypto|chứng\s*khoán|giá\s*vàng|tích\s*phân|phương\s*trình|"
    r"code\s*(?:python|java|react|c\+\+|html)|chuyện\s*cười|tiếu\s*lâm|ăn\s*cơm\s*chưa|"
    r"laptop\s*gaming|du\s*lịch|đỉnh\s*núi|thủ\s*đô\s+của)",
    re.IGNORECASE,
)


def _match_web_guide(question: str, top_k: int = 2) -> list[dict[str, Any]]:
    q_emb = encode_normalized([normalize_text(question)], prefix="query: ")
    kb_texts = [f"{g['title']}. {g['guide']}" for g in WEB_APP_GUIDE_KB]
    kb_emb = encode_normalized(kb_texts, prefix="passage: ")
    sims = (q_emb @ kb_emb.T).ravel()
    q_toks = set(re.findall(r"\w+", question.lower()))
    ranked: list[tuple[float, int]] = []
    for idx, g in enumerate(WEB_APP_GUIDE_KB):
        g_toks = set(re.findall(r"\w+", (g["title"] + " " + g["guide"]).lower()))
        lex = (len(q_toks & g_toks) / len(q_toks | g_toks)) if (q_toks and g_toks) else 0.0
        ranked.append((float(sims[idx]) + 0.25 * lex, idx))
    ranked.sort(reverse=True)
    return [{**WEB_APP_GUIDE_KB[i], "score": round(s, 4)} for s, i in ranked[:top_k]]


def _find_best_clauses(question: str, clauses: list[dict[str, Any]]) -> list[dict[str, Any]]:
    if not clauses:
        return []
    m_num = re.search(r"điều\s+(\d+[a-z]?)", question, re.IGNORECASE)
    if m_num:
        target = f"điều {m_num.group(1).lower()}"
        exact = [c for c in clauses if c["label"].lower() == target]
        if exact:
            return exact[:1]

    q_emb = encode_normalized([normalize_text(question)], prefix="query: ")
    c_emb = encode_normalized([c["text"] for c in clauses], prefix="passage: ")
    sims = (q_emb @ c_emb.T).ravel()
    q_toks = set(re.findall(r"\w+", question.lower()))
    scored: list[tuple[float, int]] = []
    for idx, c in enumerate(clauses):
        c_toks = set(re.findall(r"\w+", c["text"].lower()))
        lex = (len(q_toks & c_toks) / len(q_toks | c_toks)) if (q_toks and c_toks) else 0.0
        scored.append((float(sims[idx]) + 0.25 * lex, idx))
    scored.sort(reverse=True)
    return [{**clauses[idx], "matchScore": round(s, 4)} for s, idx in scored[:2]]


def _lookup_builtin_law_ref(question: str, law_code: str = "") -> tuple[str, str]:
    """Tra cuu tom tat luat tham chieu trong VN_LAW_KB khi nguoi dung hoi cu the nhung kho chua nap van ban."""
    probe = f"{law_code} {question}".lower()
    if re.search(r"(13/2023|dữ\s*liệu\s*(?:cá\s*nhân|khách\s*hàng))", probe):
        item = next((x for x in VN_LAW_KB if x.get("code") == "CN-13"), None)
        if item:
            return (
                f"{item['legalBasis']}: {item['topic']}. {item['recommendation']}",
                "13/2023/NĐ-CP",
            )
    if re.search(r"(301|302|luật\s*thương\s*mại|trần\s*phạt\s*8%)", probe):
        item = next((x for x in VN_LAW_KB if x.get("code") == "LTM-2005-301"), None)
        if item:
            return (f"{item['legalBasis']}: {item['topic']}. {item['recommendation']}", "Luật Thương mại 2005")
    if re.search(r"(123/2020|125/2020|hóa\s*đơn\s*điện\s*tử|gtgt)", probe):
        item = next((x for x in VN_LAW_KB if x.get("code") == "TT-123"), None)
        if item:
            return (f"{item['legalBasis']}: {item['topic']}. {item['recommendation']}", "Nghị định 123/2020/NĐ-CP")
    if re.search(r"(45/2019|145/2020|bộ\s*luật\s*lao\s*động|bhxh)", probe):
        item = next((x for x in VN_LAW_KB if x.get("code") == "LD-145"), None)
        if item:
            return (f"{item['legalBasis']}: {item['topic']}. {item['recommendation']}", "Bộ luật Lao động 2019")
    return "", ""


def run_scoped_chatbot(
    message: str,
    *,
    engine: Any,
    intent_model: Any,
    contract_text: str = "",
    contract_title: str = "",
    law_text: str = "",
    law_code: str = "",
    law_title: str = "",
    contracts: list[dict[str, Any]] | None = None,
    alerts: list[dict[str, Any]] | None = None,
    declarations: list[dict[str, Any]] | None = None,
    current_page: str = "",
    model_version: str = "legalflow-ml-v5.2-chat",
) -> dict[str, Any]:
    """Phan loai y dinh nguoi dung va chi tra loi dua tren nghiep vu / du lieu ben trong web LegalFlow."""
    q = normalize_text(message)
    if len(q) < 2:
        raise ValueError("Tin nhắn hỏi đáp quá ngắn.")

    has_in_app_kw = bool(_IN_APP_HINT_RE.search(q))
    has_off_topic_kw = bool(_OFF_TOPIC_HINT_RE.search(q))

    # Du doan y dinh bang Model #8
    if has_off_topic_kw and not has_in_app_kw:
        intent = "OUT_OF_SCOPE"
        conf = 0.99
    elif intent_model is not None:
        probs = intent_model.predict_proba([q])[0]
        classes = [str(c) for c in intent_model.classes_]
        idx = int(probs.argmax())
        intent = classes[idx]
        conf = round(float(probs[idx]), 4)
        # Bao ve kep: neu khong co bat ky tu khoa LegalFlow nao va conf thap -> coi la ngoai pham vi
        if intent != "OUT_OF_SCOPE" and not has_in_app_kw and conf < 0.55:
            intent = "OUT_OF_SCOPE"
        # Neu co tu khoa LegalFlow nhung model doan nham OUT_OF_SCOPE -> dinh tuyen ve tac vu phu hop
        if intent == "OUT_OF_SCOPE" and has_in_app_kw:
            if re.search(r"(nghị\s*định|thông\s*tư|bộ\s*luật|văn\s*bản\s*pháp\s*luật)", q, re.I):
                intent = "LAW_PORTFOLIO"
            elif re.search(r"điều\s+\d+", q, re.I):
                intent = "CLAUSE_SEARCH"
            else:
                intent = "CONTRACT_RISK"
            conf = max(conf, 0.65)
        elif intent == "CONTRACT_SUMMARY" and re.search(
            r"(bằng\s*chữ.*bằng\s*số|bằng\s*số.*bằng\s*chữ|mâu\s*thuẫn|chênh\s*lệch|vượt\s*trần|bẫy\s*pháp\s*lý)",
            q,
            re.I,
        ):
            intent = "CONTRACT_RISK"
            conf = max(conf, 0.72)
    else:
        intent = "APP_GUIDE" if has_in_app_kw else "OUT_OF_SCOPE"
        conf = 0.6

    # Neu nguoi dung noi ro "điều N" va hoi xem noi dung -> uu tien CLAUSE_SEARCH (tru khi yeu cau sua)
    if intent != "OUT_OF_SCOPE" and re.search(r"(?:điều\s+\d+|nằm ở đâu|đoạn nào|nội dung gì)", q, re.I) and intent not in {"REWRITE_CLAUSE", "CONTRACT_RISK"}:
        if contract_text.strip() and not re.search(r"(sửa|viết lại|thay thế)", q, re.I):
            intent = "CLAUSE_SEARCH"

    if intent == "OUT_OF_SCOPE":
        return {
            "inScope": False,
            "intent": "OUT_OF_SCOPE",
            "intentLabelVi": CHAT_INTENT_LABELS["OUT_OF_SCOPE"],
            "confidence": conf,
            "reply": OUT_OF_SCOPE_MSG,
            "highlights": [],
            "citations": [],
            "recommendedPage": current_page or "contracts",
            "suggestions": DEFAULT_SUGGESTIONS,
            "modelVersion": model_version,
        }

    c_txt = (contract_text or "").strip()
    l_txt = (law_text or "").strip()
    c_list = list(contracts or [])
    a_list = list(alerts or [])
    d_list = list(declarations or [])

    if intent == "APP_GUIDE":
        guides = _match_web_guide(q, top_k=2)
        lines = [f"- **{g['title']}**: {g['guide']}" for g in guides]
        return {
            "inScope": True,
            "intent": intent,
            "intentLabelVi": CHAT_INTENT_LABELS[intent],
            "confidence": conf,
            "reply": "Hướng dẫn thao tác trên web LegalFlow cho nhu cầu của bạn:\n" + "\n".join(lines),
            "highlights": [g["title"] for g in guides],
            "citations": [{"source": g["page"], "text": g["guide"]} for g in guides],
            "recommendedPage": guides[0]["page"] if guides else "workflows",
            "suggestions": DEFAULT_SUGGESTIONS,
            "modelVersion": model_version,
        }

    if intent == "ALERTS_DECLARATIONS":
        parts: list[str] = []
        highlights: list[str] = []
        citations: list[dict[str, str]] = []
        if d_list:
            audit = engine.audit_mandatory_declarations(d_list)
            sm = audit["summary"]
            parts.append(
                f"**Hồ sơ kê khai bắt buộc (WF14):** Tổng `{sm['total']}` tờ khai · "
                f"Quá hạn: `{sm['overdueCount']}` · Sắp đến hạn: `{sm['dueSoonCount']}` · "
                f"Sẵn sàng nộp: `{sm['readyCount']}` · Thiếu `{sm['missingDocsTotal']}` tài liệu."
            )
            for item in audit["auditedDeclarations"][:3]:
                highlights.append(f"{item['declarationCode']}: {item['riskLevel']} — {item['preCheckNote']}")
                citations.append({"source": item["declarationCode"], "text": f"{item['title']} | {item['legalBasis']} | {item['priorityAction']}"})
                parts.append(f"- **{item['declarationCode']} · {item['title']}** (`{item['riskLevel']}`): {item['preCheckNote']}")
        if a_list or c_list:
            rep = engine.generate_portfolio_report(c_list or [{"id": "HD-1", "title": contract_title or "Hợp đồng hiện tại"}], a_list)
            st = rep["portfolioStats"]
            parts.append(
                f"**Cảnh báo & An toàn danh mục (WF12):** Health Score **`{st['healthScore']}/100`** ({st['healthStatus']}), "
                f"`{st['criticalCount']}` cảnh báo khẩn cấp, `{st['warningCount']}` cần lưu ý, `{st['resolvedCount']}/{st['totalAlerts']}` đã xử lý."
            )
            for al in rep.get("enrichedAlerts", [])[:3]:
                highlights.append(f"[{al['priority']}] {al['title']} ({al['legalBasis']})")
                parts.append(f"- **[{al['priority']}]** {al['title']} *({al['legalBasis']})*")
        if not parts:
            parts.append("Hiện chưa có dữ liệu cảnh báo hoặc tờ khai truyền kèm ngữ cảnh. Bạn hãy mở mục 'Cảnh báo & Báo cáo' hoặc 'Kê khai bắt buộc' trên web để nạp dữ liệu kiểm tra.")
        return {
            "inScope": True,
            "intent": intent,
            "intentLabelVi": CHAT_INTENT_LABELS[intent],
            "confidence": conf,
            "reply": "\n".join(parts),
            "highlights": highlights,
            "citations": citations,
            "recommendedPage": "declarations" if d_list else "reports",
            "suggestions": [
                "Tờ khai thuế GTGT còn thiếu tài liệu gì?",
                "Điểm Health Score danh mục hiện bao nhiêu?",
                "Tóm tắt hợp đồng đang mở",
            ],
            "modelVersion": model_version,
        }

    if intent == "LAW_PORTFOLIO":
        cleaned_law, _ = clean_scraped_legal_text(l_txt) if l_txt else ("", 0)
        effective_law_txt = cleaned_law if len(cleaned_law) >= 20 else l_txt
        resolved_law_code = law_code
        if len(effective_law_txt) < 20:
            kb_txt, kb_code = _lookup_builtin_law_ref(q, law_code)
            if kb_txt:
                effective_law_txt = kb_txt
                resolved_law_code = kb_code

        if len(effective_law_txt) < 20:
            return {
                "inScope": True,
                "intent": intent,
                "intentLabelVi": CHAT_INTENT_LABELS[intent],
                "confidence": conf,
                "reply": "Chưa có văn bản pháp luật nào phù hợp trong kho hoặc ngữ cảnh. Bạn hãy mở văn bản tại mục 'Theo dõi luật' (hoặc nêu rõ số hiệu như 13/2023/NĐ-CP) rồi hỏi lại nhé.",
                "highlights": [],
                "citations": [],
                "recommendedPage": "laws",
                "suggestions": DEFAULT_SUGGESTIONS,
                "modelVersion": model_version,
            }
        # Kiem tra tac dong / vi pham / tuan thu giua hop dong va van ban luat (chay WF09)
        asks_portfolio = bool(re.search(r"(danh\s*mục|hợp\s*đồng\s*nào|tất\s*cả\s*hợp\s*đồng|toàn\s*bộ\s*hợp\s*đồng)", q, re.I))
        has_inline_clause = bool(re.search(r"(hợp\s*đồng\s*(?:cam\s*kết|ghi|quy\s*định|nêu)|không\s*(?:thu\s*thập|lưu|xuất))", q, re.I))
        is_impact_query = bool(re.search(
            r"(tác\s*động|ảnh\s*hưởng|xung\s*đột|quét|vướng|khớp|vi\s*phạm|tuân\s*thủ|phù\s*hợp|đối\s*chiếu|trái\s*(?:luật|nghị\s*định|quy\s*định)|dữ\s*liệu\s*(?:cá\s*nhân|khách\s*hàng))",
            q,
            re.I,
        ))
        if (c_list or len(c_txt) >= 20 or has_inline_clause) and is_impact_query:
            if not asks_portfolio and len(c_txt) >= 20:
                scan_targets = [{"id": "CURRENT", "title": contract_title or "Hợp đồng đang mở", "content": c_txt}]
            elif not asks_portfolio and has_inline_clause:
                scan_targets = [{"id": "INLINE", "title": contract_title or "Nội dung điều khoản trong câu hỏi", "content": q}]
            else:
                scan_targets = c_list or [{"id": "CURRENT", "title": contract_title or "Hợp đồng đang mở", "content": c_txt}]
            scan = engine.scan_law_portfolio(
                effective_law_txt,
                scan_targets,
                law_code=resolved_law_code,
                law_title=law_title,
            )
            top = scan["impacts"][0] if scan["impacts"] else None
            lines = [
                f"- **{imp['contractTitle']}**: Mức `{imp['riskLevel']}` (khớp {round(imp['similarityScore']*100)}%) — {imp['reason']}"
                for imp in scan["impacts"][:4]
            ]
            return {
                "inScope": True,
                "intent": intent,
                "intentLabelVi": CHAT_INTENT_LABELS[intent],
                "confidence": conf,
                "reply": f"Đã đối chiếu **{resolved_law_code or law_title or 'văn bản pháp luật'}** trên **{scan['scannedContracts']}** hợp đồng (Cao: `{scan['highRiskCount']}`, Trung bình: `{scan['mediumRiskCount']}`):\n" + "\n".join(lines),
                "highlights": [top["actionRequired"]] if top else [],
                "citations": [{"source": imp["contractTitle"], "text": imp["matchedClause"]} for imp in scan["impacts"][:3]],
                "recommendedPage": "laws",
                "suggestions": ["Tóm tắt luật này gồm những điểm nào?", "Hợp đồng này có lỗi gì nghiêm trọng nhất?"],
                "modelVersion": model_version,
            }
        law_sum = engine.summarize_law(effective_law_txt, law_title=law_title, law_code=resolved_law_code)
        pts = [f"- **{kc['clause']}**: {kc['change']}" for kc in law_sum["keyChanges"][:4]]
        return {
            "inScope": True,
            "intent": intent,
            "intentLabelVi": CHAT_INTENT_LABELS[intent],
            "confidence": conf,
            "reply": f"**Lĩnh vực: {law_sum['field']}** ({round(law_sum['fieldConfidence']*100)}%). {law_sum['summary']}\n" + "\n".join(pts),
            "highlights": [kc["clause"] for kc in law_sum["keyChanges"][:4]],
            "citations": [{"source": kc["clause"], "text": kc["citation"]} for kc in law_sum["keyChanges"][:3]],
            "recommendedPage": "laws",
            "suggestions": ["Luật này tác động tới hợp đồng nào?", "Kiểm tra rủi ro hợp đồng đang mở"],
            "modelVersion": model_version,
        }

    # Cac intent thao tac tren hop dong can co contract_text
    if len(c_txt) < 15:
        if intent == "REWRITE_CLAUSE" and len(q) >= 20:
            rw = engine.draft_assist(mode="rewrite", risky_clause=q)
            return {
                "inScope": True,
                "intent": intent,
                "intentLabelVi": CHAT_INTENT_LABELS[intent],
                "confidence": conf,
                "reply": f"**Vấn đề pháp lý ({rw['detectedCategory']}):** {rw['legalIssue']}\n**Đề xuất viết lại chuẩn pháp lý:** {rw['safeRewriteClause']}",
                "highlights": [rw["detectedCategory"]],
                "citations": [{"source": "Bản sửa đổi đề xuất", "text": rw["safeRewriteClause"]}],
                "recommendedPage": "studio",
                "suggestions": DEFAULT_SUGGESTIONS,
                "modelVersion": model_version,
            }
        return {
            "inScope": True,
            "intent": intent,
            "intentLabelVi": CHAT_INTENT_LABELS[intent],
            "confidence": conf,
            "reply": "Hiện chưa có nội dung hợp đồng nào được nạp vào ngữ cảnh chat. Hãy mở một hợp đồng trên web (hoặc nạp file TXT/DOCX/PDF/ảnh scan bên cạnh) rồi hỏi lại nhé.",
            "highlights": [],
            "citations": [],
            "recommendedPage": "contracts",
            "suggestions": ["Tôi muốn tải file PDF/DOCX lên kiểm tra thì vào đâu?", "Hiện có cảnh báo khẩn cấp nào?"],
            "modelVersion": model_version,
        }

    if intent == "CONTRACT_RISK":
        risk = engine.analyze_risks(c_txt)
        top_issues = risk["issues"][:5]
        bullets = [
            f"- **[{it['severity'].upper()} · Dòng {it['line']}]** {it['message']} *(Đề xuất: {it['recommendation']})*"
            for it in top_issues
        ] or ["- Không phát hiện lỗi rủi ro nghiêm trọng trong văn bản hiện tại."]
        return {
            "inScope": True,
            "intent": intent,
            "intentLabelVi": CHAT_INTENT_LABELS[intent],
            "confidence": conf,
            "reply": (
                f"**Đánh giá rủi ro ({contract_title or 'Hợp đồng hiện tại'}):** Mức tổng thể **`{risk['overallRisk']}`**, "
                f"phát hiện **`{risk['issueCount']}` vấn đề** ({risk['summary']['high']} cao, {risk['summary']['medium']} trung bình):\n"
                + "\n".join(bullets)
            ),
            "highlights": [f"Dòng {it['line']}: {it.get('rule_code') or it.get('risk_label')}" for it in top_issues],
            "citations": [{"source": f"Dòng {it['line']}", "text": it["evidence"]} for it in top_issues if it.get("evidence")],
            "recommendedPage": "contracts",
            "suggestions": ["Đề xuất sửa lại điều khoản lỗi giúp tôi", "Kiểm tra checklist C01–C12", "Tóm tắt hợp đồng này"],
            "modelVersion": model_version,
        }

    if intent == "CLAUSE_SEARCH":
        parsed = engine.parse_clauses(c_txt)
        matches = _find_best_clauses(q, parsed["clauses"])
        if not matches:
            return {
                "inScope": True,
                "intent": intent,
                "intentLabelVi": CHAT_INTENT_LABELS[intent],
                "confidence": conf,
                "reply": "Văn bản hiện tại chưa tách được điều khoản dạng 'Điều 1..N'. Bạn có thể hỏi 'Tóm tắt hợp đồng' hoặc 'Kiểm tra rủi ro toàn văn'.",
                "highlights": [],
                "citations": [],
                "recommendedPage": "contracts",
                "suggestions": ["Kiểm tra rủi ro hợp đồng này", "Tóm tắt nội dung chính hợp đồng"],
                "modelVersion": model_version,
            }
        best = matches[0]
        risk_txt = f"Cảnh báo rủi ro `{best['riskHint']}` ({round(best['riskConfidence']*100)}%)" if best["riskHint"] != "safe_standard" else "Chưa thấy dấu hiệu rủi ro nghiêm trọng"
        return {
            "inScope": True,
            "intent": intent,
            "intentLabelVi": CHAT_INTENT_LABELS[intent],
            "confidence": conf,
            "reply": (
                f"Tìm thấy **{best['label']} · {best['title']}** (Dòng {best['startLine']}–{best['endLine']}, nhóm `{best['sectionNameVi']}` — {risk_txt}):\n"
                f"> {best['text']}"
            ),
            "highlights": [f"{best['label']} (Dòng {best['startLine']}–{best['endLine']})", best["sectionNameVi"]],
            "citations": [{"source": f"{best['label']} (Dòng {best['startLine']}–{best['endLine']})", "text": best["text"]}],
            "recommendedPage": "contracts",
            "suggestions": [f"Đề xuất sửa {best['label']} cho an toàn", "Hợp đồng này còn lỗi gì khác không?"],
            "modelVersion": model_version,
        }

    if intent == "CONTRACT_SUMMARY":
        sm = engine.summarize_contract(c_txt, title=contract_title)
        missing_str = "; ".join(sm["missingInformation"]) if sm["missingInformation"] else "Chưa ghi nhận thiếu thông tin định danh chính."
        return {
            "inScope": True,
            "intent": intent,
            "intentLabelVi": CHAT_INTENT_LABELS[intent],
            "confidence": conf,
            "reply": (
                f"**{sm['classification']}** (Rủi ro: **`{sm['riskLevel']}`**)\n"
                f"- **Các bên:** {sm['parties']}\n"
                f"- **Giá trị & Thanh toán:** {sm['valuePayment']}\n"
                f"- **Thời hạn:** {sm['durationTermination']}\n"
                f"- **Thông tin còn thiếu:** {missing_str}"
            ),
            "highlights": [sm["classification"], f"Rủi ro: {sm['riskLevel']}", sm["valuePayment"]],
            "citations": [{"source": "Tóm tắt trích xuất", "text": sm["summary"]}],
            "recommendedPage": "studio",
            "suggestions": ["Kiểm tra checklist C01–C12", "Liệt kê nghĩa vụ và hạn thanh toán"],
            "modelVersion": model_version,
        }

    if intent == "CONTRACT_COMPLIANCE":
        comp = engine.check_compliance(c_txt)
        fails = [f"- **{c['criteriaId']} ({c['title']}) — {c['status'].upper()}:** {c['evidence']}" for c in comp["checks"] if c["status"] != "pass"]
        return {
            "inScope": True,
            "intent": intent,
            "intentLabelVi": CHAT_INTENT_LABELS[intent],
            "confidence": conf,
            "reply": (
                f"**Điểm tuân thủ: `{comp['score']}/100`** — {comp['statusText']} "
                f"(Đạt: {comp['summaryCounts']['pass']}, Lưu ý: {comp['summaryCounts']['warning']}, Không đạt: {comp['summaryCounts']['fail']}):\n"
                + ("\n".join(fails) if fails else "- Toàn bộ 12 tiêu chí C01–C12 đều đạt.")
            ),
            "highlights": [f"{c['criteriaId']}: {c['status'].upper()}" for c in comp["checks"] if c["status"] != "pass"],
            "citations": [{"source": c["criteriaId"], "text": c["evidence"]} for c in comp["checks"] if c["status"] == "fail"],
            "recommendedPage": "compliance",
            "suggestions": ["Đề xuất sửa điều khoản bị lỗi giúp tôi", "Liệt kê nghĩa vụ trong hợp đồng"],
            "modelVersion": model_version,
        }

    if intent == "CONTRACT_OBLIGATIONS":
        obls = engine.extract_obligations(c_txt)
        rows = [
            f"- **[Dòng {o['line']} · {o['groupVi']} · {o['responsibleParty']}]** {o['text']}"
            + (f" *(Hạn: {', '.join(o['deadlines'])})*" if o["deadlines"] else "")
            for o in obls["obligations"][:6]
        ] or ["- Chưa bóc tách được nghĩa vụ cụ thể."]
        return {
            "inScope": True,
            "intent": intent,
            "intentLabelVi": CHAT_INTENT_LABELS[intent],
            "confidence": conf,
            "reply": f"Đã trích xuất **{obls['obligationCount']} nghĩa vụ & mốc thời hạn** từ hợp đồng:\n" + "\n".join(rows),
            "highlights": [f"Dòng {o['line']}: {o['groupVi']}" for o in obls["obligations"][:4]],
            "citations": [{"source": f"Dòng {o['line']}", "text": o["text"]} for o in obls["obligations"][:4]],
            "recommendedPage": "deadlines",
            "suggestions": ["Kiểm tra rủi ro hợp đồng này", "Kiểm tra checklist C01–C12"],
            "modelVersion": model_version,
        }

    # REWRITE_CLAUSE voi contract_text dang mo
    parsed = engine.parse_clauses(c_txt)
    risky_matches = _find_best_clauses(q, parsed["clauses"])
    target_clause = ""
    if risky_matches and re.search(r"điều\s+\d+", q, re.I):
        target_clause = risky_matches[0]["text"]
    else:
        risk = engine.analyze_risks(c_txt)
        high_first = next((i for i in risk["issues"] if i.get("severity") == "high" and i.get("evidence")), None)
        target_clause = high_first["evidence"] if high_first else (risky_matches[0]["text"] if risky_matches else q)

    rw = engine.draft_assist(mode="rewrite", risky_clause=target_clause)
    return {
        "inScope": True,
        "intent": intent,
        "intentLabelVi": CHAT_INTENT_LABELS[intent],
        "confidence": conf,
        "reply": (
            f"**Điều khoản gốc phát hiện lỗi ({rw['detectedCategory']}):**\n> {rw['originalClause']}\n"
            f"**Vấn đề pháp lý:** {rw['legalIssue']}\n"
            f"**Đề xuất viết lại chuẩn pháp lý:** {rw['safeRewriteClause']}"
        ),
        "highlights": [rw["detectedCategory"], rw["legalIssue"]],
        "citations": [{"source": "Bản sửa đổi an toàn", "text": rw["safeRewriteClause"]}],
        "recommendedPage": "studio",
        "suggestions": ["Hợp đồng này còn lỗi nào khác không?", "Kiểm tra điểm tuân thủ C01–C12"],
        "modelVersion": model_version,
    }
