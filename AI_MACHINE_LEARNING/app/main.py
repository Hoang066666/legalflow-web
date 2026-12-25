"""FastAPI Web AI Gateway & Giao dien Quan ly Key / Huan luyen ML cho LegalFlow."""

from __future__ import annotations

import json
import os
import secrets
import time
from pathlib import Path
from typing import Any, Callable, Literal

from fastapi import Depends, FastAPI, File, Header, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from .chatbot_knowledge import CHAT_INTENT_LABELS
from .dataset_builder import CONTRACT_LABELS, OBLIGATION_LABELS, RISK_METADATA
from .doc_reader import extract_document_text
from .inference import LegalFlowAIEngine
from .key_store import ApiKeyStore
from .legal_knowledge import (
    CLAUSE_SECTION_LABELS,
    COMPLIANCE_CRITERIA_WITH_OTHER,
    LAW_DOMAIN_LABELS,
    PARTY_ROLE_LABELS,
)
from .rules import normalize_text, split_lines
from .train import DATA_DIR

STATIC_DIR = Path(__file__).resolve().parent.parent / "static"

SAMPLE_CONTRACT_TEXT = """HỢP ĐỒNG THUÊ NHÀ Ở VÀ MẶT BẰNG KINH DOANH
Bên cho thuê (Bên A): Công ty TNHH Bất động sản An Bình, MST: 0108899112.
Bên thuê (Bên B): Công ty Cổ phần Giải pháp Số Sao Việt.
Điều 1: Bên A đồng ý cho Bên B thuê căn nhà nguyên căn 4 tầng tại quận Cầu Giấy, Hà Nội.
Điều 2: Giá thuê hàng tháng là 15.000.000 VNĐ/tháng (bằng chữ: Mười hai triệu đồng mỗi tháng).
Điều 3: Bên B đặt cọc 30.000.000 VNĐ. Bên A được toàn quyền giữ lại 100% tiền đặt cọc kể cả khi chính Bên A tự ý hủy hợp đồng trước hạn.
Điều 4: Bên A được quyền vào kiểm tra căn nhà bất cứ lúc nào kể cả ban đêm mà không cần thông báo trước cho Bên B.
Điều 5: Nếu chậm thanh toán quá 03 ngày, Bên B phải chịu mức phạt vi phạm 20% tổng giá trị hợp đồng.
Điều 6: Hai bên cam kết bảo mật thông tin tài chính và hỗ trợ bảo trì thiết bị điều hòa định kỳ 06 tháng/lần.
Điều 7: Mọi tranh chấp hai bên tự giải quyết, Bên B từ bỏ quyền khởi kiện tại Tòa án nhân dân có thẩm quyền."""

SAMPLE_CONTRACT_V2_TEXT = """HỢP ĐỒNG THUÊ NHÀ Ở VÀ MẶT BẰNG KINH DOANH (PHIÊN BẢN SỬA ĐỔI V2)
Bên cho thuê (Bên A): Công ty TNHH Bất động sản An Bình, MST: 0108899112.
Bên thuê (Bên B): Công ty Cổ phần Giải pháp Số Sao Việt, MST: 0109554433.
Điều 1: Bên A đồng ý cho Bên B thuê căn nhà nguyên căn 4 tầng tại quận Cầu Giấy, Hà Nội.
Điều 2: Giá thuê hàng tháng là 18.000.000 VNĐ/tháng (bằng chữ: Mười tám triệu đồng mỗi tháng).
Điều 3: Bên B đặt cọc 36.000.000 VNĐ. Nếu Bên A tự ý chấm dứt hợp đồng trước hạn không do lỗi Bên B thì phải hoàn trả cọc và bồi thường tương ứng.
Điều 4: Bên A chỉ được kiểm tra căn nhà vào giờ hành chính sau khi báo trước ít nhất 02 ngày.
Điều 5: Nếu chậm thanh toán quá 05 ngày, mức phạt vi phạm tối đa 8% giá trị phần nghĩa vụ bị vi phạm theo Luật Thương mại 2005.
Điều 6: Hai bên cam kết bảo mật thông tin tài chính và xuất hóa đơn GTGT đầy đủ khi thanh toán.
Điều 7: Mọi tranh chấp ưu tiên thương lượng; nếu không thành sẽ đưa ra Trung tâm Trọng tài Quốc tế Việt Nam (VIAC) hoặc Tòa án có thẩm quyền."""

SAMPLE_LAW_TEXT = """NGHỊ ĐỊNH 13/2023/NĐ-CP VỀ BẢO VỆ DỮ LIỆU CÁ NHÂN
Điều 1: Quy định chung về bảo vệ dữ liệu cá nhân và trách nhiệm của tổ chức xử lý dữ liệu tại Việt Nam.
Điều 9: Sự đồng ý của chủ thể dữ liệu chỉ có hiệu lực khi được thể hiện rõ ràng, tự nguyện đối với từng mục đích xử lý cụ thể.
Điều 14: Bên kiểm soát dữ liệu và Bên xử lý dữ liệu phải thông báo cho Bộ Công an chậm nhất 72 giờ sau khi xảy ra hành vi vi phạm quy định bảo vệ dữ liệu cá nhân.
Điều 24: Tổ chức chuyển dữ liệu cá nhân của công dân Việt Nam ra nước ngoài phải lập Hồ sơ đánh giá tác động chuyển dữ liệu ra nước ngoài và lưu giữ sẵn sàng phục vụ kiểm tra.
Điều 26: Doanh nghiệp phải áp dụng biện pháp kỹ thuật mã hóa, kiểm soát truy cập và bảo mật hệ thống lưu trữ dữ liệu khách hàng."""

