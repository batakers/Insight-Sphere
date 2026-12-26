#!/usr/bin/env python3
"""
Test spesifik untuk fitur offline sync yang baru ditambahkan:
1. Idempotency via client_txn_id (retry tidak bikin duplikat)
2. /inventory/products?updated_since=... (incremental sync)
"""

import requests
import uuid
import json
import os
from datetime import datetime, timezone
import pytest

BASE_URL = os.getenv("OFFLINE_SYNC_BASE_URL", "http://localhost:8000")
pytestmark = pytest.mark.skipif(
    "OFFLINE_SYNC_BASE_URL" not in os.environ,
    reason="manual offline sync tests require OFFLINE_SYNC_BASE_URL",
)


def header(txt):
    print("\n" + "=" * 70)
    print(txt)
    print("=" * 70)


def login():
    r = requests.post(f"{BASE_URL}/auth/login", data={"username": "faiz", "password": "1234"})
    assert r.status_code == 200, f"Login failed: {r.status_code}"
    return r.json()["access_token"]


def get_test_data():
    """Ambil branch & product pertama untuk test.
    Karena tidak ada endpoint /branches publik, kita ambil dari existing transaction."""
    token = login()
    headers = {"Authorization": f"Bearer {token}"}

    # Ambil store_nbr valid dari existing transaction
    txns = requests.get(f"{BASE_URL}/transactions/?limit=1", headers=headers).json()
    store_nbr = txns[0]["store_nbr"] if txns else None

    products = requests.get(f"{BASE_URL}/inventory/products?limit=1", headers=headers).json()

    return {
        "token": token,
        "store_nbr": store_nbr,
        "product": products[0] if products else None,
    }


def test_idempotency_single():
    """Patch #1: client_txn_id di POST /transactions/ harus idempotent."""
    header("TEST 1: Idempotency pada POST /transactions/ (single)")

    data = get_test_data()
    token, store_nbr, product = data["token"], data["store_nbr"], data["product"]
    headers = {"Authorization": f"Bearer {token}"}

    client_txn_id = f"test-{uuid.uuid4()}"
    payload = {
        "store_nbr": store_nbr,
        "date": datetime.now().date().isoformat(),
        "time": datetime.now().time().strftime("%H:%M:%S"),
        "payment_method": "CASH",
        "client_txn_id": client_txn_id,
        "items": [
            {
                "product_id": product["id"],
                "quantity": 1,
                "unit_price_at_time": 10000.0,
            }
        ],
    }

    # Request pertama
    r1 = requests.post(f"{BASE_URL}/transactions/", json=payload, headers=headers)
    print(f"  Request 1: {r1.status_code}")
    assert r1.status_code in (200, 201), f"Unexpected status: {r1.status_code} — {r1.text[:200]}"
    id1 = r1.json()["id"]
    print(f"    Created txn: {id1}")
    print(f"    client_txn_id: {r1.json().get('client_txn_id')}")

    # Request kedua dengan client_txn_id SAMA — harus return ID yang sama
    r2 = requests.post(f"{BASE_URL}/transactions/", json=payload, headers=headers)
    print(f"  Request 2 (retry same client_txn_id): {r2.status_code}")
    assert r2.status_code in (200, 201), f"Unexpected status: {r2.status_code}"
    id2 = r2.json()["id"]
    print(f"    Returned txn: {id2}")

    assert id1 == id2, f"IDEMPOTENCY FAILED: got different IDs {id1} vs {id2}"
    print(f"  [OK] Same ID returned → NO DUPLICATE!")


def test_incremental_product_sync():
    """Patch #2: /inventory/products?updated_since=... untuk incremental sync."""
    header("TEST 2: GET /inventory/products?updated_since=... (incremental sync)")

    token = login()
    headers = {"Authorization": f"Bearer {token}"}

    # Query dengan updated_since = 2099 (far future) → harus return []
    r1 = requests.get(
        f"{BASE_URL}/inventory/products",
        params={"updated_since": "2099-01-01T00:00:00"},
        headers=headers,
    )
    print(f"  Query updated_since=2099: HTTP {r1.status_code}")
    body1 = r1.json()
    print(f"    Returned {len(body1)} products")
    assert r1.status_code == 200
    assert len(body1) == 0, f"Expected 0 products updated after 2099, got {len(body1)}"

    # Query tanpa updated_since → harus return semua produk
    r2 = requests.get(f"{BASE_URL}/inventory/products?limit=100", headers=headers)
    body2 = r2.json()
    print(f"  Query tanpa filter: HTTP {r2.status_code}, returned {len(body2)} products")
    assert len(body2) > 0, "Expected some products"

    # Query dengan updated_since = 2020 → harus return semua produk
    r3 = requests.get(
        f"{BASE_URL}/inventory/products?updated_since=2020-01-01T00:00:00Z&limit=100",
        headers=headers,
    )
    body3 = r3.json()
    print(f"  Query dengan updated_since=2020: HTTP {r3.status_code}, returned {len(body3)} products")
    assert len(body3) == len(body2), "Should return all products"
    print(f"  [OK] Incremental sync filter works!")


def main():
    print("\n" + "=" * 70)
    print("  OFFLINE SYNC READINESS TEST — 3 New Features")
    print("=" * 70)

    tests = [
        ("Idempotency (single)", test_idempotency_single),
        ("Incremental product sync", test_incremental_product_sync),
    ]

    passed = 0
    failed = 0
    for name, fn in tests:
        try:
            fn()
            passed += 1
        except AssertionError as e:
            print(f"  [FAIL] {e}")
            failed += 1
        except Exception as e:
            print(f"  [ERROR] Unexpected: {e}")
            failed += 1

    print("\n" + "=" * 70)
    print(f"  RESULT: {passed}/{len(tests)} tests passed")
    print("=" * 70)
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    import sys
    sys.exit(main())
