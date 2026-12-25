"""Kiem thu toan dien Tang 1 Rules, Tang 2 ML Training, API Key Auth va Web UI."""

from __future__ import annotations

import io
import json
from pathlib import Path

import docx
from fastapi.testclient import TestClient

import app.main as main_mod
from app.main import create_app
from app.rules import check_line_rules, extract_numeric_vnd_amounts, parse_vietnamese_money_words
from app.train import MODELS_DIR, train_all_models

TEST_ADMIN_TOKEN = "lf-test-admin-secret-2026"
ADMIN_HEADERS = {"X-Admin-Key": TEST_ADMIN_TOKEN}


def test_vietnamese_money_parser_and_rules():
    assert parse_vietnamese_money_words("Mười lăm triệu đồng") == 15_000_000
    assert parse_vietnamese_money_words("Mười hai triệu đồng") == 12_000_000
    assert parse_vietnamese_money_words("Hai nghìn tỷ đồng") == 2_000_000_000_000
    assert parse_vietnamese_money_words("Một nghìn năm trăm triệu đồng") == 1_500_000_000
    assert parse_vietnamese_money_words("Hai tỷ rưỡi") == 2_500_000_000

    mismatch = check_line_rules(5, "Giá thuê là 15.000.000 VNĐ/tháng (bằng chữ: Mười hai triệu đồng mỗi tháng).")
    assert any(i.get("rule_code") == "R01_AMOUNT_MISMATCH" for i in mismatch)

    matched = check_line_rules(5, "Giá thuê là 15.000.000 VNĐ/tháng (bằng chữ: Mười lăm triệu đồng).")
    assert not any(i.get("rule_code") == "R01_AMOUNT_MISMATCH" for i in matched)

    penalty = check_line_rules(8, "Bên B chịu mức phạt vi phạm 20% tổng giá trị hợp đồng.")
    assert any(i.get("rule_code") == "R02_PENALTY_OVER_8_PCT" for i in penalty)

    fx_bad = check_line_rules(9, "Tổng giá trị hợp đồng là 5.000 USD thanh toán trực tiếp.")
    assert any(i.get("rule_code") == "R03_FOREIGN_CURRENCY" for i in fx_bad)

    fx_ok = check_line_rules(9, "Chỉ thanh toán bằng VNĐ, tuyệt đối không thanh toán bằng USD hay ngoại tệ.")
    assert not any(i.get("rule_code") == "R03_FOREIGN_CURRENCY" for i in fx_ok)


def test_models_trained_and_metrics_healthy():
    if not (MODELS_DIR / "metrics.json").exists():
        metrics = train_all_models(rebuild_base_dataset=True)
    else:
        metrics = json.loads((MODELS_DIR / "metrics.json").read_text(encoding="utf-8"))

    for key in (
        "contract_classifier",
        "clause_risk_classifier",
        "clause_section_classifier",
        "obligation_classifier",
        "law_domain_classifier",
        "compliance_criterion_classifier",
        "party_role_classifier",
        "chatbot_intent_classifier",
    ):
        m = metrics["tasks"][key]
        assert m["total_unique_samples"] >= 100
        assert m["accuracy"] >= 0.85, f"{key} accuracy too low: {m['accuracy']}"
        assert m["f1_macro"] >= 0.85, f"{key} f1_macro too low: {m['f1_macro']}"
        assert m["golden_accuracy"] >= 0.85, f"{key} golden_accuracy too low: {m['golden_accuracy']}"
        assert m["golden_f1_macro"] >= 0.80, f"{key} golden_f1_macro too low: {m['golden_f1_macro']}"
        assert set(m["ab_comparison"].keys()) >= {"tfidf", "e5_onnx", "hybrid_tfidf_e5"}
        assert "labels" in m["confusion_matrix"] and "matrix" in m["confusion_matrix"]


