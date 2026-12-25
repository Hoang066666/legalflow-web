"""Engine suy luan Hybrid (Tang 1 Rule-Engine + Tang 2 6 ML Models + E5 ONNX Embeddings)."""

from __future__ import annotations

import json
import threading
from pathlib import Path
from typing import Any

import joblib

from .chatbot_engine import run_scoped_chatbot
from .dataset_builder import CONTRACT_LABELS, OBLIGATION_LABELS, RISK_METADATA
from .embeddings import warmup_e5
from .legal_knowledge import COMPLIANCE_CRITERIA_WITH_OTHER, LAW_DOMAIN_LABELS, PARTY_ROLE_LABELS
from .legal_workflows import (
    advise_alerts_and_declarations,
    analyze_law_impact,
    audit_mandatory_declarations,
    check_compliance_12_criteria,
    compare_contract_versions,
    draft_or_rewrite_contract,
    generate_portfolio_executive_report,
    ingest_contract_document,
    parse_contract_clauses,
    scan_law_portfolio,
    summarize_law_document,
)
from .rules import (
    check_line_rules,
    document_level_rule_checks,
    extract_contract_parties,
    extract_dates,
    extract_deadline_phrases,
    extract_duration_snippet,
    extract_numeric_vnd_amounts,
    extract_percentages,
    is_metadata_or_heading,
    normalize_text,
    split_lines,
)
from .train import MODELS_DIR, train_all_models