SAMPLE_ALERTS_JSON = [
    {
        "id": "DEC-2026-T11-GTGT",
        "title": "Tờ khai Thuế Giá trị gia tăng (Mẫu 01/GTGT) Tháng 11/2026",
        "category": "tax",
        "daysRemaining": 5,
        "severity": "critical",
        "missingDocs": ["File XML tờ khai 01/GTGT xuất từ HTKK", "Biên bản đối chiếu công nợ thuế"],
    },
    {
        "id": "ALT-PENALTY-01",
        "title": "Điều khoản phạt chậm tiến độ 20% vượt trần Luật Thương mại",
        "category": "compliance",
        "severity": "critical",
        "description": "Hợp đồng quy định mức phạt 20% và thanh toán ngoại tệ USD.",
    },
]

TaskName = Literal[
    "contracts",
    "clauses",
    "clause_sections",
    "obligations",
    "law_domains",
    "compliance_criteria",
    "party_roles",
    "chat_intents",
]
AllPlaygroundTasks = Literal[
    "wf01_ingest",
    "wf02_parse",
    "analyze_risk",
    "wf04_draft",
    "summarize",
    "classify",
    "compare",
    "law_summarize",
    "law_impact",
    "wf09_scan",
    "compliance_check",
    "obligations",
    "wf12_report",
    "wf14_audit",
    "advise",
]


class ContractTextInput(BaseModel):
    text: str = Field(..., min_length=10, max_length=100000)
    title: str = Field(default="", max_length=200)
    threshold: float = Field(default=0.58, ge=0.1, le=0.99)
    our_side: Literal["A", "B"] = "A"


class CompareVersionsInput(BaseModel):
    content_v1: str = Field(..., min_length=10, max_length=100000)
    content_v2: str = Field(..., min_length=10, max_length=100000)


class LawSummarizeInput(BaseModel):
    text: str = Field(..., min_length=50, max_length=100000)
    law_title: str = Field(default="", max_length=300)
    law_code: str = Field(default="", max_length=100)


class LawImpactInput(BaseModel):
    law_text: str = Field(..., min_length=20, max_length=100000)
    contract_text: str = Field(..., min_length=15, max_length=100000)
    law_title: str = Field(default="", max_length=300)
    law_code: str = Field(default="", max_length=100)


class AdviseInput(BaseModel):
    items: list[dict[str, Any]] = Field(..., min_length=1, max_length=100)


class PortfolioReportInput(BaseModel):
    contracts: list[dict[str, Any]] = Field(default_factory=list, max_length=500)
    alerts: list[dict[str, Any]] = Field(default_factory=list, max_length=500)


class DeclarationsAuditInput(BaseModel):
    declarations: list[dict[str, Any]] = Field(..., min_length=1, max_length=200)


class IngestInput(BaseModel):
    text: str = Field(..., min_length=1, max_length=100000)
    file_name: str = Field(default="hop-dong.txt", max_length=255)


class DraftAssistInput(BaseModel):
    mode: Literal["draft", "rewrite"] = "draft"
    contract_type: str = Field(default="SERVICE", max_length=40)
    title: str = Field(default="", max_length=200)
    party_a: str = Field(default="Bên A", max_length=200)
    mst_a: str = Field(default="0101234567", max_length=40)
    party_b: str = Field(default="Bên B", max_length=200)
    mst_b: str = Field(default="0309876543", max_length=40)
    amount_vnd: int = Field(default=100_000_000, ge=0)
    duration_months: int = Field(default=12, ge=1, le=240)
    start_date: str = Field(default="01/01/2027", max_length=30)
    risky_clause: str = Field(default="", max_length=20000)


class PortfolioLawScanInput(BaseModel):
    law_text: str = Field(..., min_length=20, max_length=100000)
    contracts: list[dict[str, Any]] = Field(..., min_length=1, max_length=200)
    law_code: str = Field(default="", max_length=100)
    law_title: str = Field(default="", max_length=300)


class CreateKeyInput(BaseModel):
    name: str = Field(..., min_length=2, max_length=100)
    rate_limit_per_min: int = Field(default=60, ge=5, le=1000)


class ToggleKeyInput(BaseModel):
    is_active: bool


class PlaygroundInput(BaseModel):
    task: AllPlaygroundTasks = "analyze_risk"
    text: str = Field(..., min_length=5, max_length=100000)
    text_b: str = Field(default="", max_length=100000)
    title: str = Field(default="", max_length=200)
    our_side: Literal["A", "B"] = "A"


class CustomSampleInput(BaseModel):
    task: TaskName
    text: str = Field(..., min_length=8, max_length=20000)
    label: str = Field(..., min_length=2, max_length=80)


class DraftLabelInput(BaseModel):
    task: Literal["clauses", "clause_sections", "obligations", "law_domains", "compliance_criteria", "party_roles", "chat_intents"] = "clauses"
    text: str = Field(..., min_length=10, max_length=100000)


class ScopedChatInput(BaseModel):
    message: str = Field(..., min_length=2, max_length=4000)
    contract_text: str = Field(default="", max_length=100000)
    contract_title: str = Field(default="", max_length=300)
    law_text: str = Field(default="", max_length=100000)
    law_code: str = Field(default="", max_length=120)
    law_title: str = Field(default="", max_length=300)
    contracts: list[dict[str, Any]] = Field(default_factory=list, max_length=100)
    alerts: list[dict[str, Any]] = Field(default_factory=list, max_length=200)
    declarations: list[dict[str, Any]] = Field(default_factory=list, max_length=100)
    current_page: str = Field(default="", max_length=60)


