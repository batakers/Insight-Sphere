
import sys
import os

# Add backend directory to path
sys.path.append(os.path.dirname(os.path.abspath(__file__)))

from core.database import engine, Base
# Import all models to ensure they are registered with Base.metadata
from domains.dataset import models as _dataset  # noqa: F401
from domains.observability import models as _observability  # noqa: F401
from domains.identity import models as _identity  # noqa: F401
from domains.sales import models as _sales  # noqa: F401
from domains.finance import models as _finance  # noqa: F401
from domains.intelligence import models as _intelligence  # noqa: F401
from domains.inventory import models as _inventory  # noqa: F401
from domains.notification import models as _notification  # noqa: F401
from domains.reporting import models as _reporting  # noqa: F401
from domains.branches import models as _branches  # noqa: F401

def init_db():
    print("Initializing database tables...")
    Base.metadata.create_all(bind=engine)
    print("Database tables initialized successfully.")

if __name__ == "__main__":
    init_db()