def test_api_key_lifecycle_and_ml_endpoints(tmp_path: Path):
    test_db = tmp_path / "test_gateway.db"
    app = create_app(db_path=test_db, models_dir=MODELS_DIR, admin_token=TEST_ADMIN_TOKEN)
    client = TestClient(app)

    # 1. Web UI & Health
    assert client.get("/").status_code == 200
    h = client.get("/health")
    assert h.status_code == 200
    assert h.json()["modelsReady"] is True

    # 1b. BUG-21: All /admin/* endpoints must reject missing (401) or wrong (403) admin token
    assert client.get("/admin/metrics").status_code == 401
    assert client.get("/admin/keys").status_code == 401
    assert client.post("/admin/keys", json={"name": "Hack"}).status_code == 401
    assert client.post("/admin/retrain").status_code == 401
    assert client.get("/admin/metrics", headers={"X-Admin-Key": "wrong-token"}).status_code == 403

    # 2. Missing / Invalid key rejected
    assert client.post("/v1/contracts/classify", json={"text": "Hợp đồng thuê văn phòng dài hạn tại Hà Nội."}).status_code == 401
    assert client.post(
        "/v1/contracts/classify",
        headers={"Authorization": "Bearer lf_ai_invalid_key"},
        json={"text": "Hợp đồng thuê văn phòng dài hạn tại Hà Nội."},
    ).status_code == 401

    # 3. Create API key via authenticated admin endpoint
    created = client.post("/admin/keys", headers=ADMIN_HEADERS, json={"name": "Test Key", "rate_limit_per_min": 30}).json()["key"]
    raw_key = created["raw_key"]
    assert raw_key.startswith("lf_ai_")
    headers = {"Authorization": f"Bearer {raw_key}"}

    # 4. Unseen contract classification
    unseen_rental = (
        "Văn bản thỏa thuận cho thuê mặt bằng cửa hàng tại quận Đống Đa. "
        "Tiền thuê mỗi tháng 18 triệu VNĐ, đặt cọc trước hai tháng tiền nhà và bàn giao chìa khóa vào đầu tháng tới."
    )
    r_cls = client.post("/v1/contracts/classify", headers=headers, json={"text": unseen_rental})
    assert r_cls.status_code == 200
    assert r_cls.json()["data"]["contractType"] == "RENTAL"

    # 5. Risk analysis catches both Rule + ML traps on unseen phrasing
    unseen_risk = (
        "Giá thuê văn phòng là 20.000.000 VNĐ/tháng (bằng chữ: Mười tám triệu đồng).\n"
        "Chủ nhà có quyền vào kiểm tra phòng trọ lúc nửa đêm mà không báo trước.\n"
        "Mọi mâu thuẫn tự xử lý, bên thuê bỏ quyền khởi kiện ra Tòa án."
    )
    r_risk = client.post("/v1/contracts/analyze-risk", headers=headers, json={"text": unseen_risk})
    assert r_risk.status_code == 200
    risk_data = r_risk.json()["data"]
    assert risk_data["overallRisk"] == "HIGH"
    sources = {i["source"] for i in risk_data["issues"]}
    assert "rule_engine" in sources
    assert "ml_model" in sources

    # 6. Obligations & Summarize & OpenAI-compatible chat endpoint
    r_obl = client.post(
        "/v1/contracts/obligations",
        headers=headers,
        json={"text": "Bên A bàn giao toàn bộ phần mềm vào ngày 20/08/2026 và bảo hành lỗi miễn phí 12 tháng."},
    )
    assert r_obl.status_code == 200
    assert r_obl.json()["data"]["obligationCount"] >= 1

    r_sum = client.post("/v1/contracts/summarize", headers=headers, json={"text": unseen_risk})
    assert r_sum.status_code == 200
    assert r_sum.json()["data"]["riskLevel"] == "HIGH"

    r_chat = client.post(
        "/v1/chat/completions",
        headers=headers,
        json={
            "messages": [
                {"role": "system", "content": "Phân tích rủi ro hợp đồng"},
                {"role": "user", "content": unseen_risk},
            ]
        },
    )
    assert r_chat.status_code == 200
    assert "issues" in r_chat.json()["choices"][0]["message"]["content"]

    # 7. Logs recorded
    logs = client.get("/admin/logs?limit=10", headers=ADMIN_HEADERS).json()["logs"]
    assert len(logs) >= 5

    # 8. Revoke key -> 403
    client.patch(f"/admin/keys/{created['id']}", headers=ADMIN_HEADERS, json={"is_active": False})
    r_revoked = client.post("/v1/contracts/classify", headers=headers, json={"text": unseen_rental})
    assert r_revoked.status_code == 403


def test_rules_v2_abbreviations_and_dates():
    assert parse_vietnamese_money_words("Mười lăm triệu rưỡi đồng") == 15_500_000
    assert extract_numeric_vnd_amounts("Tiền thuê 15tr/tháng và đặt cọc 30 trđ.") == [15_000_000, 30_000_000]

    r01_abbr = check_line_rules(2, "Tiền thuê hàng tháng là 15tr/tháng (bằng chữ: Mười hai triệu đồng).")
    assert any(i.get("rule_code") == "R01_AMOUNT_MISMATCH" for i in r01_abbr)

    r01_ruoi_ok = check_line_rules(3, "Phí dịch vụ trọn gói 15.500.000 VNĐ (bằng chữ: Mười lăm triệu rưỡi đồng).")
    assert not any(i.get("rule_code") == "R01_AMOUNT_MISMATCH" for i in r01_ruoi_ok)

    r06_bad = check_line_rules(4, "Bên A được đơn phương chấm dứt hợp đồng chỉ cần báo trước 24 giờ.")
    assert any(i.get("rule_code") == "R06_SHORT_NOTICE_PERIOD" for i in r06_bad)

    r06_safe = check_line_rules(5, "Bên B phải cử kỹ thuật viên sửa chữa khẩn sự cố điện nước trong 24 giờ.")
    assert not any(i.get("rule_code") == "R06_SHORT_NOTICE_PERIOD" for i in r06_safe)

    r07_bad = check_line_rules(6, "Hợp đồng có thời hạn 12 tháng, tính từ ngày 01/01/2026 đến ngày 01/06/2026.")
    assert any(i.get("rule_code") == "R07_DURATION_DATE_MISMATCH" for i in r07_bad)

    r07_ok = check_line_rules(7, "Hợp đồng có thời hạn 12 tháng, tính từ ngày 01/01/2026 đến ngày 31/12/2026.")
    assert not any(i.get("rule_code") == "R07_DURATION_DATE_MISMATCH" for i in r07_ok)