class BatchSamplesInput(BaseModel):
    task: TaskName
    items: list[dict[str, str]] = Field(..., min_length=1, max_length=300)


class ChatMessage(BaseModel):
    role: str
    content: str


class ChatCompletionInput(BaseModel):
    model: str = "legalflow-ml-v5.2"
    messages: list[ChatMessage]
    task: Literal["auto", "analyze_risk", "classify", "obligations", "summarize", "compliance_check", "law_summarize"] = "auto"


def _valid_label_sets() -> dict[str, set[str]]:
    return {
        "contracts": set(CONTRACT_LABELS.keys()),
        "clauses": set(RISK_METADATA.keys()),
        "clause_sections": set(CLAUSE_SECTION_LABELS.keys()),
        "obligations": set(OBLIGATION_LABELS.keys()),
        "law_domains": set(LAW_DOMAIN_LABELS.keys()),
        "compliance_criteria": set(COMPLIANCE_CRITERIA_WITH_OTHER.keys()),
        "party_roles": set(PARTY_ROLE_LABELS.keys()),
        "chat_intents": set(CHAT_INTENT_LABELS.keys()),
    }


def _empty_custom_bucket() -> dict[str, list[dict[str, str]]]:
    return {
        "contracts": [],
        "clauses": [],
        "clause_sections": [],
        "obligations": [],
        "law_domains": [],
        "compliance_criteria": [],
        "party_roles": [],
        "chat_intents": [],
    }


def _read_custom_bucket(data_dir: Path) -> dict[str, list[dict[str, str]]]:
    bucket = _empty_custom_bucket()
    custom_path = data_dir / "custom_samples.json"
    if custom_path.exists():
        try:
            loaded = json.loads(custom_path.read_text(encoding="utf-8"))
            for k in bucket:
                if isinstance(loaded.get(k), list):
                    bucket[k] = loaded[k]
        except Exception:
            pass
    return bucket


