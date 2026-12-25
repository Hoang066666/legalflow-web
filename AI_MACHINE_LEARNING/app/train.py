"""Huan luyen & so sanh A/B: TF-IDF vs ONNX Multilingual-E5 Embedding vs Hybrid."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import joblib
import numpy as np
from scipy.sparse import csr_matrix, hstack
from sklearn.calibration import CalibratedClassifierCV
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics import accuracy_score, classification_report, confusion_matrix, f1_score
from sklearn.model_selection import StratifiedKFold, cross_val_score, train_test_split
from sklearn.pipeline import FeatureUnion, Pipeline
from sklearn.svm import LinearSVC

from .chatbot_knowledge import CHAT_INTENT_LABELS, build_chatbot_intent_dataset
from .dataset_builder import (
    CONTRACT_LABELS,
    OBLIGATION_LABELS,
    RISK_METADATA,
    build_and_save_datasets,
)
from .embeddings import E5Embedder
from .golden_eval import run_workflow_benchmark, save_golden_eval
from .independent_eval import run_independent_benchmark
from .legal_knowledge import (
    CLAUSE_SECTION_LABELS,
    COMPLIANCE_CRITERIA_WITH_OTHER,
    LAW_DOMAIN_LABELS,
    PARTY_ROLE_LABELS,
    build_and_save_v3_datasets,
)
from .rules import normalize_text

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
MODELS_DIR = BASE_DIR / "models"


def _build_feature_union(mode: str) -> FeatureUnion:
    word_tfidf = TfidfVectorizer(lowercase=True, ngram_range=(1, 2), min_df=2, sublinear_tf=True)
    char_tfidf = TfidfVectorizer(lowercase=True, analyzer="char_wb", ngram_range=(3, 5), min_df=2, sublinear_tf=True)

    if mode == "tfidf":
        return FeatureUnion([("word_tfidf", word_tfidf), ("char_tfidf", char_tfidf)])
    if mode == "e5_onnx":
        return FeatureUnion([("e5", E5Embedder(prefix="passage: "))])
    if mode == "hybrid_tfidf_e5":
        return FeatureUnion(
            transformer_list=[
                ("word_tfidf", word_tfidf),
                ("char_tfidf", char_tfidf),
                ("e5", E5Embedder(prefix="passage: ")),
            ],
            transformer_weights={"word_tfidf": 1.0, "char_tfidf": 1.0, "e5": 1.6},
        )
    raise ValueError(f"Unknown feature mode: {mode}")


def _build_classifier() -> CalibratedClassifierCV:
    return CalibratedClassifierCV(
        estimator=LinearSVC(C=1.2, class_weight="balanced", random_state=42),
        cv=3,
        method="sigmoid",
    )


def _deduplicate(rows: list[dict[str, str]]) -> list[dict[str, str]]:
    seen: set[str] = set()
    clean: list[dict[str, str]] = []
    for row in rows:
        txt = normalize_text(row.get("text", ""))
        lbl = str(row.get("label", "")).strip()
        if not txt or not lbl:
            continue
        key = txt.lower()
        if key in seen:
            continue
        seen.add(key)
        clean.append({"text": txt, "label": lbl})
    return clean


def _load_custom_samples(task_name: str) -> list[dict[str, str]]:
    custom_path = DATA_DIR / "custom_samples.json"
    if not custom_path.exists():
        return []
    try:
        payload = json.loads(custom_path.read_text(encoding="utf-8"))
        rows = payload.get(task_name, [])
        return rows if isinstance(rows, list) else []
    except Exception:
        return []


def _slice_features(mode: str, X_tfidf_all, X_e5_all: np.ndarray | None, indices: list[int] | np.ndarray):
    if mode == "tfidf":
        return X_tfidf_all[indices]
    if mode == "e5_onnx":
        assert X_e5_all is not None
        return X_e5_all[indices]
    assert X_e5_all is not None
    return hstack([X_tfidf_all[indices], csr_matrix(X_e5_all[indices] * 1.6)]).tocsr()


def _train_and_benchmark_task(
    *,
    task_name: str,
    dataset_path: Path,
    golden_rows: list[dict[str, str]],
    model_path: Path,
    valid_labels: set[str],
    enable_embeddings: bool = True,
) -> dict[str, Any]:
    raw_rows = json.loads(dataset_path.read_text(encoding="utf-8"))
    custom_rows = _load_custom_samples(task_name)
    rows = _deduplicate([*raw_rows, *custom_rows])
    rows = [r for r in rows if r["label"] in valid_labels]

    texts = [r["text"] for r in rows]
    labels = [r["label"] for r in rows]
    sorted_labels = sorted(valid_labels)

    golden_clean = [
        {"text": normalize_text(r["text"]), "label": r["label"]}
        for r in golden_rows
        if r.get("label") in valid_labels and normalize_text(r.get("text", ""))
    ]
    g_texts = [r["text"] for r in golden_clean]
    g_labels = [r["label"] for r in golden_clean]

    idx_all = np.arange(len(texts))
    idx_train, idx_test, y_train, y_test = train_test_split(
        idx_all, labels, test_size=0.2, random_state=42, stratify=labels
    )

    # Precompute E5 embeddings ONCE per task so A/B comparison runs in seconds
    X_e5_train_all = None
    X_e5_golden = None
    modes = ["tfidf"]
    if enable_embeddings:
        e5 = E5Embedder(prefix="passage: ")
        X_e5_train_all = e5.transform(texts)
        X_e5_golden = e5.transform(g_texts) if g_texts else np.zeros((0, 384), dtype=np.float32)
        modes = ["tfidf", "e5_onnx", "hybrid_tfidf_e5"]

    ab_results: dict[str, dict[str, Any]] = {}
    best_mode = "tfidf"
    best_golden_score = -1.0
    best_eval_details: dict[str, Any] = {}

    for mode in modes:
        tfidf_feat = _build_feature_union("tfidf")
        X_tfidf_train = tfidf_feat.fit_transform([texts[i] for i in idx_train])
        X_tfidf_test = tfidf_feat.transform([texts[i] for i in idx_test])
        X_tfidf_golden = tfidf_feat.transform(g_texts) if g_texts else None

        if mode == "tfidf":
            X_tr, X_te, X_g = X_tfidf_train, X_tfidf_test, X_tfidf_golden
        elif mode == "e5_onnx":
            X_tr = X_e5_train_all[idx_train]
            X_te = X_e5_train_all[idx_test]
            X_g = X_e5_golden
        else:
            X_tr = hstack([X_tfidf_train, csr_matrix(X_e5_train_all[idx_train] * 1.6)]).tocsr()
            X_te = hstack([X_tfidf_test, csr_matrix(X_e5_train_all[idx_test] * 1.6)]).tocsr()
            X_g = hstack([X_tfidf_golden, csr_matrix(X_e5_golden * 1.6)]).tocsr() if g_texts else None

        clf = _build_classifier()
        clf.fit(X_tr, y_train)
        y_pred_test = clf.predict(X_te)
        split_acc = float(accuracy_score(y_test, y_pred_test))
        split_f1 = float(f1_score(y_test, y_pred_test, average="macro"))

        g_acc = 0.0
        g_f1 = 0.0
        g_cm: list[list[int]] = []
        g_errors: list[dict[str, Any]] = []
        g_report: dict[str, Any] = {}

        if X_g is not None and g_texts:
            y_pred_g = clf.predict(X_g)
            probs_g = clf.predict_proba(X_g)
            g_acc = float(accuracy_score(g_labels, y_pred_g))
            g_f1 = float(f1_score(g_labels, y_pred_g, average="macro"))
            g_cm = confusion_matrix(g_labels, y_pred_g, labels=sorted_labels).tolist()
            g_report = classification_report(g_labels, y_pred_g, labels=sorted_labels, output_dict=True, zero_division=0)
            for idx_g, (txt, exp, pred, pr) in enumerate(zip(g_texts, g_labels, y_pred_g, probs_g)):
                if exp != pred:
                    g_errors.append({
                        "index": idx_g + 1,
                        "text": txt,
                        "expected": exp,
                        "predicted": str(pred),
                        "confidence": round(float(np.max(pr)), 4),
                    })

        ab_results[mode] = {
            "split_accuracy": round(split_acc, 4),
            "split_f1_macro": round(split_f1, 4),
            "golden_accuracy": round(g_acc, 4),
            "golden_f1_macro": round(g_f1, 4),
            "golden_error_count": len(g_errors),
        }

        # Uu tien mo hinh dat diem cao nhat tren bo de doc lap (neu hoa uu tien hybrid)
        rank_score = g_f1 + (0.0005 if mode == "hybrid_tfidf_e5" else 0.0)
        if rank_score > best_golden_score:
            best_golden_score = rank_score
            best_mode = mode
            best_eval_details = {
                "split_accuracy": round(split_acc, 4),
                "split_f1_macro": round(split_f1, 4),
                "golden_accuracy": round(g_acc, 4),
                "golden_f1_macro": round(g_f1, 4),
                "confusion_matrix": {"labels": sorted_labels, "matrix": g_cm},
                "golden_errors": g_errors[:25],
                "per_class": {
                    k: {
                        "precision": round(float(v["precision"]), 4),
                        "recall": round(float(v["recall"]), 4),
                        "f1": round(float(v["f1-score"]), 4),
                        "support": int(v["support"]),
                    }
                    for k, v in g_report.items()
                    if k in valid_labels
                },
            }

    # 5-fold CV khong ro ri du lieu (fit TF-IDF ben trong tung fold; E5 ONNX la pretrained dong bang)
    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    if best_mode == "tfidf":
        cv_scores = cross_val_score(
            Pipeline([("features", _build_feature_union("tfidf")), ("clf", _build_classifier())]),
            texts,
            labels,
            cv=cv,
            scoring="f1_macro",
        )
    elif best_mode == "e5_onnx":
        cv_scores = cross_val_score(_build_classifier(), X_e5_train_all, labels, cv=cv, scoring="f1_macro")
    else:
        assert X_e5_train_all is not None
        fold_scores: list[float] = []
        labels_arr = np.array(labels)
        for tr_idx, va_idx in cv.split(texts, labels_arr):
            tfidf_fold = _build_feature_union("tfidf")
            X_tr_tf = tfidf_fold.fit_transform([texts[i] for i in tr_idx])
            X_va_tf = tfidf_fold.transform([texts[i] for i in va_idx])
            X_tr_fold = hstack([X_tr_tf, csr_matrix(X_e5_train_all[tr_idx] * 1.6)]).tocsr()
            X_va_fold = hstack([X_va_tf, csr_matrix(X_e5_train_all[va_idx] * 1.6)]).tocsr()
            fold_clf = _build_classifier()
            fold_clf.fit(X_tr_fold, labels_arr[tr_idx])
            preds_fold = fold_clf.predict(X_va_fold)
            fold_scores.append(float(f1_score(labels_arr[va_idx], preds_fold, average="macro")))
        cv_scores = np.array(fold_scores, dtype=np.float64)

    final_pipe = Pipeline([("features", _build_feature_union(best_mode)), ("clf", _build_classifier())])
    final_pipe.fit(texts, labels)
    joblib.dump(final_pipe, model_path)

    class_counts: dict[str, int] = {}
    for lbl in labels:
        class_counts[lbl] = class_counts.get(lbl, 0) + 1

    return {
        "task": task_name,
        "selected_architecture": best_mode,
        "ab_comparison": ab_results,
        "model_file": model_path.name,
        "total_unique_samples": len(rows),
        "custom_samples_added": len(custom_rows),
        "train_size": len(idx_train),
        "test_size": len(idx_test),
        "golden_size": len(g_texts),
        "accuracy": best_eval_details["split_accuracy"],
        "f1_macro": best_eval_details["split_f1_macro"],
        "golden_accuracy": best_eval_details["golden_accuracy"],
        "golden_f1_macro": best_eval_details["golden_f1_macro"],
        "cv5_f1_mean": round(float(cv_scores.mean()), 4),
        "cv5_f1_std": round(float(cv_scores.std()), 4),
        "confusion_matrix": best_eval_details["confusion_matrix"],
        "golden_errors": best_eval_details["golden_errors"],
        "class_counts": class_counts,
        "per_class": best_eval_details["per_class"],
    }


def train_all_models(rebuild_base_dataset: bool = False, enable_embeddings: bool = True) -> dict[str, Any]:
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    DATA_DIR.mkdir(parents=True, exist_ok=True)

    contracts_file = DATA_DIR / "contracts_dataset.json"
    clauses_file = DATA_DIR / "clauses_risk_dataset.json"
    obligations_file = DATA_DIR / "obligations_dataset.json"
    law_domains_file = DATA_DIR / "law_domains_dataset.json"
    compliance_file = DATA_DIR / "compliance_criteria_dataset.json"
    party_roles_file = DATA_DIR / "party_roles_dataset.json"
    clause_sections_file = DATA_DIR / "clause_sections_dataset.json"
    chat_intents_file = DATA_DIR / "chatbot_intents_dataset.json"
    golden_file = DATA_DIR / "golden_eval.json"

    if rebuild_base_dataset or not (contracts_file.exists() and clauses_file.exists() and obligations_file.exists()):
        build_and_save_datasets(seed=42, output_dir=DATA_DIR)
    if rebuild_base_dataset or not (law_domains_file.exists() and compliance_file.exists() and party_roles_file.exists() and clause_sections_file.exists()):
        build_and_save_v3_datasets(seed=42, output_dir=DATA_DIR)
    if rebuild_base_dataset or not chat_intents_file.exists():
        build_chatbot_intent_dataset(seed=42, data_dir=DATA_DIR)
    if rebuild_base_dataset or not golden_file.exists():
        save_golden_eval(output_dir=DATA_DIR)

    golden_data = json.loads(golden_file.read_text(encoding="utf-8"))

    contract_metrics = _train_and_benchmark_task(
        task_name="contracts",
        dataset_path=contracts_file,
        golden_rows=golden_data.get("contracts", []),
        model_path=MODELS_DIR / "contract_classifier.joblib",
        valid_labels=set(CONTRACT_LABELS.keys()),
        enable_embeddings=enable_embeddings,
    )
    clause_metrics = _train_and_benchmark_task(
        task_name="clauses",
        dataset_path=clauses_file,
        golden_rows=golden_data.get("clauses", []),
        model_path=MODELS_DIR / "clause_risk_classifier.joblib",
        valid_labels=set(RISK_METADATA.keys()),
        enable_embeddings=enable_embeddings,
    )
    obligation_metrics = _train_and_benchmark_task(
        task_name="obligations",
        dataset_path=obligations_file,
        golden_rows=golden_data.get("obligations", []),
        model_path=MODELS_DIR / "obligation_classifier.joblib",
        valid_labels=set(OBLIGATION_LABELS.keys()),
        enable_embeddings=enable_embeddings,
    )
    law_domain_metrics = _train_and_benchmark_task(
        task_name="law_domains",
        dataset_path=law_domains_file,
        golden_rows=golden_data.get("law_domains", []),
        model_path=MODELS_DIR / "law_domain_classifier.joblib",
        valid_labels=set(LAW_DOMAIN_LABELS.keys()),
        enable_embeddings=enable_embeddings,
    )
    compliance_metrics = _train_and_benchmark_task(
        task_name="compliance_criteria",
        dataset_path=compliance_file,
        golden_rows=golden_data.get("compliance_criteria", []),
        model_path=MODELS_DIR / "compliance_criterion_classifier.joblib",
        valid_labels=set(COMPLIANCE_CRITERIA_WITH_OTHER.keys()),
        enable_embeddings=enable_embeddings,
    )
    party_role_metrics = _train_and_benchmark_task(
        task_name="party_roles",
        dataset_path=party_roles_file,
        golden_rows=golden_data.get("party_roles", []),
        model_path=MODELS_DIR / "party_role_classifier.joblib",
        valid_labels=set(PARTY_ROLE_LABELS.keys()),
        enable_embeddings=enable_embeddings,
    )
    clause_section_metrics = _train_and_benchmark_task(
        task_name="clause_sections",
        dataset_path=clause_sections_file,
        golden_rows=golden_data.get("clause_sections", []),
        model_path=MODELS_DIR / "clause_section_classifier.joblib",
        valid_labels=set(CLAUSE_SECTION_LABELS.keys()),
        enable_embeddings=enable_embeddings,
    )
    chat_intent_metrics = _train_and_benchmark_task(
        task_name="chat_intents",
        dataset_path=chat_intents_file,
        golden_rows=golden_data.get("chat_intents", []),
        model_path=MODELS_DIR / "chatbot_intent_classifier.joblib",
        valid_labels=set(CHAT_INTENT_LABELS.keys()),
        enable_embeddings=enable_embeddings,
    )

    metrics = {
        "model_version": "legalflow-ml-v5.2-chat",
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "algorithm": "A/B Selected: TF-IDF / Multilingual-E5 ONNX / Hybrid FeatureUnion + Calibrated LinearSVC + LegalFlow Rule Engine (R01-R13)",
        "tasks": {
            "contract_classifier": contract_metrics,
            "clause_risk_classifier": clause_metrics,
            "obligation_classifier": obligation_metrics,
            "law_domain_classifier": law_domain_metrics,
            "compliance_criterion_classifier": compliance_metrics,
            "party_role_classifier": party_role_metrics,
            "clause_section_classifier": clause_section_metrics,
            "chatbot_intent_classifier": chat_intent_metrics,
        },
    }
    (MODELS_DIR / "metrics.json").write_text(
        json.dumps(metrics, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    from .inference import LegalFlowAIEngine

    eval_engine = LegalFlowAIEngine(models_dir=MODELS_DIR)
    metrics["workflow_benchmark"] = run_workflow_benchmark(eval_engine)
    metrics["independent_benchmark"] = run_independent_benchmark(eval_engine)
    (MODELS_DIR / "metrics.json").write_text(
        json.dumps(metrics, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    return metrics


if __name__ == "__main__":
    result = train_all_models(rebuild_base_dataset=True, enable_embeddings=True)
    print(json.dumps(result, ensure_ascii=False, indent=2))
