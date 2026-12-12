"""Quan ly API Key rieng, Rate Limit va Nhat ky goi API bang SQLite."""

from __future__ import annotations

import hashlib
import os
import secrets
import sqlite3
import threading
import time
from collections import defaultdict, deque
from pathlib import Path
from typing import Any


DEFAULT_DB_PATH = Path(__file__).resolve().parent.parent / "data" / "ai_gateway.db"


def _hash_key(raw_key: str) -> str:
    return hashlib.sha256(raw_key.encode("utf-8")).hexdigest()


class ApiKeyStore:
    def __init__(self, db_path: Path | str | None = None):
        self.db_path = Path(db_path or os.getenv("AI_DB_PATH") or DEFAULT_DB_PATH)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.Lock()
        self._windows: dict[int, deque[float]] = defaultdict(deque)
        self._init_db()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_db(self) -> None:
        with self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS api_keys (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    name TEXT NOT NULL,
                    key_prefix TEXT NOT NULL,
                    key_hash TEXT NOT NULL UNIQUE,
                    rate_limit_per_min INTEGER NOT NULL DEFAULT 60,
                    is_active INTEGER NOT NULL DEFAULT 1,
                    total_requests INTEGER NOT NULL DEFAULT 0,
                    last_used_at TEXT,
                    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
                );

                CREATE TABLE IF NOT EXISTS usage_logs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    api_key_id INTEGER,
                    key_prefix TEXT,
                    endpoint TEXT NOT NULL,
                    status_code INTEGER NOT NULL,
                    latency_ms REAL NOT NULL DEFAULT 0,
                    input_chars INTEGER NOT NULL DEFAULT 0,
                    model_used TEXT,
                    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
                );
                """
            )

    def create_key(self, name: str, rate_limit_per_min: int = 60) -> dict[str, Any]:
        clean_name = (name or "").strip()[:100] or "LegalFlow Key"
        rate_limit = max(5, min(int(rate_limit_per_min), 1000))
        raw_secret = f"lf_ai_{secrets.token_urlsafe(24)}"
        prefix = f"{raw_secret[:12]}...{raw_secret[-4:]}"
        key_hash = _hash_key(raw_secret)

        with self._connect() as conn:
            cur = conn.execute(
                """
                INSERT INTO api_keys (name, key_prefix, key_hash, rate_limit_per_min)
                VALUES (?, ?, ?, ?)
                """,
                (clean_name, prefix, key_hash, rate_limit),
            )
            key_id = cur.lastrowid
            row = conn.execute(
                "SELECT id, name, key_prefix, rate_limit_per_min, is_active, total_requests, last_used_at, created_at FROM api_keys WHERE id = ?",
                (key_id,),
            ).fetchone()

        data = dict(row)
        data["raw_key"] = raw_secret
        return data

    def list_keys(self) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT id, name, key_prefix, rate_limit_per_min, is_active,
                       total_requests, last_used_at, created_at
                FROM api_keys
                ORDER BY id DESC
                """
            ).fetchall()
            return [dict(r) for r in rows]

    def set_key_active(self, key_id: int, is_active: bool) -> dict[str, Any] | None:
        with self._connect() as conn:
            conn.execute("UPDATE api_keys SET is_active = ? WHERE id = ?", (1 if is_active else 0, key_id))
            row = conn.execute(
                "SELECT id, name, key_prefix, rate_limit_per_min, is_active, total_requests, last_used_at, created_at FROM api_keys WHERE id = ?",
                (key_id,),
            ).fetchone()
            return dict(row) if row else None

    def delete_key(self, key_id: int) -> bool:
        with self._connect() as conn:
            cur = conn.execute("DELETE FROM api_keys WHERE id = ?", (key_id,))
            return cur.rowcount > 0

    def verify_and_consume(self, raw_key: str) -> tuple[dict[str, Any] | None, str | None]:
        """Xac thuc API key va kiem tra rate limit theo phut."""
        clean = (raw_key or "").strip()
        if not clean:
            return None, "MISSING_API_KEY"
        key_hash = _hash_key(clean)
        with self._connect() as conn:
            row = conn.execute(
                "SELECT id, name, key_prefix, rate_limit_per_min, is_active FROM api_keys WHERE key_hash = ?",
                (key_hash,),
            ).fetchone()
            if not row:
                return None, "INVALID_API_KEY"
            if not row["is_active"]:
                return None, "REVOKED_API_KEY"
            key_info = dict(row)

        now = time.monotonic()
        with self._lock:
            q = self._windows[key_info["id"]]
            while q and now - q[0] > 60.0:
                q.popleft()
            if len(q) >= key_info["rate_limit_per_min"]:
                return key_info, "RATE_LIMIT_EXCEEDED"
            q.append(now)

        with self._connect() as conn:
            conn.execute(
                "UPDATE api_keys SET total_requests = total_requests + 1, last_used_at = datetime('now', 'localtime') WHERE id = ?",
                (key_info["id"],),
            )
        return key_info, None

    def record_usage(
        self,
        *,
        api_key_id: int | None,
        key_prefix: str | None,
        endpoint: str,
        status_code: int,
        latency_ms: float,
        input_chars: int,
        model_used: str = "legalflow-hybrid-v1",
    ) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO usage_logs (api_key_id, key_prefix, endpoint, status_code, latency_ms, input_chars, model_used)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (api_key_id, key_prefix, endpoint, status_code, round(latency_ms, 2), input_chars, model_used),
            )

    def get_recent_logs(self, limit: int = 50) -> list[dict[str, Any]]:
        safe_limit = max(1, min(int(limit), 200))
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT id, api_key_id, key_prefix, endpoint, status_code, latency_ms, input_chars, model_used, created_at
                FROM usage_logs
                ORDER BY id DESC
                LIMIT ?
                """,
                (safe_limit,),
            ).fetchall()
            return [dict(r) for r in rows]

    def get_stats(self) -> dict[str, Any]:
        with self._connect() as conn:
            key_row = conn.execute(
                "SELECT COUNT(*) AS total_keys, COALESCE(SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END), 0) AS active_keys FROM api_keys"
            ).fetchone()
            log_row = conn.execute(
                "SELECT COUNT(*) AS total_calls, COALESCE(AVG(latency_ms), 0) AS avg_latency_ms FROM usage_logs"
            ).fetchone()
            return {
                "total_keys": key_row["total_keys"],
                "active_keys": key_row["active_keys"],
                "total_calls": log_row["total_calls"],
                "avg_latency_ms": round(float(log_row["avg_latency_ms"] or 0), 2),
            }
