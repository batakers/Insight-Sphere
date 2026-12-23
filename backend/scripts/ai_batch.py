"""Hitung perkiraan AI demo untuk hari ini. Dijalankan GitHub Actions setiap malam, setelah data demo.

Pemakaian, dari folder `backend/`:

    python -m scripts.ai_batch

Hanya untuk database yang ditandai demo. Data Favorita dimuat sekali lewat `scripts.load_favorita`.
"""
import sys
import time
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from core import clock  # noqa: E402
from core.database import SessionLocal  # noqa: E402
from domains.intelligence.model_runner import run_batch  # noqa: E402
from domains.settings import repository as settings_repo  # noqa: E402
from scripts.demo import reset  # noqa: E402,F401  (memuat semua model tabel)


def main(arguments: list[str] | None = None) -> int:
    started = time.monotonic()
    with SessionLocal() as db:
        if not settings_repo.is_demo(db):
            print("Database ini tidak ditandai sebagai demo, jadi tidak ada yang dihitung.", file=sys.stderr)
            return 1
        saved = run_batch(db, clock.today_wib())
    if saved:
        print(f"Perkiraan AI siap: {saved} baris dalam {time.monotonic() - started:.0f} detik.")
    else:
        print("Data Favorita belum dimuat atau belum ada cabang yang memakainya, jadi tidak ada perkiraan.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
