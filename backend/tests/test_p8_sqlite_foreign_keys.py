"""Engine SQLite test bersama memeriksa FK, seperti Postgres."""


def test_shared_sqlite_engine_enforces_foreign_keys(database):
    with database.connect() as conn:
        assert conn.exec_driver_sql("PRAGMA foreign_keys").scalar() == 1
