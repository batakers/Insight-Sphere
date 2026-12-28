"""Buat admin, atau jadikan user yang sudah ada admin (hanya dengan --promote).

Pemakaian, dari folder `backend/`:

    python -m scripts.create_admin <username> [--full-name "Nama"] [--email alamat] [--promote]

- PIN ditanya dua kali lewat `getpass` (6 angka) dan tidak pernah dicetak.
- User yang sudah ada tidak diubah, kecuali `--promote` diberikan: perannya
  menjadi admin, PIN-nya diganti dengan PIN yang baru diketik, dan 2FA-nya
  dipasang ulang saat ia masuk (juga untuk admin yang kehilangan HP-nya).
  Emailnya diganti dengan `--email`, atau dikosongkan: alamat lama bisa saja
  diisi orang lain, dan dipakai untuk Lupa PIN.
- Tidak ada username atau PIN bawaan.

Untuk instalasi baru tanpa akses shell, admin pertama juga bisa dibuat lewat
`POST /auth/register-admin` selama tabel users masih kosong.
"""

from __future__ import annotations

import argparse
import getpass
import re
import sys
from pathlib import Path
from typing import Callable, Optional

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from domains.identity import account_security, models, service  # noqa: E402
from domains.identity import repository as identity_repo  # noqa: E402
from domains.identity.constants import ROLE_ADMIN  # noqa: E402
from domains.identity.pin_policy import pin_problem  # noqa: E402

PIN_PATTERN = re.compile(r"[0-9]{6}")


class AdminScriptError(Exception):
    """Kesalahan yang dilaporkan ke operator tanpa traceback."""


def parse_args(argv: Optional[list[str]] = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        prog="python -m scripts.create_admin",
        description="Buat admin baru. PIN ditanya lewat prompt, tidak lewat argumen.",
    )
    parser.add_argument("username", help="username admin (wajib, tanpa nilai bawaan)")
    parser.add_argument("--full-name", default=None, help="nama lengkap (default: username)")
    parser.add_argument("--email", default=None, help="email (opsional)")
    parser.add_argument(
        "--promote",
        action="store_true",
        help="kalau username sudah ada: jadikan admin, ganti PIN-nya, dan pasang ulang 2FA-nya",
    )
    args = parser.parse_args(argv)
    args.username = args.username.strip()
    if not args.username:
        parser.error("username tidak boleh kosong")
    return args


def read_pin(prompt: Callable[[str], str] = getpass.getpass) -> str:
    """Tanya PIN dua kali tanpa menampilkannya."""
    pin = prompt("PIN admin (6 angka): ")
    if not PIN_PATTERN.fullmatch(pin):
        raise AdminScriptError("PIN harus 6 angka.")
    if pin_problem(ROLE_ADMIN, pin):
        raise AdminScriptError("PIN ini mudah ditebak. Pilih angka yang tidak berurutan dan tidak berulang.")
    if prompt("Ulangi PIN: ") != pin:
        raise AdminScriptError("PIN tidak sama.")
    return pin


def create_or_promote(
    db,
    *,
    username: str,
    pin: str,
    promote: bool,
    full_name: Optional[str] = None,
    email: Optional[str] = None,
) -> str:
    """Return "created" atau "promoted". User yang ada hanya diubah dengan `promote=True`."""
    existing = service.get_user_by_username(db, username)
    if existing is not None:
        if not promote:
            raise AdminScriptError(
                f"User '{username}' sudah ada dan tidak diubah. Jalankan ulang dengan --promote "
                "untuk menjadikannya admin dan mengganti PIN-nya."
            )
        new_email = service.normalize_email(email)
        holder = service.get_user_by_email(db, new_email) if new_email else None
        if holder is not None and holder.id != existing.id:
            raise AdminScriptError("Email itu sudah dipakai akun lain.")
        identity_repo.lock_user(db, existing.id)
        before = {field: getattr(existing, field) for field in service.AUDITED_FIELDS}
        existing.role = ROLE_ADMIN
        existing.email = new_email
        existing.approval_pin_hash = None  # dibuat lagi di Profil
        service.set_new_pin(db, existing, pin)  # sesi lama tidak ikut menjadi admin
        service.clear_2fa(existing)
        service.record_user_changes(db, existing, None, before)
        db.commit()
        if before["email"] and before["email"] != existing.email:
            account_security.send_email_changed_notice(before["email"], existing.email)
        return "promoted"

    if re.search(r"\s", username):
        raise AdminScriptError("Username tidak boleh berisi spasi.")
    db.add(
        models.User(
            username=service.normalize_username(username),
            pin_hash=service.get_pin_hash(pin),
            role=ROLE_ADMIN,
            full_name=full_name or username,
            email=email,
            is_active=True,
        )
    )
    db.commit()
    return "created"


def main(
    argv: Optional[list[str]] = None,
    prompt: Callable[[str], str] = getpass.getpass,
    session_factory: Optional[Callable[[], object]] = None,
) -> int:
    args = parse_args(argv)
    if session_factory is None:
        from core.database import SessionLocal

        session_factory = SessionLocal
    try:
        pin = read_pin(prompt)
        db = session_factory()
        try:
            outcome = create_or_promote(
                db,
                username=args.username,
                pin=pin,
                promote=args.promote,
                full_name=args.full_name,
                email=args.email,
            )
        except Exception:
            db.rollback()
            raise
        finally:
            db.close()
    except AdminScriptError as exc:
        print(f"[ERROR] {exc}", file=sys.stderr)
        return 1
    if outcome == "created":
        print(f"[OK] Admin '{args.username}' dibuat.")
    else:
        print(f"[OK] User '{args.username}' sekarang admin, dengan PIN baru. 2FA dipasang saat ia masuk.")
        print(f"     Email untuk Lupa PIN: {args.email or 'kosong, diisi lagi di Profil'}.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