class LegalFlowAIEngine:
    def __init__(self, models_dir: Path | str | None = None):
        self.models_dir = Path(models_dir or MODELS_DIR)
        self._lock = threading.RLock()
        self.contract_model = None
        self.clause_model = None
        self.obligation_model = None
        self.law_domain_model = None
        self.compliance_model = None
        self.party_role_model = None
        self.clause_section_model = None
        self.chat_intent_model = None
        self.metrics: dict[str, Any] = {}
        self.load_models()

    def load_models(self) -> bool:
        paths = {
            "contract": self.models_dir / "contract_classifier.joblib",
            "clause": self.models_dir / "clause_risk_classifier.joblib",
            "obligation": self.models_dir / "obligation_classifier.joblib",
            "law_domain": self.models_dir / "law_domain_classifier.joblib",
            "compliance": self.models_dir / "compliance_criterion_classifier.joblib",
            "party_role": self.models_dir / "party_role_classifier.joblib",
        }
        sec_path = self.models_dir / "clause_section_classifier.joblib"
        chat_path = self.models_dir / "chatbot_intent_classifier.joblib"
        m_path = self.models_dir / "metrics.json"
        if not all(p.exists() for p in paths.values()):
            return False

        with self._lock:
            self.contract_model = joblib.load(paths["contract"])
            self.clause_model = joblib.load(paths["clause"])
            self.obligation_model = joblib.load(paths["obligation"])
            self.law_domain_model = joblib.load(paths["law_domain"])
            self.compliance_model = joblib.load(paths["compliance"])
            self.party_role_model = joblib.load(paths["party_role"])
            self.clause_section_model = joblib.load(sec_path) if sec_path.exists() else None
            self.chat_intent_model = joblib.load(chat_path) if chat_path.exists() else None
            self.metrics = json.loads(m_path.read_text(encoding="utf-8")) if m_path.exists() else {}
        try:
            warmup_e5()
        except Exception:
            pass
        return True

    @property
    def is_ready(self) -> bool:
        return all([
            self.contract_model is not None,
            self.clause_model is not None,
            self.obligation_model is not None,
            self.law_domain_model is not None,
            self.compliance_model is not None,
            self.party_role_model is not None,
        ])

    def retrain_and_reload(self, rebuild_base_dataset: bool = False) -> dict[str, Any]:
        metrics = train_all_models(rebuild_base_dataset=rebuild_base_dataset)
        self.load_models()
        return metrics

    def _require_ready(self) -> None:
        if not self.is_ready:
            raise RuntimeError("Mo hinh ML chua duoc huan luyen day du. Hay chay python -m app.train truoc.")

    def _version(self) -> str:
        return str(self.metrics.get("model_version", "legalflow-ml-v3.0-full"))

    def classify_contract(self, text: str) -> dict[str, Any]:
        self._require_ready()
        cleaned = normalize_text(text)
        if len(cleaned) < 10:
            raise ValueError("Nội dung hợp đồng quá ngắn để phân loại (tối thiểu 10 ký tự).")

        with self._lock:
            probs = self.contract_model.predict_proba([cleaned])[0]
            classes = list(self.contract_model.classes_)

        scores = {cls: round(float(p), 4) for cls, p in zip(classes, probs)}
        best_cls = max(scores, key=scores.get)
        meta = CONTRACT_LABELS.get(best_cls, {"label_vi": best_cls, "tags": []})

        return {
            "contractType": best_cls,
            "labelVi": meta["label_vi"],
            "confidence": scores[best_cls],
            "tags": meta["tags"],
            "probabilities": dict(sorted(scores.items(), key=lambda x: x[1], reverse=True)),
            "modelVersion": self._version(),
        }

    def analyze_risks(self, text: str, confidence_threshold: float = 0.58) -> dict[str, Any]:
        self._require_ready()
        lines = split_lines(text)
        if not lines:
            raise ValueError("Không tìm thấy nội dung dòng hợp lệ để rà soát.")

        issues: list[dict[str, Any]] = []
        ml_texts = [item["text"] for item in lines]
        with self._lock:
            probs_matrix = self.clause_model.predict_proba(ml_texts)
            classes = list(self.clause_model.classes_)

        for item, probs in zip(lines, probs_matrix):
            line_num = item["line"]
            line_text = item["text"]

            # Tang 1: Rule & Toan phap che
            rule_issues = check_line_rules(line_num, line_text)
            issues.extend(rule_issues)

            # Tang 2: ML phan loai rui ro cap do cau (bo qua dong tieu de / thong tin hanh chinh thuan tuy)
            if len(line_text) < 20 or is_metadata_or_heading(line_text):
                continue
            score_map = {cls: float(p) for cls, p in zip(classes, probs)}
            pred_cls = max(score_map, key=score_map.get)
            pred_conf = round(score_map[pred_cls], 4)

            if pred_cls != "safe_standard" and pred_conf >= confidence_threshold:
                already_flagged = any(
                    r["line"] == line_num and (
                        (r.get("rule_code") in {"R02_PENALTY_OVER_8_PCT", "R03_FOREIGN_CURRENCY"} and pred_cls in {"payment_currency_risk", "unfair_termination_penalty"})
                        or (r.get("rule_code") == "R08_WAIVE_COURT_RIGHTS" and pred_cls == "dispute_ip_restriction")
                        or (r.get("rule_code") == "R09_ONE_SIDED_DEPOSIT_FORFEIT" and pred_cls == "unfair_termination_penalty")
                    )
                    for r in rule_issues
                )
                if already_flagged:
                    continue
                meta = RISK_METADATA[pred_cls]
                issues.append({
                    "line": line_num,
                    "category": meta["category"],
                    "severity": meta["severity"],
                    "confidence": pred_conf,
                    "source": "ml_model",
                    "risk_label": pred_cls,
                    "evidence": line_text,
                    "message": f"{meta['title']}: {meta['message']}",
                    "recommendation": meta["recommendation"],
                })

        issues.extend(document_level_rule_checks(text))

        summary = {"low": 0, "medium": 0, "high": 0}
        for issue in issues:
            sev = issue.get("severity", "medium")
            if sev in summary:
                summary[sev] += 1

        overall_risk = "HIGH" if summary["high"] > 0 else ("MEDIUM" if summary["medium"] > 0 else "LOW")
        return {
            "lineCount": len(lines),
            "issueCount": len(issues),
            "overallRisk": overall_risk,
            "summary": summary,
            "issues": issues,
            "modelVersion": self._version(),
        }

    def extract_obligations(
        self,
        text: str,
        confidence_threshold: float = 0.52,
        our_side: str = "A",
    ) -> dict[str, Any]:
        self._require_ready()
        lines = split_lines(text)
        if not lines:
            raise ValueError("Không tìm thấy nội dung dòng hợp lệ.")

        texts = [item["text"] for item in lines]
        with self._lock:
            probs_matrix = self.obligation_model.predict_proba(texts)
            classes = list(self.obligation_model.classes_)
            party_probs_matrix = self.party_role_model.predict_proba(texts)
            party_classes = [str(c) for c in self.party_role_model.classes_]

        obligations: list[dict[str, Any]] = []
        for item, probs, p_probs in zip(lines, probs_matrix, party_probs_matrix):
            if len(item["text"]) < 18 or is_metadata_or_heading(item["text"]):
                continue
            score_map = {cls: float(p) for cls, p in zip(classes, probs)}
            pred_cls = max(score_map, key=score_map.get)
            conf = round(score_map[pred_cls], 4)
            if pred_cls == "other_general" or conf < confidence_threshold:
                continue

            p_idx = int(p_probs.argmax())
            party_role = party_classes[p_idx]
            party_conf = round(float(p_probs[p_idx]), 4)
            if party_role == "BOTH":
                resp_party = "both"
            elif our_side.upper() == "B":
                resp_party = "internal" if party_role == "PARTY_B" else "partner"
            else:
                resp_party = "internal" if party_role == "PARTY_A" else "partner"

            obligations.append({
                "line": item["line"],
                "group": pred_cls,
                "wf11Type": "deliverable" if pred_cls == "delivery" else pred_cls,
                "groupVi": OBLIGATION_LABELS.get(pred_cls, pred_cls),
                "confidence": conf,
                "partyRole": party_role,
                "partyRoleVi": PARTY_ROLE_LABELS.get(party_role, party_role),
                "partyConfidence": party_conf,
                "responsibleParty": resp_party,
                "text": item["text"],
                "dates": extract_dates(item["text"]),
                "deadlines": extract_deadline_phrases(item["text"]),
                "amountsVnd": extract_numeric_vnd_amounts(item["text"]),
            })

        return {
            "lineCount": len(lines),
            "obligationCount": len(obligations),
            "obligations": obligations,
            "modelVersion": self._version(),
        }

    def summarize_contract(self, text: str, title: str = "") -> dict[str, Any]:
        """WF05: Tom tat, phan loai & gan nhan hop dong day du truong."""
        classification = self.classify_contract(text)
        risk_report = self.analyze_risks(text)
        obl_report = self.extract_obligations(text)

        all_amounts = sorted(set(extract_numeric_vnd_amounts(text)))
        all_dates = extract_dates(text)
        all_pcts = sorted(set(extract_percentages(text)))

        parties_str = extract_contract_parties(text)
        duration_str = extract_duration_snippet(text)
        value_parts = [f"{a:,} VNĐ" for a in all_amounts[:4]]
        value_payment = (
            f"Ghi nhận các giá trị {', '.join(value_parts)}."
            if value_parts
            else "Chưa trích xuất được giá trị VNĐ định lượng rõ ràng."
        )

        lines = split_lines(text)
        scope_line = next(
            (x["text"] for x in lines if any(k in x["text"].lower() for k in ("điều 1", "phạm vi", "thuê", "cung cấp", "làm việc", "bảo mật"))),
            lines[0]["text"] if lines else "",
        )
        missing_info = [
            f"[Dòng {i['line']}] {i['message']}"
            for i in risk_report["issues"]
            if i.get("category") == "missing_verification"
        ]

        notable = [f"[Dòng {i['line']}] {i['message']}" for i in risk_report["issues"][:6]]
        key_obls = [f"[{o['groupVi']} · {o['responsibleParty']}] {o['text']}" for o in obl_report["obligations"][:6]]

        return {
            "title": (title or "").strip() or classification["labelVi"],
            "classification": classification["labelVi"],
            "contractType": classification["contractType"],
            "classificationConfidence": classification["confidence"],
            "tags": classification["tags"],
            "riskLevel": risk_report["overallRisk"],
            "riskSummary": risk_report["summary"],
            "parties": parties_str,
            "purpose": f"{classification['labelVi']}. {scope_line[:220]}",
            "valuePayment": value_payment,
            "durationTermination": duration_str,
            "missingInformation": missing_info,
            "extractedEntities": {
                "amountsVnd": all_amounts,
                "dates": all_dates,
                "percentages": all_pcts,
            },
            "obligations": key_obls,
            "notablePoints": notable,
            "summary": (
                f"{classification['labelVi']} (độ tin cậy {round(classification['confidence'] * 100, 1)}%), "
                f"gồm {risk_report['lineCount']} dòng nội dung, phát hiện {risk_report['issueCount']} điểm lưu ý/rủi ro "
                f"({risk_report['summary']['high']} cao, {risk_report['summary']['medium']} trung bình) "
                f"và {obl_report['obligationCount']} nghĩa vụ thực hiện."
            ),
            "modelVersion": self._version(),
        }

    def compare_versions(self, content_v1: str, content_v2: str) -> dict[str, Any]:
        self._require_ready()
        with self._lock:
            return compare_contract_versions(
                content_v1,
                content_v2,
                clause_model=self.clause_model,
                model_version=self._version(),
            )

    def summarize_law(self, text: str, law_title: str = "", law_code: str = "") -> dict[str, Any]:
        self._require_ready()
        with self._lock:
            return summarize_law_document(
                text,
                law_title=law_title,
                law_code=law_code,
                law_domain_model=self.law_domain_model,
                model_version=self._version(),
            )

    def analyze_law_impact_on_contract(
        self,
        law_text: str,
        contract_text: str,
        law_code: str = "",
        law_title: str = "",
    ) -> dict[str, Any]:
        self._require_ready()
        with self._lock:
            return analyze_law_impact(
                law_text,
                contract_text,
                law_code=law_code,
                law_title=law_title,
                law_domain_model=self.law_domain_model,
                contract_model=self.contract_model,
                model_version=self._version(),
            )

    def check_compliance(self, text: str) -> dict[str, Any]:
        self._require_ready()
        with self._lock:
            return check_compliance_12_criteria(
                text,
                compliance_model=self.compliance_model,
                clause_model=self.clause_model,
                model_version=self._version(),
            )

    def advise_compliance_items(self, items: list[dict[str, Any]]) -> dict[str, Any]:
        self._require_ready()
        with self._lock:
            return advise_alerts_and_declarations(
                items,
                law_domain_model=self.law_domain_model,
                model_version=self._version(),
            )

    def generate_portfolio_report(
        self,
        contracts: list[dict[str, Any]],
        alerts: list[dict[str, Any]],
    ) -> dict[str, Any]:
        self._require_ready()
        with self._lock:
            return generate_portfolio_executive_report(
                contracts,
                alerts,
                law_domain_model=self.law_domain_model,
                model_version=self._version(),
            )

    def audit_mandatory_declarations(self, declarations: list[dict[str, Any]]) -> dict[str, Any]:
        self._require_ready()
        with self._lock:
            return audit_mandatory_declarations(
                declarations,
                law_domain_model=self.law_domain_model,
                model_version=self._version(),
            )

    def ingest_document(self, text: str, file_name: str = "hop-dong.txt") -> dict[str, Any]:
        return ingest_contract_document(text, file_name=file_name, model_version=self._version())

    def parse_clauses(self, text: str) -> dict[str, Any]:
        self._require_ready()
        with self._lock:
            return parse_contract_clauses(
                text,
                section_model=self.clause_section_model,
                clause_model=self.clause_model,
                model_version=self._version(),
            )

    def draft_assist(self, **kwargs: Any) -> dict[str, Any]:
        self._require_ready()
        with self._lock:
            return draft_or_rewrite_contract(
                **kwargs,
                clause_model=self.clause_model,
                model_version=self._version(),
            )

    def scan_law_portfolio(
        self,
        law_text: str,
        contracts: list[dict[str, Any]],
        law_code: str = "",
        law_title: str = "",
    ) -> dict[str, Any]:
        self._require_ready()
        with self._lock:
            return scan_law_portfolio(
                law_text,
                contracts,
                law_code=law_code,
                law_title=law_title,
                law_domain_model=self.law_domain_model,
                contract_model=self.contract_model,
                model_version=self._version(),
            )

    def chat_assistant(
        self,
        message: str,
        *,
        contract_text: str = "",
        contract_title: str = "",
        law_text: str = "",
        law_code: str = "",
        law_title: str = "",
        contracts: list[dict[str, Any]] | None = None,
        alerts: list[dict[str, Any]] | None = None,
        declarations: list[dict[str, Any]] | None = None,
        current_page: str = "",
    ) -> dict[str, Any]:
        self._require_ready()
        return run_scoped_chatbot(
            message,
            engine=self,
            intent_model=self.chat_intent_model,
            contract_text=contract_text,
            contract_title=contract_title,
            law_text=law_text,
            law_code=law_code,
            law_title=law_title,
            contracts=contracts,
            alerts=alerts,
            declarations=declarations,
            current_page=current_page,
            model_version=self._version(),
        )
