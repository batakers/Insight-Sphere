from domains.sales.exceptions import CheckoutError


class QueueInvalidError(CheckoutError):
    """Yang ditunggu bukan layanan, atau janji selesainya tidak masuk akal."""

    code = "ANTRIAN_TIDAK_VALID"


class QueueNotFoundError(CheckoutError):
    status_code = 404
    code = "ANTRIAN_TIDAK_ADA"


class QueueStepError(CheckoutError):
    """Status hanya maju atau mundur satu langkah, dan antrian yang batal tidak dibuka lagi."""

    code = "LANGKAH_ANTRIAN_SALAH"


class QueueChangedError(CheckoutError):
    status_code = 409
    code = "ANTRIAN_SUDAH_BERUBAH"
