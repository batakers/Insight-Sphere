"""
Kirim satu WhatsApp lewat Fonnte (https://docs.fonnte.com/api-send-message).

Tokennya hanya ada di env `FONNTE_TOKEN` dan tidak pernah dicatat atau dikirim ke aplikasi.
"""
import json
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass
from typing import Optional

from core.config import settings

SEND_URL = "https://api.fonnte.com/send"
TIMEOUT_SECONDS = 15


@dataclass(frozen=True)
class Result:
    ok: bool
    reason: Optional[str] = None


def is_enabled() -> bool:
    return bool(settings.FONNTE_TOKEN.strip())


def send(phone: str, text: str) -> Result:
    """`phone` dalam bentuk "62812...". Tidak pernah melempar error: yang gagal dijawab dengan alasannya."""
    data = urllib.parse.urlencode({"target": phone, "message": text, "countryCode": "62"}).encode()
    request = urllib.request.Request(SEND_URL, data=data, headers={"Authorization": settings.FONNTE_TOKEN.strip()})
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:
            answer = json.loads(response.read())
    except urllib.error.HTTPError as error:
        return Result(ok=False, reason=f"HTTP {error.code}")
    except OSError:  # termasuk URLError dan TimeoutError
        return Result(ok=False, reason="unreachable")
    except ValueError:
        return Result(ok=False, reason="unexpected answer")
    if not isinstance(answer, dict):
        return Result(ok=False, reason="unexpected answer")
    if answer.get("status") is True:
        return Result(ok=True)
    return Result(ok=False, reason=str(answer.get("reason") or "refused")[:200])
