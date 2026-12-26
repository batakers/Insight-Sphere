"""Alamat gambar yang boleh disimpan. Browser setiap pegawai membukanya, jadi hanya dari host yang dikenal."""
from __future__ import annotations

from typing import Optional
from urllib.parse import urlsplit

from core.config import settings

MAX_IMAGE_URL_LENGTH = 500


def _hosts() -> set[str]:
    return {host.strip().lower() for host in settings.IMAGE_HOSTS.split(",") if host.strip()}


def allowed_image_url(value: Optional[str]) -> Optional[str]:
    """Alamat https di `IMAGE_HOSTS`; teks kosong berarti tanpa gambar."""
    if value is None or not value.strip():
        return None
    value = value.strip()
    parts = urlsplit(value)
    if (
        len(value) > MAX_IMAGE_URL_LENGTH
        or parts.scheme != "https"
        or parts.netloc.lower() not in _hosts()  # netloc, jadi port dan "nama@host" ikut ditolak
        or any(char.isspace() for char in value)
    ):
        raise ValueError("Gambar harus beralamat https di host yang diizinkan")
    return value
