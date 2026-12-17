"""
Pemetaan prediksi toko Kaggle ke cabang operasional.

Model ML dilatih pada data toko Kaggle (`stores.store_nbr` 1–54). Cabang
memilih toko Kaggle referensinya lewat `branches.ml_store_nbr` (lihat
docs/superpowers/specs/2026-12-17-satu-identitas-cabang-design.md, Opsi A).
Prediksi disimpan dengan `store_nbr` cabang, supaya filter per cabang di
halaman prediksi dan laporan benar.
"""
from collections import defaultdict
from typing import Any

from sqlalchemy.orm import Session

from domains.branches.models import Branch


def map_predictions_to_branches(db: Session, predictions: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """
    Salin setiap prediksi toko Kaggle ke semua cabang aktif yang `ml_store_nbr`-nya
    menunjuk toko itu. Prediksi toko Kaggle tanpa cabang dibuang, supaya tidak
    tertukar dengan cabang yang kebetulan bernomor sama.
    """
    rows = (
        db.query(Branch.store_nbr, Branch.ml_store_nbr)
        .filter(Branch.is_active.is_(True), Branch.ml_store_nbr.isnot(None))
        .all()
    )
    branches_by_kaggle_store: dict[int, list[int]] = defaultdict(list)
    for store_nbr, ml_store_nbr in rows:
        branches_by_kaggle_store[ml_store_nbr].append(store_nbr)

    mapped = []
    for prediction in predictions:
        for store_nbr in branches_by_kaggle_store.get(prediction.get("store_nbr"), []):
            mapped.append({**prediction, "store_nbr": store_nbr})
    return mapped
