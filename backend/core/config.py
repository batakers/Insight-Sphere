from secrets import token_urlsafe
from typing import Optional

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from core.runtime_constants import (
    ACCESS_TOKEN_EXPIRE_MINUTES as DEFAULT_ACCESS_TOKEN_EXPIRE_MINUTES,
    INVITE_TOKEN_EXPIRE_HOURS as DEFAULT_INVITE_TOKEN_EXPIRE_HOURS,
    RESET_TOKEN_EXPIRE_HOURS as DEFAULT_RESET_TOKEN_EXPIRE_HOURS,
)

PRODUCTION_ENV_VALUES = {"prod", "production", "staging"}
PRODUCTION_SECRET_KEY_MIN_LENGTH = 32
# Awalan nilai contoh di .env.example.
EXAMPLE_VALUE_PREFIX = "replace-"

DEV_DATABASE_URL = "postgresql+psycopg2://postgres:root@localhost:5433/pos_cerdas_db"
DEV_SECRET_KEY = token_urlsafe(32)
DEV_FRONTEND_URL = "http://localhost:3000"

# Driver Postgres yang terpasang (requirements.txt). SQLAlchemy 2.1 memakai
# psycopg 3 untuk URL `postgresql://` tanpa driver, jadi URL seperti itu
# (mis. connection string Neon/Render) dipaksa ke psycopg2.
POSTGRES_DRIVER_SCHEME = "postgresql+psycopg2"
BARE_POSTGRES_SCHEMES = ("postgresql://", "postgres://")

PRODUCTION_FORBIDDEN_VALUES = {
    "DATABASE_URL": {DEV_DATABASE_URL},
    "SECRET_KEY": {"supersecretkey123"},
    "FRONTEND_URL": {DEV_FRONTEND_URL},
}


class Settings(BaseSettings):
    # ---- Core ----
    # APP_ENV=production menolak default development dan wajib pakai env runtime.
    APP_ENV: str = "development"
    # Rahasia memakai repr=False, supaya tidak ikut tercetak di log dan pesan error.
    DATABASE_URL: str = Field("", repr=False)
    SECRET_KEY: str = Field("", repr=False)
    # 7 hari — cukup panjang untuk POS offline mode tanpa auto-logout.
    # Trade-off: kalau device hilang/dicuri, attacker punya token valid s.d. 7 hari.
    # Mitigasi: token blacklist / revocation bisa ditambah kemudian.
    ACCESS_TOKEN_EXPIRE_MINUTES: int = DEFAULT_ACCESS_TOKEN_EXPIRE_MINUTES

    # ---- App ----
    APP_NAME: str = "InsightSphere"
    FRONTEND_URL: str = ""

    # ---- Proxy Next → backend ----
    # Rahasia bersama dengan server Next (env `PROXY_SHARED_SECRET` yang sama di
    # frontend). Hanya permintaan yang membawanya di `X-Ritma-Proxy-Secret` yang
    # boleh menyebut IP browser lewat `X-Ritma-Client-IP` (lihat core.client_ip).
    # Kosong (default lokal) atau kurang dari 32 karakter: diabaikan, backend memakai
    # IP pengirim TCP (server Next), jadi semua pengguna berbagi satu batas login per
    # IP; batas per username tetap berlaku. Backend tetap menyala, tetapi di
    # staging/production mencatat CRITICAL saat start (core.client_ip).
    PROXY_SHARED_SECRET: str = Field("", repr=False)

    # ---- Email (SMTP) ----
    # Jika SMTP_HOST kosong: di development email ditulis ke log, di staging/production tidak terkirim.
    SMTP_HOST: Optional[str] = None
    SMTP_PORT: int = 587
    SMTP_USER: Optional[str] = None
    SMTP_PASSWORD: Optional[str] = Field(None, repr=False)
    SMTP_FROM_EMAIL: Optional[str] = None     # Default ke SMTP_USER kalau kosong
    SMTP_FROM_NAME: Optional[str] = None      # Default ke APP_NAME
    SMTP_USE_TLS: bool = True

    # ---- WhatsApp antrian (Fonnte) ----
    # Kosong: pesan hanya dicatat, dan staf mengirimnya lewat tombol di Antrian (SPEC 4.8).
    FONNTE_TOKEN: str = Field("", repr=False)

    # ---- Gambar ----
    # Host https yang boleh dipakai foto barang dan foto profil, dipisah koma (core.images).
    # Nilai yang sama dipasang di Vercel, karena browser juga menolak host lain (CSP).
    IMAGE_HOSTS: str = ""

    # ---- Token expiry ----
    INVITE_TOKEN_EXPIRE_HOURS: int = DEFAULT_INVITE_TOKEN_EXPIRE_HOURS
    RESET_TOKEN_EXPIRE_HOURS: int = DEFAULT_RESET_TOKEN_EXPIRE_HOURS

    @field_validator("DATABASE_URL")
    @classmethod
    def pin_postgres_driver(cls, value: str) -> str:
        for scheme in BARE_POSTGRES_SCHEMES:
            if value.startswith(scheme):
                return f"{POSTGRES_DRIVER_SCHEME}://{value[len(scheme):]}"
        return value

    @property
    def is_live(self) -> bool:
        """Server staging atau produksi, yang bisa dijangkau orang lain."""
        return self.APP_ENV.strip().lower() in PRODUCTION_ENV_VALUES

    @property
    def api_docs(self) -> dict:
        """Halaman /docs hanya untuk pengembangan: ia menjalankan skrip dari luar, dan menulis semua endpoint."""
        return {"docs_url": None, "redoc_url": None, "openapi_url": None} if self.is_live else {}

    @model_validator(mode="after")
    def apply_environment_guardrails(self):
        if not self.is_live:
            self.DATABASE_URL = self.DATABASE_URL or DEV_DATABASE_URL
            self.SECRET_KEY = self.SECRET_KEY or DEV_SECRET_KEY
            self.FRONTEND_URL = self.FRONTEND_URL or DEV_FRONTEND_URL
            return self

        required_values = {
            "DATABASE_URL": self.DATABASE_URL,
            "SECRET_KEY": self.SECRET_KEY,
            "FRONTEND_URL": self.FRONTEND_URL,
        }
        missing = [
            field
            for field, value in required_values.items()
            if not str(value or "").strip()
        ]
        defaulted = [
            field
            for field, value in required_values.items()
            if value in PRODUCTION_FORBIDDEN_VALUES[field]
        ]

        errors = []
        if missing:
            errors.append(f"missing required production settings: {', '.join(missing)}")
        if defaulted:
            errors.append(f"production settings use development default: {', '.join(defaulted)}")
        if self.SECRET_KEY.startswith(EXAMPLE_VALUE_PREFIX):
            errors.append("production settings use an example value: SECRET_KEY")
        if (
            self.SECRET_KEY
            and len(self.SECRET_KEY) < PRODUCTION_SECRET_KEY_MIN_LENGTH
        ):
            errors.append(
                "SECRET_KEY too short for production: "
                f"need at least {PRODUCTION_SECRET_KEY_MIN_LENGTH} characters"
            )
        if errors:
            raise ValueError("; ".join(errors))

        return self

    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
        hide_input_in_errors=True,  # tanpa ini, gagal menyala mencetak semua nilainya
    )


settings = Settings()
