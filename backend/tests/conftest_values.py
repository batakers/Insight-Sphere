"""Nilai yang dipakai conftest dan test-nya."""
from domains.identity.constants import LOGIN_LOCK_TIERS

# PIN akun yang dibuat `login_as`, `admin_client`, dan `regular_client`.
TEST_PIN = "482615"

# Batas kunci yang pertama.
LOGIN_FAILURE_LIMIT = LOGIN_LOCK_TIERS[0][0]
LOGIN_FAILURE_WINDOW_MINUTES = int(LOGIN_LOCK_TIERS[0][1].total_seconds() // 60)
