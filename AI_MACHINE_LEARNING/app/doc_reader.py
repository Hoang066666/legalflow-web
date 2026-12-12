"""Doc tai lieu TXT, DOCX, PDF (text + scan) va anh PNG/JPG bang PyMuPDF + RapidOCR + VietOCR ONNX."""

from __future__ import annotations

import io
import json
import math
import threading
from pathlib import Path
from typing import Any

import docx
import numpy as np
import onnxruntime as ort
import pymupdf
from PIL import Image

from .rules import normalize_text

MODELS_DIR = Path(__file__).resolve().parent.parent / "models"
VIETOCR_DIR = MODELS_DIR / "vietocr_onnx"

SUPPORTED_IMAGE_EXTS = (".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tif", ".tiff")
SUPPORTED_TEXT_EXTS = (".txt", ".md", ".csv")


class _VietnameseOcrSingleton:
    """Lazy loader cho bo tach dong RapidOCR + VietOCR ONNX (khong can PyTorch)."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._det = None
        self._enc = None
        self._dec = None
        self._vocab: str = ""
        self._fallback_full = None

    def _ensure_loaded(self) -> None:
        if self._det is not None:
            return
        with self._lock:
            if self._det is not None:
                return
            from rapidocr import RapidOCR

            if (VIETOCR_DIR / "vgg_encoder.onnx").exists() and (VIETOCR_DIR / "vgg_decoder.onnx").exists():
                self._det = RapidOCR(params={"Global.use_det": True, "Global.use_cls": False, "Global.use_rec": False})
                self._enc = ort.InferenceSession(str(VIETOCR_DIR / "vgg_encoder.onnx"), providers=["CPUExecutionProvider"])
                self._dec = ort.InferenceSession(str(VIETOCR_DIR / "vgg_decoder.onnx"), providers=["CPUExecutionProvider"])
                self._vocab = json.loads((VIETOCR_DIR / "vocab.json").read_text(encoding="utf-8"))
            else:
                self._det = RapidOCR()
                self._fallback_full = self._det

    def _decode_crop(self, crop: Image.Image) -> str:
        assert self._enc is not None and self._dec is not None
        w, h = crop.size
        if w < 4 or h < 4:
            return ""
        new_w = max(32, int(math.ceil((32 * w / max(1, h)) / 10.0) * 10))
        # Cat ngang tai khe khoang trang giua cac tu de khong vuot gioi han chieu rong 512px cua VietOCR
        if new_w > 460 and w > 80:
            gray = np.asarray(crop.convert("L"), dtype=np.float32)
            dark = 255.0 - gray
            col_dark = dark.mean(axis=0)
            smooth = np.convolve(col_dark, np.ones(5, dtype=np.float32) / 5.0, mode="same")
            lo, hi = int(w * 0.35), int(w * 0.65)
            split_x = lo + int(np.argmin(smooth[lo:hi]))
            left_txt = self._decode_crop(crop.crop((0, 0, split_x, h)))
            right_txt = self._decode_crop(crop.crop((split_x, 0, w, h)))
            return normalize_text(f"{left_txt} {right_txt}")

        resized = crop.resize((new_w, 32), Image.Resampling.LANCZOS)
        arr = (np.asarray(resized, dtype=np.float32) / 255.0).transpose(2, 0, 1)[None, ...]
        mem = self._enc.run(None, {"img": arr})[0]
        tgt = [1]  # <sos>
        for _ in range(160):
            t_arr = np.array(tgt, dtype=np.int64).reshape(-1, 1)
            out = self._dec.run(None, {"tgt": t_arr, "memory": mem})[0]
            nxt = int(np.argmax(out[0, -1, :]))
            if nxt == 2:  # <eos>
                break
            tgt.append(nxt)
        return "".join(self._vocab[i - 4] for i in tgt[1:] if 4 <= i < 4 + len(self._vocab))

    def ocr_image_bytes(self, img_bytes: bytes) -> str:
        self._ensure_loaded()
        assert self._det is not None
        if self._fallback_full is not None:
            res = self._fallback_full(img_bytes)
            txts = list(getattr(res, "txts", None) or [])
            return "\n".join(normalize_text(str(t)) for t in txts if str(t).strip())

        det_res = self._det(img_bytes)
        boxes = getattr(det_res, "boxes", None)
        if boxes is None or len(boxes) == 0:
            return ""
        img_pil = Image.open(io.BytesIO(img_bytes)).convert("RGB")
        # Gom cac box cung dong theo truc Y truoc khi sap xep trai -> phai
        sorted_boxes = sorted(boxes, key=lambda b: (round(float(np.min(b[:, 1])) / 14.0), float(np.min(b[:, 0]))))
        lines_out: list[str] = []
        current_line_parts: list[str] = []
        last_y: float | None = None
        for b in sorted_boxes:
            x1 = max(0, int(np.min(b[:, 0])) - 3)
            y1 = max(0, int(np.min(b[:, 1])) - 3)
            x2 = min(img_pil.width, int(np.max(b[:, 0])) + 3)
            y2 = min(img_pil.height, int(np.max(b[:, 1])) + 3)
            cy = (y1 + y2) * 0.5
            txt = normalize_text(self._decode_crop(img_pil.crop((x1, y1, x2, y2))))
            if not txt:
                continue
            if last_y is not None and abs(cy - last_y) > max(12.0, (y2 - y1) * 0.55):
                if current_line_parts:
                    lines_out.append(" ".join(current_line_parts))
                    current_line_parts = []
            current_line_parts.append(txt)
            last_y = cy
        if current_line_parts:
            lines_out.append(" ".join(current_line_parts))
        return "\n".join(lines_out)


_OCR = _VietnameseOcrSingleton()


def extract_document_text(
    raw: bytes,
    file_name: str,
    *,
    max_pdf_pages: int = 40,
    max_ocr_pages: int = 12,
    max_chars: int = 100000,
) -> dict[str, Any]:
    """Trich xuat van ban sach tu TXT, DOCX, PDF (co text hoac scan) va anh PNG/JPG."""
    fname = (file_name or "").strip()
    low = fname.lower()

    if low.endswith(SUPPORTED_TEXT_EXTS):
        for enc in ("utf-8-sig", "utf-8", "cp1258", "latin-1"):
            try:
                text = raw.decode(enc)
                break
            except UnicodeDecodeError:
                continue
        else:
            text = raw.decode("utf-8", errors="replace")
        cleaned = text.strip()[:max_chars]
        return {
            "fileName": fname or "document.txt",
            "format": low.rsplit(".", 1)[-1].upper(),
            "usedOcr": False,
            "pageCount": 1,
            "ocrPages": 0,
            "text": cleaned,
        }

    if low.endswith(".docx"):
        try:
            doc = docx.Document(io.BytesIO(raw))
        except Exception as exc:
            raise ValueError(f"Không đọc được file DOCX: {exc}") from exc
        parts: list[str] = [p.text.strip() for p in doc.paragraphs if p.text and p.text.strip()]
        for tbl in doc.tables:
            for row in tbl.rows:
                cells = [normalize_text(c.text) for c in row.cells if c.text and c.text.strip()]
                if cells:
                    parts.append(" | ".join(dict.fromkeys(cells)))
        cleaned = "\n".join(parts).strip()[:max_chars]
        return {
            "fileName": fname or "document.docx",
            "format": "DOCX",
            "usedOcr": False,
            "pageCount": 1,
            "ocrPages": 0,
            "text": cleaned,
        }

    if low.endswith(".pdf"):
        try:
            pdf = pymupdf.open(stream=raw, filetype="pdf")
        except Exception as exc:
            raise ValueError(f"Không mở được file PDF: {exc}") from exc

        total_pages = len(pdf)
        page_texts: list[str] = []
        ocr_pages = 0
        with pdf:
            for idx in range(min(total_pages, max_pdf_pages)):
                page = pdf[idx]
                txt = (page.get_text("text") or "").replace("\xa0", " ").strip()
                if len(txt) >= 35:
                    clean_pg = "\n".join(normalize_text(ln) for ln in txt.splitlines() if ln.strip())
                    page_texts.append(clean_pg)
                elif ocr_pages < max_ocr_pages:
                    pix = page.get_pixmap(dpi=180)
                    ocr_txt = _OCR.ocr_image_bytes(pix.tobytes("png")).strip()
                    ocr_pages += 1
                    if ocr_txt:
                        page_texts.append(ocr_txt)

        cleaned = "\n".join(page_texts).strip()[:max_chars]
        return {
            "fileName": fname or "document.pdf",
            "format": "PDF-OCR" if ocr_pages > 0 else "PDF",
            "usedOcr": ocr_pages > 0,
            "pageCount": total_pages,
            "ocrPages": ocr_pages,
            "text": cleaned,
        }

    if low.endswith(SUPPORTED_IMAGE_EXTS):
        try:
            img = Image.open(io.BytesIO(raw)).convert("RGB")
            buf = io.BytesIO()
            img.save(buf, format="PNG")
            ocr_txt = _OCR.ocr_image_bytes(buf.getvalue()).strip()[:max_chars]
        except Exception as exc:
            raise ValueError(f"Không OCR được ảnh tài liệu: {exc}") from exc
        return {
            "fileName": fname or "scan.png",
            "format": "IMAGE-OCR",
            "usedOcr": True,
            "pageCount": 1,
            "ocrPages": 1,
            "text": ocr_txt,
        }

    raise ValueError("Chỉ hỗ trợ tệp .txt, .docx, .pdf hoặc ảnh scan (.png, .jpg, .jpeg, .webp).")