def _append_custom_samples(data_dir: Path, task: str, items: list[dict[str, str]]) -> tuple[int, dict[str, int]]:
    valid_sets = _valid_label_sets()
    if task not in valid_sets:
        raise HTTPException(status_code=400, detail=f"Tác vụ '{task}' không hợp lệ.")
    valid_set = valid_sets[task]
    data_dir.mkdir(parents=True, exist_ok=True)
    bucket = _read_custom_bucket(data_dir)
    seen = {normalize_text(r.get("text", "")).lower() for r in bucket[task]}
    added = 0
    for item in items:
        txt = normalize_text(item.get("text", ""))
        lbl = str(item.get("label", "")).strip()
        if len(txt) < 8 or lbl not in valid_set:
            continue
        key = txt.lower()
        if key in seen:
            continue
        seen.add(key)
        bucket[task].append({"text": txt, "label": lbl})
        added += 1
    custom_path = data_dir / "custom_samples.json"
    custom_path.write_text(json.dumps(bucket, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return added, {k: len(v) for k, v in bucket.items()}


def _resolve_admin_token(explicit_token: str | None = None) -> str:
    """Lay token quan tri AI Studio tu tham so, bien moi truong, file .env hoac sinh token tam an toan."""
    if explicit_token is not None and explicit_token.strip():
        return explicit_token.strip()
    env_tok = (os.getenv("AI_ADMIN_TOKEN") or os.getenv("INTERNAL_API_SECRET") or "").strip()
    if env_tok:
        return env_tok
    root_env = Path(__file__).resolve().parent.parent.parent / ".env"
    if root_env.exists():
        for raw_line in root_env.read_text(encoding="utf-8", errors="ignore").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            if k.strip() in {"AI_ADMIN_TOKEN", "INTERNAL_API_SECRET"}:
                val = v.strip().strip('"').strip("'")
                if val:
                    return val
    ephemeral = f"lf_adm_{secrets.token_urlsafe(24)}"
    print("[AI Studio Security] Chưa cấu hình AI_ADMIN_TOKEN/INTERNAL_API_SECRET; đã tạo token tạm cho phiên hiện tại.")
    return ephemeral


def create_app(
    *,
    db_path: Path | str | None = None,
    models_dir: Path | str | None = None,
    admin_token: str | None = None,
) -> FastAPI:
    app = FastAPI(
        title="LegalFlow AI Machine Learning Service",
        version="5.2.0",
        description="Dich vu AI/ML toan dien cho toan bo quy trinh LegalFlow (WF01-WF14 & Chatbox noi bo).",
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_methods=["*"],
        allow_headers=["*"],
    )

    store = ApiKeyStore(db_path=db_path)
    engine = LegalFlowAIEngine(models_dir=models_dir)
    expected_admin_token = _resolve_admin_token(admin_token)
    app.state.store = store
    app.state.engine = engine

    if STATIC_DIR.exists():
        app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")

    def require_admin_auth(
        authorization: str | None = Header(default=None),
        x_admin_key: str | None = Header(default=None),
        x_legalflow_internal_key: str | None = Header(default=None),
    ) -> None:
        token = ""
        if x_admin_key and x_admin_key.strip():
            token = x_admin_key.strip()
        elif x_legalflow_internal_key and x_legalflow_internal_key.strip():
            token = x_legalflow_internal_key.strip()
        elif authorization and authorization.lower().startswith("bearer "):
            token = authorization[7:].strip()

        if not token:
            raise HTTPException(
                status_code=401,
                detail="Thiếu khóa quản trị AI Studio (header X-Admin-Key hoặc Authorization: Bearer ...).",
            )
        if not secrets.compare_digest(token, expected_admin_token):
            raise HTTPException(status_code=403, detail="Khóa quản trị AI Studio không hợp lệ.")

    def require_api_key(
        request: Request,
        authorization: str | None = Header(default=None),
        x_api_key: str | None = Header(default=None),
    ) -> dict[str, Any]:
        raw_key = ""
        if authorization and authorization.lower().startswith("bearer "):
            raw_key = authorization[7:].strip()
        elif x_api_key:
            raw_key = x_api_key.strip()

        env_api_key = (os.getenv("AI_API_KEY") or "").strip()
        if env_api_key and raw_key and secrets.compare_digest(raw_key, env_api_key):
            return {"id": None, "key_prefix": "env:AI_API_KEY", "name": "Configured AI_API_KEY"}

        key_info, err = store.verify_and_consume(raw_key)
        if err == "MISSING_API_KEY":
            raise HTTPException(status_code=401, detail="Thiếu API Key (Authorization: Bearer lf_ai_... hoặc x-api-key).")
        if err == "INVALID_API_KEY":
            raise HTTPException(status_code=401, detail="API Key không hợp lệ.")
        if err == "REVOKED_API_KEY":
            raise HTTPException(status_code=403, detail="API Key đã bị vô hiệu hóa.")
        if err == "RATE_LIMIT_EXCEEDED":
            store.record_usage(
                api_key_id=key_info["id"] if key_info else None,
                key_prefix=key_info["key_prefix"] if key_info else None,
                endpoint=request.url.path,
                status_code=429,
                latency_ms=0.0,
                input_chars=0,
            )
            raise HTTPException(status_code=429, detail="Vượt quá giới hạn request/phút của API Key này.")
        return key_info

    def _run_keyed_endpoint(
        endpoint: str,
        key_info: dict[str, Any],
        input_chars: int,
        fn: Callable[[], dict[str, Any]],
    ) -> dict[str, Any]:
        t0 = time.perf_counter()
        try:
            out = fn()
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        ms = (time.perf_counter() - t0) * 1000
        store.record_usage(
            api_key_id=key_info["id"],
            key_prefix=key_info["key_prefix"],
            endpoint=endpoint,
            status_code=200,
            latency_ms=ms,
            input_chars=input_chars,
        )
        return {"ok": True, "latencyMs": round(ms, 2), "data": out}

    @app.get("/", include_in_schema=False)
    def root_ui():
        index_file = STATIC_DIR / "index.html"
        if not index_file.exists():
            return JSONResponse({"service": "legalflow-ai-ml", "ready": engine.is_ready})
        return FileResponse(index_file)

    @app.get("/health")
    def health():
        return {
            "ok": True,
            "service": "legalflow-ai-ml",
            "modelsReady": engine.is_ready,
            "modelVersion": engine.metrics.get("model_version", "untrained"),
        }

    # --- Public Key-Authenticated AI Endpoints (/v1/*) covering all LegalFlow workflows ---
    @app.post("/v1/contracts/classify")
    def api_classify(payload: ContractTextInput, key_info: dict = Depends(require_api_key)):
        return _run_keyed_endpoint(
            "/v1/contracts/classify",
            key_info,
            len(payload.text),
            lambda: engine.classify_contract(payload.text),
        )

    @app.post("/v1/contracts/analyze-risk")
    def api_analyze_risk(payload: ContractTextInput, key_info: dict = Depends(require_api_key)):
        return _run_keyed_endpoint(
            "/v1/contracts/analyze-risk",
            key_info,
            len(payload.text),
            lambda: engine.analyze_risks(payload.text, confidence_threshold=payload.threshold),
        )

    @app.post("/v1/contracts/obligations")
    def api_obligations(payload: ContractTextInput, key_info: dict = Depends(require_api_key)):
        return _run_keyed_endpoint(
            "/v1/contracts/obligations",
            key_info,
            len(payload.text),
            lambda: engine.extract_obligations(payload.text, our_side=payload.our_side),
        )

    @app.post("/v1/contracts/summarize")
    def api_summarize(payload: ContractTextInput, key_info: dict = Depends(require_api_key)):
        return _run_keyed_endpoint(
            "/v1/contracts/summarize",
            key_info,
            len(payload.text),
            lambda: engine.summarize_contract(payload.text, title=payload.title),
        )

    @app.post("/v1/contracts/compare")
    def api_compare(payload: CompareVersionsInput, key_info: dict = Depends(require_api_key)):
        return _run_keyed_endpoint(
            "/v1/contracts/compare",
            key_info,
            len(payload.content_v1) + len(payload.content_v2),
            lambda: engine.compare_versions(payload.content_v1, payload.content_v2),
        )

    @app.post("/v1/contracts/compliance-check")
    def api_compliance_check(payload: ContractTextInput, key_info: dict = Depends(require_api_key)):
        return _run_keyed_endpoint(
            "/v1/contracts/compliance-check",
            key_info,
            len(payload.text),
            lambda: engine.check_compliance(payload.text),
        )

    @app.post("/v1/laws/summarize")
    def api_law_summarize(payload: LawSummarizeInput, key_info: dict = Depends(require_api_key)):
        return _run_keyed_endpoint(
            "/v1/laws/summarize",
            key_info,
            len(payload.text),
            lambda: engine.summarize_law(payload.text, law_title=payload.law_title, law_code=payload.law_code),
        )

    @app.post("/v1/laws/analyze-impact")
    def api_law_impact(payload: LawImpactInput, key_info: dict = Depends(require_api_key)):
        return _run_keyed_endpoint(
            "/v1/laws/analyze-impact",
            key_info,
            len(payload.law_text) + len(payload.contract_text),
            lambda: engine.analyze_law_impact_on_contract(
                payload.law_text,
                payload.contract_text,
                law_code=payload.law_code,
                law_title=payload.law_title,
            ),
        )

    @app.post("/v1/compliance/advise")
    def api_compliance_advise(payload: AdviseInput, key_info: dict = Depends(require_api_key)):
        chars = len(json.dumps(payload.items, ensure_ascii=False))
        return _run_keyed_endpoint(
            "/v1/compliance/advise",
            key_info,
            chars,
            lambda: engine.advise_compliance_items(payload.items),
        )

    @app.post("/v1/reports/executive-summary")
    def api_portfolio_report(payload: PortfolioReportInput, key_info: dict = Depends(require_api_key)):
        chars = len(json.dumps({"contracts": payload.contracts, "alerts": payload.alerts}, ensure_ascii=False))
        return _run_keyed_endpoint(
            "/v1/reports/executive-summary",
            key_info,
            chars,
            lambda: engine.generate_portfolio_report(payload.contracts, payload.alerts),
        )

    @app.post("/v1/declarations/audit")
    def api_declarations_audit(payload: DeclarationsAuditInput, key_info: dict = Depends(require_api_key)):
        chars = len(json.dumps(payload.declarations, ensure_ascii=False))
        return _run_keyed_endpoint(
            "/v1/declarations/audit",
            key_info,
            chars,
            lambda: engine.audit_mandatory_declarations(payload.declarations),
        )

    def _extract_uploaded_document(raw: bytes, filename: str) -> dict[str, Any]:
        if len(raw) > 10 * 1024 * 1024:
            raise HTTPException(status_code=413, detail="Tệp vượt quá giới hạn 10 MB.")
        try:
            extracted = extract_document_text(raw, filename)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        if not extracted["text"]:
            raise HTTPException(status_code=422, detail="Tệp không có nội dung văn bản (kể cả sau khi OCR).")
        return extracted

    @app.post("/v1/contracts/ingest")
    def api_ingest_contract(payload: IngestInput, key_info: dict = Depends(require_api_key)):
        return _run_keyed_endpoint(
            "/v1/contracts/ingest",
            key_info,
            len(payload.text),
            lambda: engine.ingest_document(payload.text, file_name=payload.file_name),
        )

    @app.post("/v1/contracts/ingest-file")
    async def api_ingest_contract_file(file: UploadFile = File(...), key_info: dict = Depends(require_api_key)):
        raw = await file.read()
        extracted = _extract_uploaded_document(raw, file.filename or "")

        def _do_ingest() -> dict[str, Any]:
            ingested = engine.ingest_document(extracted["text"], file_name=extracted["fileName"])
            return {
                **ingested,
                "format": extracted["format"],
                "usedOcr": extracted["usedOcr"],
                "pageCount": extracted["pageCount"],
                "ocrPages": extracted["ocrPages"],
                "text": extracted["text"],
            }

        return _run_keyed_endpoint(
            "/v1/contracts/ingest-file",
            key_info,
            len(extracted["text"]),
            _do_ingest,
        )

    @app.post("/v1/contracts/parse-clauses")
    def api_parse_clauses(payload: ContractTextInput, key_info: dict = Depends(require_api_key)):
        return _run_keyed_endpoint(
            "/v1/contracts/parse-clauses",
            key_info,
            len(payload.text),
            lambda: engine.parse_clauses(payload.text),
        )

    @app.post("/v1/contracts/draft-assist")
    def api_draft_assist(payload: DraftAssistInput, key_info: dict = Depends(require_api_key)):
        chars = len(payload.title) + len(payload.risky_clause) + len(payload.party_a) + len(payload.party_b)
        return _run_keyed_endpoint(
            "/v1/contracts/draft-assist",
            key_info,
            max(chars, 20),
            lambda: engine.draft_assist(
                mode=payload.mode,
                contract_type=payload.contract_type,
                title=payload.title,
                party_a=payload.party_a,
                mst_a=payload.mst_a,
                party_b=payload.party_b,
                mst_b=payload.mst_b,
                amount_vnd=payload.amount_vnd,
                duration_months=payload.duration_months,
                start_date=payload.start_date,
                risky_clause=payload.risky_clause,
            ),
        )

    @app.post("/v1/laws/scan-portfolio")
    def api_scan_law_portfolio(payload: PortfolioLawScanInput, key_info: dict = Depends(require_api_key)):
        chars = len(payload.law_text) + len(json.dumps(payload.contracts, ensure_ascii=False))
        return _run_keyed_endpoint(
            "/v1/laws/scan-portfolio",
            key_info,
            chars,
            lambda: engine.scan_law_portfolio(
                payload.law_text,
                payload.contracts,
                law_code=payload.law_code,
                law_title=payload.law_title,
            ),
        )

    @app.post("/v1/chat/assistant")
    def api_scoped_chat(payload: ScopedChatInput, key_info: dict = Depends(require_api_key)):
        chars = len(payload.message) + len(payload.contract_text) + len(payload.law_text)
        return _run_keyed_endpoint(
            "/v1/chat/assistant",
            key_info,
            chars,
            lambda: engine.chat_assistant(
                payload.message,
                contract_text=payload.contract_text,
                contract_title=payload.contract_title,
                law_text=payload.law_text,
                law_code=payload.law_code,
                law_title=payload.law_title,
                contracts=payload.contracts,
                alerts=payload.alerts,
                declarations=payload.declarations,
                current_page=payload.current_page,
            ),
        )

    @app.post("/v1/chat/completions")
    def api_chat_completions(payload: ChatCompletionInput, key_info: dict = Depends(require_api_key)):
        t0 = time.perf_counter()
        user_text = "\n".join(m.content for m in payload.messages if m.role == "user").strip()
        if len(user_text) < 10:
            raise HTTPException(status_code=422, detail="Tin nhắn user quá ngắn.")

        sys_text = " ".join(m.content.lower() for m in payload.messages if m.role == "system")
        task = payload.task
        if task == "auto":
            if "tuân thủ" in sys_text or "c01" in sys_text or "checklist" in sys_text:
                task = "compliance_check"
            elif "luật" in sys_text and "tóm tắt" in sys_text:
                task = "law_summarize"
            elif "rủi ro" in sys_text or "issues" in sys_text:
                task = "analyze_risk"
            elif "nghĩa vụ" in sys_text:
                task = "obligations"
            elif "phân loại" in sys_text and "tóm tắt" not in sys_text:
                task = "classify"
            else:
                task = "summarize"

        dispatch = {
            "analyze_risk": lambda: engine.analyze_risks(user_text),
            "classify": lambda: engine.classify_contract(user_text),
            "obligations": lambda: engine.extract_obligations(user_text),
            "compliance_check": lambda: engine.check_compliance(user_text),
            "law_summarize": lambda: engine.summarize_law(user_text),
            "summarize": lambda: engine.summarize_contract(user_text),
        }
        result = dispatch[task]()
        ms = (time.perf_counter() - t0) * 1000
        store.record_usage(
            api_key_id=key_info["id"],
            key_prefix=key_info["key_prefix"],
            endpoint="/v1/chat/completions",
            status_code=200,
            latency_ms=ms,
            input_chars=len(user_text),
        )
        return {
            "id": f"chatcmpl-lf-{int(time.time() * 1000)}",
            "object": "chat.completion",
            "model": engine.metrics.get("model_version", "legalflow-ml-v5.0-full"),
            "choices": [
                {
                    "index": 0,
                    "finish_reason": "stop",
                    "message": {
                        "role": "assistant",
                        "content": json.dumps(result, ensure_ascii=False),
                    },
                }
            ],
            "usage": {"latency_ms": round(ms, 2)},
        }

    # --- Web UI Admin Endpoints (Bat buoc xac thuc Admin Token) ---
    @app.get("/admin/metrics")
    def admin_metrics(_: None = Depends(require_admin_auth)):
        bucket = _read_custom_bucket(DATA_DIR)
        custom_counts = {k: len(v) for k, v in bucket.items()}
        return {
            "ready": engine.is_ready,
            "metrics": engine.metrics,
            "gatewayStats": store.get_stats(),
            "customCounts": custom_counts,
            "labels": {
                "contracts": {k: v["label_vi"] for k, v in CONTRACT_LABELS.items()},
                "clauses": {k: v["title"] for k, v in RISK_METADATA.items()},
                "clause_sections": CLAUSE_SECTION_LABELS,
                "obligations": OBLIGATION_LABELS,
                "law_domains": {k: v["field"] for k, v in LAW_DOMAIN_LABELS.items()},
                "compliance_criteria": COMPLIANCE_CRITERIA_WITH_OTHER,
                "party_roles": PARTY_ROLE_LABELS,
                "chat_intents": CHAT_INTENT_LABELS,
            },
        }

    @app.get("/admin/sample-contract")
    def admin_sample_contract(_: None = Depends(require_admin_auth)):
        sample_contracts = [
            {"id": "HD-01", "title": "Hợp đồng Thuê mặt bằng Cầu Giấy", "content": SAMPLE_CONTRACT_TEXT},
            {"id": "HD-02", "title": "Hợp đồng Dịch vụ Phần mềm SaaS", "content": SAMPLE_CONTRACT_V2_TEXT},
        ]
        return {
            "text": SAMPLE_CONTRACT_TEXT,
            "title": "Hợp đồng Thuê nhà Mẫu (Có lỗi kiểm thử)",
            "sampleV2": SAMPLE_CONTRACT_V2_TEXT,
            "sampleLaw": SAMPLE_LAW_TEXT,
            "sampleDraftJson": json.dumps({
                "mode": "draft",
                "contract_type": "SERVICE",
                "title": "Hợp đồng Cung cấp Dịch vụ Phần mềm Quản trị",
                "party_a": "Công ty Cổ phần Giải pháp Số Sao Việt",
                "mst_a": "0109554433",
                "party_b": "Công ty TNHH Bất động sản An Bình",
                "mst_b": "0108899112",
                "amount_vnd": 120000000,
                "duration_months": 12,
                "start_date": "01/01/2027",
            }, ensure_ascii=False, indent=2),
            "sampleRiskyClause": "Nếu chậm thanh toán quá 03 ngày, Bên B phải chịu phạt vi phạm 20% tổng giá trị hợp đồng và mất 100% tiền đặt cọc.",
            "sampleLawScanContractsJson": json.dumps(sample_contracts, ensure_ascii=False, indent=2),
            "sampleAlertsJson": json.dumps(SAMPLE_ALERTS_JSON, ensure_ascii=False, indent=2),
            "sampleReportJson": json.dumps({"contracts": sample_contracts, "alerts": SAMPLE_ALERTS_JSON}, ensure_ascii=False, indent=2),
            "sampleDeclarationsJson": json.dumps([
                {
                    "declarationCode": "DEC-2026-T11-GTGT",
                    "title": "Tờ khai Thuế Giá trị gia tăng (Mẫu 01/GTGT) Tháng 11/2026",
                    "category": "tax",
                    "daysRemaining": -2,
                    "missingDocs": ["File XML tờ khai 01/GTGT xuất từ HTKK"],
                },
                {
                    "declarationCode": "DEC-2026-BHXH-D02",
                    "title": "Báo tăng lao động BHXH (Mẫu D02-LT)",
                    "category": "insurance",
                    "daysRemaining": 12,
                    "missingDocs": [],
                },
            ], ensure_ascii=False, indent=2),
        }

    @app.get("/admin/keys")
    def admin_list_keys(_: None = Depends(require_admin_auth)):
        return {"keys": store.list_keys()}

    @app.post("/admin/keys")
    def admin_create_key(payload: CreateKeyInput, _: None = Depends(require_admin_auth)):
        created = store.create_key(payload.name, payload.rate_limit_per_min)
        return {"ok": True, "key": created}

    @app.patch("/admin/keys/{key_id}")
    def admin_toggle_key(key_id: int, payload: ToggleKeyInput, _: None = Depends(require_admin_auth)):
        updated = store.set_key_active(key_id, payload.is_active)
        if not updated:
            raise HTTPException(status_code=404, detail="Không tìm thấy API Key.")
        return {"ok": True, "key": updated}

    @app.delete("/admin/keys/{key_id}")
    def admin_delete_key(key_id: int, _: None = Depends(require_admin_auth)):
        ok = store.delete_key(key_id)
        if not ok:
            raise HTTPException(status_code=404, detail="Không tìm thấy API Key.")
        return {"ok": True}

    @app.get("/admin/logs")
    def admin_logs(limit: int = 40, _: None = Depends(require_admin_auth)):
        return {"logs": store.get_recent_logs(limit)}

    @app.post("/admin/playground")
    def admin_playground(payload: PlaygroundInput, _: None = Depends(require_admin_auth)):
        t0 = time.perf_counter()
        try:
            if payload.task == "wf01_ingest":
                data = engine.ingest_document(payload.text, file_name=payload.title or "hop-dong.txt")
            elif payload.task == "wf02_parse":
                data = engine.parse_clauses(payload.text)
            elif payload.task == "analyze_risk":
                data = engine.analyze_risks(payload.text)
            elif payload.task == "wf04_draft":
                raw_a = payload.text.strip()
                raw_b = payload.text_b.strip()
                if raw_a.startswith("{"):
                    cfg = json.loads(raw_a)
                    draft_res = engine.draft_assist(
                        mode=str(cfg.get("mode", "draft")),
                        contract_type=str(cfg.get("contract_type", "SERVICE")),
                        title=str(cfg.get("title", "")),
                        party_a=str(cfg.get("party_a", "Bên A")),
                        mst_a=str(cfg.get("mst_a", "0101234567")),
                        party_b=str(cfg.get("party_b", "Bên B")),
                        mst_b=str(cfg.get("mst_b", "0309876543")),
                        amount_vnd=int(cfg.get("amount_vnd", 100_000_000)),
                        duration_months=int(cfg.get("duration_months", 12)),
                        start_date=str(cfg.get("start_date", "01/01/2027")),
                        risky_clause=str(cfg.get("risky_clause", "")),
                    )
                    if raw_b:
                        rw = engine.draft_assist(mode="rewrite", risky_clause=raw_b)
                        data = {**draft_res, "rewriteResult": rw}
                    else:
                        data = draft_res
                elif raw_b:
                    data = engine.draft_assist(mode="rewrite", risky_clause=raw_b)
                else:
                    data = engine.draft_assist(mode="rewrite", risky_clause=raw_a)
            elif payload.task == "classify":
                data = engine.classify_contract(payload.text)
            elif payload.task == "obligations":
                data = engine.extract_obligations(payload.text, our_side=payload.our_side)
            elif payload.task == "compliance_check":
                data = engine.check_compliance(payload.text)
            elif payload.task == "compare":
                if len(payload.text_b.strip()) < 10:
                    raise ValueError("Cần nhập nội dung phiên bản V2 ở ô bên dưới để so sánh.")
                data = engine.compare_versions(payload.text, payload.text_b)
            elif payload.task == "law_summarize":
                data = engine.summarize_law(payload.text, law_title=payload.title)
            elif payload.task == "law_impact":
                if len(payload.text_b.strip()) < 15:
                    raise ValueError("Cần nhập nội dung Hợp đồng cần đối chiếu ở ô bên dưới.")
                data = engine.analyze_law_impact_on_contract(payload.text, payload.text_b, law_title=payload.title)
            elif payload.task == "wf09_scan":
                if len(payload.text_b.strip()) < 15:
                    raise ValueError("Cần nhập Danh sách Hợp đồng JSON ở ô bên dưới để quét hàng loạt.")
                parsed_c = json.loads(payload.text_b)
                if not isinstance(parsed_c, list):
                    parsed_c = [parsed_c]
                data = engine.scan_law_portfolio(payload.text, parsed_c, law_title=payload.title)
            elif payload.task == "advise":
                try:
                    parsed_items = json.loads(payload.text)
                    if not isinstance(parsed_items, list):
                        parsed_items = [{"title": payload.text, "category": "compliance", "severity": "critical"}]
                except Exception:
                    parsed_items = [{"title": ln["text"], "category": "compliance", "severity": "critical"} for ln in split_lines(payload.text)]
                data = engine.advise_compliance_items(parsed_items)
            elif payload.task == "wf12_report":
                try:
                    parsed_obj = json.loads(payload.text)
                except Exception:
                    parsed_obj = {"contracts": [{"id": "HD-1", "title": "HĐ Mẫu"}], "alerts": [{"title": ln["text"], "severity": "critical", "status": "new"} for ln in split_lines(payload.text)]}
                if isinstance(parsed_obj, list):
                    parsed_obj = {"contracts": [{"id": "HD-1", "title": "HĐ Mẫu"}], "alerts": parsed_obj}
                data = engine.generate_portfolio_report(parsed_obj.get("contracts", []), parsed_obj.get("alerts", []))
            elif payload.task == "wf14_audit":
                try:
                    parsed_decs = json.loads(payload.text)
                    if not isinstance(parsed_decs, list):
                        parsed_decs = [parsed_decs]
                except Exception:
                    parsed_decs = [{"declarationCode": f"DEC-{idx}", "title": ln["text"], "daysRemaining": 3, "missingDocs": []} for idx, ln in enumerate(split_lines(payload.text), start=1)]
                data = engine.audit_mandatory_declarations(parsed_decs)
            else:
                data = engine.summarize_contract(payload.text, title=payload.title)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

        ms = (time.perf_counter() - t0) * 1000
        store.record_usage(
            api_key_id=None,
            key_prefix="web-playground",
            endpoint=f"/playground/{payload.task}",
            status_code=200,
            latency_ms=ms,
            input_chars=len(payload.text) + len(payload.text_b),
        )
        return {"ok": True, "task": payload.task, "latencyMs": round(ms, 2), "data": data}

    @app.post("/admin/chat")
    def admin_chat(payload: ScopedChatInput, _: None = Depends(require_admin_auth)):
        t0 = time.perf_counter()
        try:
            data = engine.chat_assistant(
                payload.message,
                contract_text=payload.contract_text,
                contract_title=payload.contract_title,
                law_text=payload.law_text,
                law_code=payload.law_code,
                law_title=payload.law_title,
                contracts=payload.contracts,
                alerts=payload.alerts,
                declarations=payload.declarations,
                current_page=payload.current_page,
            )
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        ms = (time.perf_counter() - t0) * 1000
        store.record_usage(
            api_key_id=None,
            key_prefix="web-chatbox",
            endpoint="/admin/chat",
            status_code=200,
            latency_ms=ms,
            input_chars=len(payload.message) + len(payload.contract_text) + len(payload.law_text),
        )
        return {"ok": True, "latencyMs": round(ms, 2), "data": data}

    @app.post("/admin/dataset/sample")
    def admin_add_sample(payload: CustomSampleInput, _: None = Depends(require_admin_auth)):
        valid_sets = _valid_label_sets()
        if payload.label not in valid_sets[payload.task]:
            raise HTTPException(status_code=400, detail=f"Nhãn '{payload.label}' không hợp lệ cho {payload.task}.")
        _, counts = _append_custom_samples(DATA_DIR, payload.task, [{"text": payload.text, "label": payload.label}])
        return {"ok": True, "customCounts": counts}

    @app.post("/admin/upload-extract")
    async def admin_upload_extract(file: UploadFile = File(...), _: None = Depends(require_admin_auth)):
        raw = await file.read()
        extracted = _extract_uploaded_document(raw, file.filename or "")
        return {
            "ok": True,
            **extracted,
            "lineCount": len(split_lines(extracted["text"])),
        }

    @app.post("/admin/dataset/draft-label")
    def admin_draft_label(payload: DraftLabelInput, _: None = Depends(require_admin_auth)):
        engine._require_ready()
        lines = [item for item in split_lines(payload.text) if len(item["text"]) >= 12][:120]
        if not lines:
            raise HTTPException(status_code=422, detail="Không có dòng nào đủ dài (tối thiểu 12 ký tự).")
        model_map = {
            "clauses": engine.clause_model,
            "clause_sections": engine.clause_section_model,
            "obligations": engine.obligation_model,
            "law_domains": engine.law_domain_model,
            "compliance_criteria": engine.compliance_model,
            "party_roles": engine.party_role_model,
            "chat_intents": engine.chat_intent_model,
        }
        model = model_map[payload.task]
        texts = [item["text"] for item in lines]
        with engine._lock:
            probs_matrix = model.predict_proba(texts)
            classes = list(model.classes_)
        drafts = []
        for item, probs in zip(lines, probs_matrix):
            best_idx = int(probs.argmax())
            drafts.append({
                "line": item["line"],
                "text": item["text"],
                "predicted_label": str(classes[best_idx]),
                "confidence": round(float(probs[best_idx]), 4),
            })
        return {"ok": True, "task": payload.task, "items": drafts}

    @app.post("/admin/dataset/batch")
    def admin_add_batch_samples(payload: BatchSamplesInput, _: None = Depends(require_admin_auth)):
        added, counts = _append_custom_samples(DATA_DIR, payload.task, payload.items)
        return {"ok": True, "added": added, "customCounts": counts}

    @app.post("/admin/retrain")
    def admin_retrain(_: None = Depends(require_admin_auth)):
        metrics = engine.retrain_and_reload(rebuild_base_dataset=False)
        return {"ok": True, "metrics": metrics}

    return app


app = create_app()
