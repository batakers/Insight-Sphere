"""Aturan PIN baru (SPEC 4.12). Frontend memeriksa hal yang sama di `src/app/lib/sign-in.ts`."""
from __future__ import annotations

from typing import Optional

from fastapi import HTTPException, status

from domains.identity.constants import ADMIN_OWNER_ROLES

FULL_ACCESS_PIN_LENGTH = 6
PIN_TOO_SHORT = "PIN_WAJIB_6_ANGKA"
PIN_TOO_EASY = "PIN_MUDAH_DITEBAK"
PIN_REUSED = "PIN_SAMA_DENGAN_PIN_LAIN"
_MESSAGES = {
    PIN_TOO_SHORT: "PIN admin dan pemilik harus 6 angka.",
    PIN_TOO_EASY: (
        "PIN ini mudah ditebak. Pilih angka yang tidak berurutan, tidak berulang, dan bukan tahun atau tanggal."
    ),
    PIN_REUSED: "PIN masuk dan PIN persetujuan harus berbeda.",
}
# Yang paling sering dipakai orang dan tidak tertangkap pola di bawah.
_COMMON_PINS = frozenset(
    {"1122", "2580", "102030", "111222", "112233", "123321", "123654", "147258", "159357", "159753"}
)


def _is_date(pin: str) -> bool:
    """Tahun (1998), tanggal dan bulan (1708), atau keduanya dengan tahun (170898): yang paling dulu dicoba penebak."""
    if len(pin) == 4 and pin[:2] in ("19", "20"):
        return True
    return len(pin) in (4, 6) and 1 <= int(pin[:2]) <= 31 and 1 <= int(pin[2:4]) <= 12


def _is_easy(pin: str) -> bool:
    digits = [int(char) for char in pin]
    steps = {(after - before) % 10 for before, after in zip(digits, digits[1:])}
    if steps in ({0}, {1}, {9}):  # 1111, 1234, 4321
        return True
    if any(pin == pin[:size] * (len(pin) // size) for size in range(2, len(pin) // 2 + 1)):  # 1212, 123123
        return True
    return pin in _COMMON_PINS or _is_date(pin)


def pin_problem(role: str, pin: str) -> Optional[str]:
    """Kode masalahnya, atau None. Panjang 4–6 angka sudah diperiksa skema."""
    if role in ADMIN_OWNER_ROLES and len(pin) != FULL_ACCESS_PIN_LENGTH:
        return PIN_TOO_SHORT
    return PIN_TOO_EASY if _is_easy(pin) else None


def pin_error(problem: str) -> HTTPException:
    return HTTPException(status.HTTP_400_BAD_REQUEST, {"code": problem, "message": _MESSAGES[problem]})


def require_good_pin(role: str, pin: str) -> None:
    problem = pin_problem(role, pin)
    if problem:
        raise pin_error(problem)
