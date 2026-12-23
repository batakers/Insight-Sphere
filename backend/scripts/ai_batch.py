"""Hitung perkiraan AI demo untuk hari ini. Dijalankan GitHub Actions setiap malam, setelah data demo.

Pemakaian, dari folder `backend/`:

    python -m scripts.ai_batch

Hanya untuk database yang ditandai demo. Data Favorita dimuat sekali lewat `scripts.load_favorita`.
"""
import os
import sys
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from core.database import SessionLocal  # noqa: E402
from domains.intelligence.model_runner import record_batch  # noqa: E402
from domains.settings import repository as settings_repo  # noqa: E402
from scripts.demo import reset  # noqa: E402,F401  (memuat semua model tabel)


def _log_url() -> str | None:
    """Alamat log GitHub Actions, kalau dijalankan di sana."""
    run_id = os.getenv("GITHUB_RUN_ID")
    if not run_id:
        return None
    return f"{os.getenv('GITHUB_SERVER_URL')}/{os.getenv('GITHUB_REPOSITORY')}/actions/runs/{run_id}"


def main(arguments: list[str] | None = None) -> int:
    with SessionLocal() as db:
        if not settings_repo.is_demo(db):
            print("Database ini tidak ditandai sebagai demo, jadi tidak ada yang dihitung.", file=sys.stderr)
            return 1
        run = record_batch(db, "schedule" if os.getenv("GITHUB_EVENT_NAME") == "schedule" else "manual", _log_url())
        if run is None:
            print("Data Favorita belum dimuat, jadi tidak ada perkiraan.")
        elif run.error:
            print(f"Batch AI gagal: {run.error}", file=sys.stderr)
            return 1
        else:
            seconds = (run.finished_at - run.started_at).total_seconds()
            print(f"Perkiraan AI siap: {run.forecasts} baris untuk {run.branches} cabang dalam {seconds:.0f} detik.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