def test_v2_studio_upload_draft_and_batch(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(main_mod, "DATA_DIR", tmp_path)
    app = create_app(db_path=tmp_path / "studio_test.db", models_dir=MODELS_DIR, admin_token=TEST_ADMIN_TOKEN)
    client = TestClient(app)

    # 1. Admin metrics exposes A/B comparison, confusion matrix & golden benchmark
    m_res = client.get("/admin/metrics", headers=ADMIN_HEADERS)
    assert m_res.status_code == 200
    m_body = m_res.json()
    assert m_body["ready"] is True
    assert "safe_standard" in m_body["labels"]["clauses"]

    # 2. Extract lines from an uploaded .docx file
    doc = docx.Document()
    doc.add_paragraph("Bên B thanh toán tiền thuê 18.000.000 VNĐ trước ngày 05 hàng tháng qua chuyển khoản.")
    doc.add_paragraph("Chủ nhà có quyền vào kiểm tra phòng bất cứ lúc nào mà không cần thông báo trước.")
    buf = io.BytesIO()
    doc.save(buf)
    buf.seek(0)

    up_docx = client.post(
        "/admin/upload-extract",
        headers=ADMIN_HEADERS,
        files={
            "file": (
                "hop_dong_test.docx",
                buf.getvalue(),
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            )
        },
    )
    assert up_docx.status_code == 200
    up_data = up_docx.json()
    assert up_data["ok"] is True
    assert up_data["lineCount"] == 2

    # Also validate .txt extraction & unsupported extension guard
    up_txt = client.post(
        "/admin/upload-extract",
        headers=ADMIN_HEADERS,
        files={"file": ("sample.txt", "Điều khoản 1: Thanh toán đúng hạn.".encode("utf-8"), "text/plain")},
    )
    assert up_txt.status_code == 200
    assert up_txt.json()["lineCount"] == 1

    up_bad = client.post(
        "/admin/upload-extract",
        headers=ADMIN_HEADERS,
        files={"file": ("bad.exe", b"MZ", "application/octet-stream")},
    )
    assert up_bad.status_code == 400

    # 3. AI pre-labels extracted lines for Human-in-the-loop review
    draft_res = client.post("/admin/dataset/draft-label", headers=ADMIN_HEADERS, json={"task": "clauses", "text": up_data["text"]})
    assert draft_res.status_code == 200
    draft_items = draft_res.json()["items"]
    assert len(draft_items) == 2
    assert all("predicted_label" in d and "confidence" in d for d in draft_items)

    # 4. Batch save approved labels into isolated tmp_path/custom_samples.json
    batch_res = client.post(
        "/admin/dataset/batch",
        headers=ADMIN_HEADERS,
        json={
            "task": "clauses",
            "items": [
                {"text": draft_items[0]["text"], "label": "safe_standard"},
                {"text": draft_items[1]["text"], "label": draft_items[1]["predicted_label"]},
                {"text": draft_items[0]["text"], "label": "safe_standard"},  # duplicate ignored
                {"text": "short", "label": "safe_standard"},  # < 8 chars ignored
                {"text": "Câu dài nhưng nhãn không hợp lệ.", "label": "nonexistent_label"},
            ],
        },
    )
    assert batch_res.status_code == 200
    assert batch_res.json()["added"] == 2
    assert batch_res.json()["customCounts"]["clauses"] == 2
    assert (tmp_path / "custom_samples.json").exists()

    # Admin metrics reflects customCounts from monkeypatched DATA_DIR
    m_after = client.get("/admin/metrics", headers=ADMIN_HEADERS).json()
    assert m_after["customCounts"]["clauses"] == 2


def test_v3_all_legalflow_ai_workflows(tmp_path: Path):
    app = create_app(db_path=tmp_path / "v3_gateway.db", models_dir=MODELS_DIR, admin_token=TEST_ADMIN_TOKEN)
    client = TestClient(app)

    created = client.post("/admin/keys", headers=ADMIN_HEADERS, json={"name": "Full Workflow Key", "rate_limit_per_min": 100}).json()["key"]
    headers = {"Authorization": f"Bearer {created['raw_key']}"}

    sample_data = client.get("/admin/sample-contract", headers=ADMIN_HEADERS).json()
    sample_v1 = sample_data["text"]
    sample_v2 = sample_data["sampleV2"]
    sample_law = sample_data["sampleLaw"]

    # 1. R04 per-party entity ID check + WF05 rich summarize fields
    r_risk = client.post("/v1/contracts/analyze-risk", headers=headers, json={"text": sample_v1})
    assert r_risk.status_code == 200
    assert any(i.get("rule_code") == "R04_MISSING_ENTITY_ID" and i["line"] == 3 for i in r_risk.json()["data"]["issues"])

    r_sum = client.post("/v1/contracts/summarize", headers=headers, json={"text": sample_v1, "title": "HĐ Mẫu"})
    assert r_sum.status_code == 200
    s_data = r_sum.json()["data"]
    assert all(k in s_data for k in ("parties", "purpose", "valuePayment", "durationTermination", "missingInformation"))
    assert len(s_data["missingInformation"]) >= 1

    # 2. WF11 obligations + party_role_classifier (internal vs partner)
    obl_text = (
        "Bên A chuyển khoản thanh toán 50.000.000 VNĐ cho Bên B trước ngày 15/10/2026.\n"
        "Bên B chịu trách nhiệm bảo hành phần mềm miễn phí 12 tháng kể từ ngày nghiệm thu."
    )
    r_obl = client.post("/v1/contracts/obligations", headers=headers, json={"text": obl_text, "our_side": "A"})
    assert r_obl.status_code == 200
    obls = r_obl.json()["data"]["obligations"]
    assert len(obls) == 2
    assert obls[0]["responsibleParty"] == "internal"
    assert obls[1]["responsibleParty"] == "partner"

    # 3. WF06 compare versions (V1 vs V2 semantic diff)
    r_cmp = client.post(
        "/v1/contracts/compare",
        headers=headers,
        json={"content_v1": sample_v2, "content_v2": sample_v1},
    )
    assert r_cmp.status_code == 200
    cmp_data = r_cmp.json()["data"]
    assert cmp_data["riskImpact"] == "HIGH"
    assert len(cmp_data["modifiedClauses"]) >= 2

    # 4. WF10 compliance 12 criteria C01-C12 (C07 & C12 must fail on bad sample_v1)
    r_chk = client.post("/v1/contracts/compliance-check", headers=headers, json={"text": sample_v1})
    assert r_chk.status_code == 200
    chk_data = r_chk.json()["data"]
    assert len(chk_data["checks"]) == 12
    by_id = {c["criteriaId"]: c for c in chk_data["checks"]}
    assert by_id["C07"]["status"] == "fail"
    assert by_id["C12"]["status"] == "fail"
    assert chk_data["score"] < 80

    # 5. WF07/WF08 law summarize + domain classification + verbatim citation check
    r_law = client.post(
        "/v1/laws/summarize",
        headers=headers,
        json={"text": sample_law, "law_code": "13/2023/NĐ-CP", "law_title": "Nghị định Bảo vệ Dữ liệu Cá nhân"},
    )
    assert r_law.status_code == 200
    law_data = r_law.json()["data"]
    assert law_data["fieldCode"] == "CONG_NGHE_DU_LIEU"
    assert len(law_data["keyChanges"]) >= 2
    for kc in law_data["keyChanges"]:
        assert kc["citation"] in sample_law

    # 6. WF09 law impact on contract handling personal data without NĐ 13 safeguard
    personal_data_contract = (
        "HỢP ĐỒNG DỊCH VỤ PHẦN MỀM\n"
        "Bên A thuê Bên B vận hành hệ thống lưu trữ dữ liệu cá nhân, số điện thoại và email khách hàng.\n"
        "Mọi chi phí thanh toán bằng VNĐ chia 2 đợt."
    )
    r_imp = client.post(
        "/v1/laws/analyze-impact",
        headers=headers,
        json={"law_text": sample_law, "contract_text": personal_data_contract, "law_code": "13/2023/NĐ-CP"},
    )
    assert r_imp.status_code == 200
    imp_data = r_imp.json()["data"]
    assert imp_data["conflictFound"] is True
    assert imp_data["riskLevel"] == "HIGH"
    assert "dữ liệu cá nhân" in imp_data["matchedClause"].lower()

    # 7. WF12 & WF14 alert / declaration legal advisor
    r_adv = client.post(
        "/v1/compliance/advise",
        headers=headers,
        json={
            "items": [
                {
                    "id": "DEC-2026-T11-GTGT",
                    "title": "Tờ khai Thuế GTGT Mẫu 01/GTGT Tháng 11/2026",
                    "category": "tax",
                    "daysRemaining": -2,
                    "missingDocs": ["File XML từ HTKK"],
                }
            ]
        },
    )
    assert r_adv.status_code == 200
    adv_data = r_adv.json()["data"]
    assert adv_data["urgentCount"] == 1
    assert adv_data["items"][0]["priority"] == "CRITICAL"
    assert "Thuế" in adv_data["items"][0]["legalBasis"] or "123" in adv_data["items"][0]["legalBasis"]
    assert len(adv_data["actionPlan30Days"]) == 1


def test_v4_rules_workflow_endpoints_and_benchmark(tmp_path: Path):
    from app.golden_eval import run_workflow_benchmark

    app = create_app(db_path=tmp_path / "v4_gateway.db", models_dir=MODELS_DIR, admin_token=TEST_ADMIN_TOKEN)
    client = TestClient(app)

    created = client.post("/admin/keys", headers=ADMIN_HEADERS, json={"name": "v4 Benchmark Key", "rate_limit_per_min": 100}).json()["key"]
    headers = {"Authorization": f"Bearer {created['raw_key']}"}

    # 1. Cross-clause contradiction R10 + Waive court rights R08 + One-sided deposit forfeit R09
    bad_v4_text = (
        "BÊN A: Công ty TNHH Alpha\nĐịa chỉ: Hà Nội\nMã số thuế: 0108889991\n"
        "BÊN B: Công ty Cổ phần Beta\nĐịa chỉ: TP.HCM\nĐại diện: Bà B\n"
        "Điều 1: Tổng giá trị hợp đồng là 10.000.000 VNĐ.\n"
        "Điều 2: Tổng giá trị hợp đồng là 12.000.000 VNĐ.\n"
        "Điều 3: Nếu Bên A tự ý đòi lại mặt bằng trước hạn thì vẫn giữ toàn bộ tiền đặt cọc.\n"
        "Điều 4: Bên B cam kết từ bỏ quyền khởi kiện tại Tòa án nhân dân."
    )
    r_risk = client.post("/v1/contracts/analyze-risk", headers=headers, json={"text": bad_v4_text})
    assert r_risk.status_code == 200
    codes = {i.get("rule_code") for i in r_risk.json()["data"]["issues"]}
    assert {"R04_MISSING_ENTITY_ID", "R08_WAIVE_COURT_RIGHTS", "R09_ONE_SIDED_DEPOSIT_FORFEIT", "R10_CROSS_CLAUSE_CONTRADICTION"}.issubset(codes)

    # 2. WF12 Executive Portfolio Report endpoint
    r_rep = client.post(
        "/v1/reports/executive-summary",
        headers=headers,
        json={
            "contracts": [{"id": "c1", "title": "HĐ 1"}, {"id": "c2", "title": "HĐ 2"}],
            "alerts": [
                {"id": "ALT-1", "severity": "critical", "status": "new", "title": "Phạt vi phạm 20% vượt trần 8%"},
                {"id": "ALT-2", "severity": "warning", "status": "resolved", "title": "Cảnh báo đã xử lý"},
            ],
        },
    )
    assert r_rep.status_code == 200
    rep_data = r_rep.json()["data"]
    assert rep_data["portfolioStats"]["healthScore"] == 85
    assert "85/100" in rep_data["executiveSummary"]

    # 3. WF14 Mandatory Declarations Audit endpoint
    r_dec = client.post(
        "/v1/declarations/audit",
        headers=headers,
        json={
            "declarations": [
                {"declarationCode": "DEC-TAX-01", "title": "Tờ khai GTGT Tháng 11", "category": "tax", "daysRemaining": -1, "missingDocs": ["File XML HTKK"]},
                {"declarationCode": "DEC-INS-02", "title": "Báo tăng BHXH", "category": "insurance", "daysRemaining": 15, "missingDocs": []},
            ]
        },
    )
    assert r_dec.status_code == 200
    dec_data = r_dec.json()["data"]
    assert dec_data["summary"]["overdueCount"] == 1
    assert dec_data["auditedDeclarations"][0]["riskLevel"] == "CRITICAL"
    assert dec_data["auditedDeclarations"][1]["riskLevel"] == "LOW"

    # 4. E2E Workflow Benchmark suite (12/12 workflows pass)
    bench = run_workflow_benchmark(app.state.engine)
    assert bench["totalCases"] >= 12
    assert bench["passRate"] == 1.0, f"Workflow benchmark failures: {[c for c in bench['cases'] if not c['passed']]}"


def test_v5_parity_endpoints_and_math_rules(tmp_path: Path):
    app = create_app(db_path=tmp_path / "v5_gateway.db", models_dir=MODELS_DIR, admin_token=TEST_ADMIN_TOKEN)
    client = TestClient(app)

    created = client.post("/admin/keys", headers=ADMIN_HEADERS, json={"name": "v5 Benchmark Key", "rate_limit_per_min": 100}).json()["key"]
    headers = {"Authorization": f"Bearer {created['raw_key']}"}

    # WF01 Ingest
    r_ing = client.post("/v1/contracts/ingest", headers=headers, json={"text": "\ufeffBÊN A: Công ty A\r\nĐiều 1: Thử nghiệm.", "file_name": "test.docx"})
    assert r_ing.status_code == 200
    assert r_ing.json()["data"]["lineCount"] == 2

    # WF02 Parse Clauses + Clause Section Classifier + Risk Hint
    sample_contract = (
        "HỢP ĐỒNG THUÊ VĂN PHÒNG\n"
        "Điều 1: Giá thuê là 10.000.000 VNĐ/tháng.\n"
        "Điều 2: Bên B đặt cọc 50.000.000 VNĐ.\n"
        "Điều 3: Nếu chậm thanh toán quá 03 ngày sẽ bị phạt vi phạm 20% tổng giá trị hợp đồng.\n"
        "Điều 4: Tranh chấp đưa ra Trọng tài VIAC."
    )
    r_parse = client.post("/v1/contracts/parse-clauses", headers=headers, json={"text": sample_contract})
    assert r_parse.status_code == 200
    parsed = r_parse.json()["data"]
    assert parsed["clauseCount"] == 4
    assert parsed["clauses"][0]["sectionType"] == "PRICE_PAYMENT"
    assert parsed["clauses"][3]["sectionType"] == "DISPUTE_GENERAL"

    # WF03+ R11 (deposit vs months), R12 (VAT contradiction), R13 (date order), R07 cross-line (duration vs dates)
    tricky_text = (
        "BÊN A: Công ty TNHH Alpha, MST: 0108889991\n"
        "BÊN B: Công ty Cổ phần Beta, MST: 0309998881\n"
        "Điều 1: Giá thuê là 10.000.000 VNĐ/tháng (đã bao gồm VAT).\n"
        "Điều 2: Bên B đặt cọc tương đương 02 tháng tiền thuê là 50.000.000 VNĐ.\n"
        "Điều 3: Thời hạn thuê là 12 tháng.\n"
        "Điều 4: Phí dịch vụ hàng tháng chưa bao gồm VAT, Bên B chịu thuế GTGT 10%.\n"
        "Điều 5: Hợp đồng áp dụng từ ngày 01/01/2027 đến ngày 01/06/2027; đợt gia hạn thử từ ngày 01/08/2027 đến ngày 01/02/2027."
    )
    r_risk = client.post("/v1/contracts/analyze-risk", headers=headers, json={"text": tricky_text})
    assert r_risk.status_code == 200
    codes = {i.get("rule_code") for i in r_risk.json()["data"]["issues"]}
    assert {
        "R11_DEPOSIT_MONTHS_MISMATCH",
        "R12_VAT_OR_FEE_CONTRADICTION",
        "R13_DATE_ORDER_CONFLICT",
        "R07_DURATION_DATE_MISMATCH",
    }.issubset(codes), f"Missing rules, got: {codes}"

    # WF04 Draft + Rewrite
    r_draft = client.post(
        "/v1/contracts/draft-assist",
        headers=headers,
        json={"mode": "draft", "contract_type": "SERVICE", "party_a": "Công ty X", "mst_a": "0101112223"},
    )
    assert r_draft.status_code == 200
    assert "8%" in r_draft.json()["data"]["draftContent"]

    r_rewrite = client.post(
        "/v1/contracts/draft-assist",
        headers=headers,
        json={"mode": "rewrite", "risky_clause": "Phạt vi phạm 20% nếu chậm thanh toán quá 03 ngày."},
    )
    assert r_rewrite.status_code == 200
    assert "8%" in r_rewrite.json()["data"]["safeRewriteClause"]

    # WF09 Portfolio Scan
    r_scan = client.post(
        "/v1/laws/scan-portfolio",
        headers=headers,
        json={
            "law_code": "13/2023/NĐ-CP",
            "law_text": "Nghị định 13/2023/NĐ-CP về bảo vệ dữ liệu cá nhân: doanh nghiệp xử lý dữ liệu khách hàng phải xin đồng ý và thông báo sự cố trong 72 giờ.",
            "contracts": [
                {"id": "HD-1", "title": "HĐ Xử lý Dữ liệu SaaS", "content": "Bên B thu thập và lưu trữ dữ liệu cá nhân khách hàng trên hệ thống cloud của Bên B."},
                {"id": "HD-2", "title": "HĐ Thuê xe nâng", "content": "Bên A cho Bên B thuê 02 xe nâng hàng tại kho Hải Phòng trong 06 tháng."},
            ],
        },
    )
    assert r_scan.status_code == 200
    scan_data = r_scan.json()["data"]
    assert scan_data["scannedContracts"] == 2
    assert scan_data["impacts"][0]["contractId"] == "HD-1"


def test_v5_1_noise_filter_negation_liability_pdf_ocr(tmp_path: Path):
    import pymupdf

    app = create_app(db_path=tmp_path / "v5_1_gateway.db", models_dir=MODELS_DIR, admin_token=TEST_ADMIN_TOKEN)
    client = TestClient(app)

    created = client.post("/admin/keys", headers=ADMIN_HEADERS, json={"name": "v5.1 Upgrade Key", "rate_limit_per_min": 100}).json()["key"]
    headers = {"Authorization": f"Bearer {created['raw_key']}"}

    # 1. WF07 scraped HTML/menu noise filter before WF08 & WF09
    dirty_law = (
        "Trang chủ | Công báo Chính phủ | Giới thiệu | Đăng nhập\n"
        "Image 3: BỘ CÔNG THƯƠNG\n"
        "![banner](https://congbao.chinhphu.vn/banner.png)\n"
        "https://congbao.chinhphu.vn/chi-tiet\n"
        "NGHỊ ĐỊNH 13/2023/NĐ-CP VỀ BẢO VỆ DỮ LIỆU CÁ NHÂN\n"
        "Điều 9: Sự đồng ý của chủ thể dữ liệu phải được thể hiện rõ ràng đối với từng mục đích xử lý dữ liệu cá nhân.\n"
        "Điều 14: Bên kiểm soát dữ liệu phải thông báo vi phạm cho Bộ Công an trong thời hạn 72 giờ kể từ khi xảy ra vi phạm.\n"
        "Bản quyền thuộc về Cổng thông tin điện tử · Lượt xem: 1200 · Tải về · Chia sẻ\n"
    )
    r_law = client.post("/v1/laws/summarize", headers=headers, json={"text": dirty_law, "law_code": "13/2023/NĐ-CP"})
    assert r_law.status_code == 200
    law_data = r_law.json()["data"]
    assert law_data["removedNoiseLines"] >= 3
    assert "BỘ CÔNG THƯƠNG" not in law_data["summary"]
    assert "Image 3" not in law_data["summary"]

    # 2. WF09 negation handling ("không lưu dữ liệu khách hàng") -> LOW & conflictFound=False
    r_neg = client.post(
        "/v1/laws/analyze-impact",
        headers=headers,
        json={
            "law_code": "13/2023/NĐ-CP",
            "law_text": dirty_law,
            "contract_text": (
                "Hợp đồng cung cấp dịch vụ triển khai hạ tầng máy chủ và sao lưu định kỳ, "
                "cam kết không thu thập và không lưu dữ liệu khách hàng trên hệ thống."
            ),
        },
    )
    assert r_neg.status_code == 200
    neg_data = r_neg.json()["data"]
    assert neg_data["riskLevel"] == "LOW"
    assert neg_data["conflictFound"] is False
    assert neg_data["removedNoiseLines"] >= 3

    # 3. WF06 non-numeric wording traps (liability cap + party obligation flip)
    v1_text = (
        "Điều 4: Bên vi phạm phải bồi thường toàn bộ thiệt hại thực tế phát sinh.\n"
        "Điều 5: Bên B chịu mọi chi phí thuế phát sinh và bảo trì thiết bị."
    )
    v2_text = (
        "Điều 4: Tổng mức bồi thường tối đa không vượt quá 01 tháng phí dịch vụ và miễn trừ trách nhiệm bồi thường thiệt hại gián tiếp.\n"
        "Điều 5: Bên A chịu mọi chi phí thuế phát sinh và bảo trì thiết bị."
    )
    r_cmp = client.post("/v1/contracts/compare", headers=headers, json={"content_v1": v1_text, "content_v2": v2_text})
    assert r_cmp.status_code == 200
    cmp_data = r_cmp.json()["data"]
    assert cmp_data["riskImpact"] == "HIGH"
    joined_impacts = " ".join(m["impact"] for m in cmp_data["modifiedClauses"])
    assert "giới hạn" in joined_impacts.lower() or "miễn trừ" in joined_impacts.lower()
    assert "BÊN B sang BÊN A" in joined_impacts

    # 4. PDF text extraction (/v1/contracts/ingest-file) & Scanned PDF/PNG OCR (/admin/upload-extract)
    pdf_doc = pymupdf.open()
    pg = pdf_doc.new_page(width=760, height=340)
    font_candidates = [
        r"C:\Windows\Fonts\arial.ttf",
        "/usr/share/fonts/truetype/msttcorefonts/arial.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ]
    font_file = next((path for path in font_candidates if Path(path).exists()), None)
    if font_file:
        pg.insert_font(fontname="arial", fontfile=font_file)
    pg.insert_text(
        (30, 55),
        "HỢP ĐỒNG DỊCH VỤ\nBên A: Công ty TNHH Sao Việt, MST: 0101234567\nĐiều 2: Giá trị 15.000.000 VNĐ, phạt vi phạm 20%.",
        fontname="arial",
        fontsize=14,
    )
    text_pdf_bytes = pdf_doc.tobytes()

    # Build a pure image scan PDF (no text layer at all) + PNG scan
    png_bytes = pg.get_pixmap(dpi=180).tobytes("png")
    scan_pdf = pymupdf.open()
    scan_pg = scan_pdf.new_page(width=760, height=340)
    scan_pg.insert_image(scan_pg.rect, stream=png_bytes)
    scan_pdf_bytes = scan_pdf.tobytes()

    r_pdf = client.post(
        "/v1/contracts/ingest-file",
        headers=headers,
        files={"file": ("hop_dong_text.pdf", text_pdf_bytes, "application/pdf")},
    )
    assert r_pdf.status_code == 200
    pdf_data = r_pdf.json()["data"]
    assert pdf_data["format"] == "PDF"
    assert pdf_data["usedOcr"] is False
    assert "15.000.000 VNĐ" in pdf_data["text"]

    r_scan_pdf = client.post(
        "/admin/upload-extract",
        headers=ADMIN_HEADERS,
        files={"file": ("hop_dong_scan.pdf", scan_pdf_bytes, "application/pdf")},
    )
    assert r_scan_pdf.status_code == 200
    sp_data = r_scan_pdf.json()
    assert sp_data["format"] == "PDF-OCR"
    assert sp_data["usedOcr"] is True
    assert "15.000.000" in sp_data["text"]
    assert "20%" in sp_data["text"]

    r_img = client.post(
        "/admin/upload-extract",
        headers=ADMIN_HEADERS,
        files={"file": ("hop_dong_scan.png", png_bytes, "image/png")},
    )
    assert r_img.status_code == 200
    img_data = r_img.json()
    assert img_data["format"] == "IMAGE-OCR"
    assert img_data["usedOcr"] is True
    assert "15.000.000" in img_data["text"]


def test_v5_2_scoped_in_app_chatbot(tmp_path: Path):
    app = create_app(db_path=tmp_path / "v5_2_chat.db", models_dir=MODELS_DIR, admin_token=TEST_ADMIN_TOKEN)
    client = TestClient(app)
    created = client.post("/admin/keys", headers=ADMIN_HEADERS, json={"name": "v5.2 Chat Key", "rate_limit_per_min": 100}).json()["key"]
    headers = {"Authorization": f"Bearer {created['raw_key']}"}

    sample_contract = (
        "BÊN A: Công ty TNHH Sao Việt, MST: 0101234567\n"
        "BÊN B: Công ty Cổ phần Beta\n"
        "Điều 1: Cung cấp dịch vụ phần mềm quản trị.\n"
        "Điều 2: Giá trị 15.000.000 VNĐ (Bằng chữ: Mười hai triệu đồng).\n"
        "Điều 3: Phạt vi phạm 20% giá trị phần nghĩa vụ bị vi phạm.\n"
        "Điều 4: Các bên từ bỏ quyền khởi kiện tại Tòa án nhân dân."
    )
    ctx_base = {
        "contract_text": sample_contract,
        "contract_title": "HĐ Dịch vụ Mẫu",
        "law_text": "Nghị định 13/2023/NĐ-CP về bảo vệ dữ liệu cá nhân: thông báo sự cố trong 72 giờ.",
        "alerts": [{"severity": "critical", "status": "new", "title": "Phạt 20% vượt trần"}],
        "declarations": [{"declarationCode": "DEC-GTGT", "title": "Tờ khai GTGT", "category": "tax", "daysRemaining": -1, "missingDocs": ["XML"]}],
    }

    # 1. Risk question
    r1 = client.post("/v1/chat/assistant", headers=headers, json={**ctx_base, "message": "Hợp đồng này có lỗi hay rủi ro gì nghiêm trọng?"})
    assert r1.status_code == 200 and r1.json()["data"]["inScope"] is True
    assert r1.json()["data"]["intent"] == "CONTRACT_RISK"
    assert "20%" in r1.json()["data"]["reply"]

    # 2. Specific clause lookup
    r2 = client.post("/v1/chat/assistant", headers=headers, json={**ctx_base, "message": "Cho xem nội dung Điều 3 quy định gì?"})
    assert r2.status_code == 200 and r2.json()["data"]["inScope"] is True
    assert r2.json()["data"]["intent"] == "CLAUSE_SEARCH"
    assert "Điều 3" in r2.json()["data"]["reply"]

    # 3. Compliance checklist
    r3 = client.post("/v1/chat/assistant", headers=headers, json={**ctx_base, "message": "Kiểm tra checklist C01-C12 xem rớt tiêu chí nào?"})
    assert r3.status_code == 200 and r3.json()["data"]["intent"] == "CONTRACT_COMPLIANCE"
    assert "C07" in r3.json()["data"]["reply"] and "C12" in r3.json()["data"]["reply"]

    # 4. Alerts & declarations via /admin/chat
    r4 = client.post("/admin/chat", headers=ADMIN_HEADERS, json={**ctx_base, "message": "Tờ khai thuế và cảnh báo khẩn nào sắp trễ?"})
    assert r4.status_code == 200 and r4.json()["data"]["intent"] == "ALERTS_DECLARATIONS"
    assert "DEC-GTGT" in r4.json()["data"]["reply"]

    # 5. App guide
    r5 = client.post("/v1/chat/assistant", headers=headers, json={**ctx_base, "message": "Tôi muốn tải file PDF hoặc DOCX lên kiểm tra thì vào đâu?"})
    assert r5.status_code == 200 and r5.json()["data"]["intent"] == "APP_GUIDE"
    assert "Tiếp nhận" in r5.json()["data"]["reply"] or "PDF" in r5.json()["data"]["reply"]

    # 6. BUG-22 regression: amount wording comparison & privacy negation against Decree 13/2023
    r_money_q = client.post(
        "/v1/chat/assistant",
        headers=headers,
        json={**ctx_base, "message": "Có dòng nào ghi giá thuê bằng chữ khác với giá bằng số không?"},
    )
    assert r_money_q.status_code == 200
    d_mq = r_money_q.json()["data"]
    assert d_mq["inScope"] is True and d_mq["intent"] == "CONTRACT_RISK"

    r_priv_q = client.post(
        "/v1/chat/assistant",
        headers=headers,
        json={
            "message": "Hợp đồng cam kết không thu thập và không lưu dữ liệu khách hàng có vi phạm Nghị định 13/2023/NĐ-CP không?",
            "law_text": "Nghị định 13/2023/NĐ-CP về bảo vệ dữ liệu cá nhân: doanh nghiệp xử lý dữ liệu khách hàng phải xin đồng ý.",
            "law_code": "13/2023/NĐ-CP",
            "contracts": [{"id": "HD-OTHER", "title": "Hợp đồng lao động mẫu", "content": "Điều 1: Thử việc 60 ngày lương cơ bản."}],
        },
    )
    assert r_priv_q.status_code == 200
    d_pq = r_priv_q.json()["data"]
    assert d_pq["inScope"] is True and d_pq["intent"] == "LAW_PORTFOLIO"
    assert "không thu thập" in d_pq["reply"].lower() and "Lao động" not in d_pq["reply"]

    # 7. BUG-23 regression: empty MST: (trống) must trigger R04_MISSING_ENTITY_ID
    empty_id_contract = (
        "BÊN A: Công ty TNHH Alpha, MST: (trống)\n"
        "BÊN B: Công ty Cổ phần Beta, MST: 0309998881\n"
        "Điều 1: Hai bên hợp tác cung cấp dịch vụ phần mềm trong 12 tháng bằng VNĐ."
    )
    r_id_chk = client.post("/v1/contracts/analyze-risk", headers=headers, json={"text": empty_id_contract})
    assert r_id_chk.status_code == 200
    assert any(i.get("rule_code") == "R04_MISSING_ENTITY_ID" and i.get("line") == 1 for i in r_id_chk.json()["data"]["issues"])

    # 8. BUG-25 regression: dismissed alerts do not penalize WF12 Health Score
    r_rep_dismissed = client.post(
        "/v1/reports/executive-summary",
        headers=headers,
        json={
            "contracts": [{"id": "c1", "title": "HĐ 1"}],
            "alerts": [
                {"id": "ALT-DIS", "severity": "critical", "status": "dismissed", "title": "Cảnh báo đã bỏ qua"},
            ],
        },
    )
    assert r_rep_dismissed.status_code == 200
    assert r_rep_dismissed.json()["data"]["portfolioStats"]["healthScore"] == 100
    assert r_rep_dismissed.json()["data"]["portfolioStats"]["dismissedCount"] == 1

    # 9. Out-of-scope block
    for off_msg in [
        "Thời tiết Hà Nội hôm nay mưa không?",
        "Viết cho tôi đoạn code Python sắp xếp mảng nhanh và nấu phở bò",
    ]:
        r_off = client.post("/v1/chat/assistant", headers=headers, json={**ctx_base, "message": off_msg})
        assert r_off.status_code == 200
        d_off = r_off.json()["data"]
        assert d_off["inScope"] is False
        assert d_off["intent"] == "OUT_OF_SCOPE"


def test_independent_real_world_benchmark():
    from app.independent_eval import run_independent_benchmark, verify_no_training_overlap
    from app.inference import LegalFlowAIEngine

    counts = verify_no_training_overlap()
    assert sum(counts.values()) >= 80
    engine = LegalFlowAIEngine(models_dir=MODELS_DIR)
    report = run_independent_benchmark(engine)
    assert report["overlapWithTrainOrGolden"] == 0
    assert report["overallAccuracy"] >= 0.80
    assert report["overallHybridAccuracy"] >= 0.90
    assert report["tasks"]["clause_risk_classifier"]["hybridAccuracy"] >= 0.90
