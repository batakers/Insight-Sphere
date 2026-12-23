"""Isi database demo dengan data contoh, atau kembalikan ke awal.

Pemakaian, dari folder `backend/`:

    python -m scripts.demo_data --mark-demo   # sekali, di database baru yang masih kosong
    python -m scripts.demo_data               # setelah itu, dan setiap malam lewat GitHub Actions

Semua isinya dihapus dan dibuat ulang, kecuali akun admin dan data latih AI. Perintah ini menolak
jalan di database yang tidak ditandai demo, dan menolak menandai database yang sudah berisi data toko.
"""
import argparse
import sys
import time
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from core.database import SessionLocal  # noqa: E402
from scripts.demo import reset  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(prog="python -m scripts.demo_data", description="Data contoh untuk demo.")
    parser.add_argument("--mark-demo", action="store_true", help="tandai database kosong ini sebagai demo dulu")
    args = parser.parse_args()
    started = time.monotonic()
    try:
        with SessionLocal() as db:
            if args.mark_demo:
                reset.mark_demo(db)
            counts = reset.reset_demo(db)
    except reset.DemoDataError as error:
        print(error, file=sys.stderr)
        return 1
    print(f"Data demo siap: {sum(counts.values())} baris dalam {time.monotonic() - started:.0f} detik.")
    for name in ("branches", "users", "products", "transactions", "stock_movements", "queue_orders"):
        print(f"  {name}: {counts[name]}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
