"""ONNX Multilingual-E5-Small Embedder nhe cho CPU (khong can PyTorch/GPU)."""

from __future__ import annotations

import os
import threading
from pathlib import Path
from typing import Iterable

import numpy as np
import onnxruntime as ort
from huggingface_hub import hf_hub_download
from sklearn.base import BaseEstimator, TransformerMixin
from tokenizers import Tokenizer

DEFAULT_E5_DIR = Path(__file__).resolve().parent.parent / "models" / "e5_onnx"
E5_REPO_ID = "Xenova/multilingual-e5-small"


def ensure_e5_onnx_files(model_dir: Path | str | None = None) -> tuple[Path, Path]:
    target = Path(model_dir or DEFAULT_E5_DIR)
    target.mkdir(parents=True, exist_ok=True)
    onnx_local = target / "onnx" / "model_quantized.onnx"
    tok_local = target / "tokenizer.json"

    if not onnx_local.exists():
        hf_hub_download(repo_id=E5_REPO_ID, filename="onnx/model_quantized.onnx", local_dir=str(target))
    if not tok_local.exists():
        hf_hub_download(repo_id=E5_REPO_ID, filename="tokenizer.json", local_dir=str(target))
    return onnx_local, tok_local


class _E5Runtime:
    _instance = None
    _init_lock = threading.Lock()

    def __init__(self, model_dir: Path | str | None = None):
        onnx_path, tok_path = ensure_e5_onnx_files(model_dir)
        self.tokenizer = Tokenizer.from_file(str(tok_path))
        max_len = min(max(int(os.getenv("E5_MAX_LENGTH", "256")), 160), 512)
        self.tokenizer.enable_truncation(max_length=max_len)
        self.tokenizer.enable_padding(pad_id=1, pad_token="<pad>")

        opts = ort.SessionOptions()
        opts.intra_op_num_threads = 4
        opts.inter_op_num_threads = 1
        self.session = ort.InferenceSession(str(onnx_path), sess_options=opts, providers=["CPUExecutionProvider"])
        self.input_names = {i.name for i in self.session.get_inputs()}
        self._run_lock = threading.Lock()

    @classmethod
    def get_shared(cls, model_dir: Path | str | None = None) -> "_E5Runtime":
        with cls._init_lock:
            if cls._instance is None:
                cls._instance = cls(model_dir)
            return cls._instance

    def encode(self, texts: Iterable[str], prefix: str = "passage: ", batch_size: int = 32) -> np.ndarray:
        items = [f"{prefix}{t}" if prefix else str(t) for t in texts]
        if not items:
            return np.zeros((0, 384), dtype=np.float32)

        chunks: list[np.ndarray] = []
        for start in range(0, len(items), batch_size):
            batch = items[start : start + batch_size]
            encodings = self.tokenizer.encode_batch(batch)
            input_ids = np.array([e.ids for e in encodings], dtype=np.int64)
            attention_mask = np.array([e.attention_mask for e in encodings], dtype=np.int64)

            feeds = {"input_ids": input_ids, "attention_mask": attention_mask}
            if "token_type_ids" in self.input_names:
                feeds["token_type_ids"] = np.zeros_like(input_ids, dtype=np.int64)

            with self._run_lock:
                outputs = self.session.run(None, feeds)

            token_emb = outputs[0]  # (batch, seq_len, 384)
            mask = attention_mask[:, :, None].astype(np.float32)
            pooled = (token_emb * mask).sum(axis=1) / np.clip(mask.sum(axis=1), 1e-9, None)
            norms = np.linalg.norm(pooled, axis=1, keepdims=True)
            normalized = pooled / np.clip(norms, 1e-12, None)
            chunks.append(normalized.astype(np.float32))

        return np.vstack(chunks)


class E5Embedder(BaseEstimator, TransformerMixin):
    """Transformer tuong thich scikit-learn de nhung van ban tieng Viet qua ONNX."""

    def __init__(self, prefix: str = "passage: ", batch_size: int = 32):
        self.prefix = prefix
        self.batch_size = batch_size

    def fit(self, X, y=None):  # noqa: N803
        return self

    def transform(self, X):  # noqa: N803
        rt = _E5Runtime.get_shared()
        return rt.encode(list(X), prefix=self.prefix, batch_size=self.batch_size)


def encode_normalized(texts: Iterable[str], prefix: str = "passage: ", batch_size: int = 32) -> np.ndarray:
    """Ma hoa vector chuan hoa L2 qua session ONNX dung chung."""
    rt = _E5Runtime.get_shared()
    return rt.encode(list(texts), prefix=prefix, batch_size=batch_size)


def warmup_e5() -> None:
    """Lam nong ONNX Runtime luc khoi dong de giam do tre request dau tien."""
    rt = _E5Runtime.get_shared()
    rt.encode(["khởi động mô hình ngữ nghĩa pháp lý tiếng Việt"], prefix="query: ")
