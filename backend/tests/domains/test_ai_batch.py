"""Batch AI demo (SPEC 4.7): model Favorita, fitur, tanggal yang diputar ulang, dan pemuat datanya."""
from datetime import date, timedelta

import pandas as pd
import pytest

from domains.dataset.models import HolidayEvent, OilPrice, SalesTransaction, Store
from domains.intelligence import model_files, model_runner
from domains.intelligence.feature_engineering import FEATURES, build_features
from domains.intelligence.accuracy import measure
from domains.intelligence.models import AIBatchRun, AIPredictionLog
from domains.settings import repository as settings_repo
from scripts import ai_batch, load_favorita
from tests.factories import add_branch, committing_session

TODAY = date(2026, 12, 23)
# Perkiraan per jangka waktu dari file asli yang disimpan XGBoost 3.2. Versi lain pernah
# salah membaca nilai dasarnya tanpa pesan error, jadi angka ini harus tetap sama kalau versinya diganti.
GOLDEN = {
    7: [1528.79, 1525.09],
    14: [1439.42, 1431.03],
    21: [1417.4, 1415.64],
    28: [1401.5, 1400.89],
}


def _history(days=90, last=date(2017, 1, 10), store_nbr=1, family="BEVERAGES", sales=100.0):
    """Penjualan rata setiap hari sampai `last`. Toko Favorita tutup di hari Natal, jadi tanggal itu tidak ada."""
    dates = [last - timedelta(days=back) for back in range(days)][::-1]
    return [
        {"date": day, "store_nbr": store_nbr, "family": family, "sales": sales, "onpromotion": 0}
        for day in dates if (day.month, day.day) != (12, 25)
    ]


def _fill(db):
    for store_nbr in (1, 2):
        db.add(Store(store_nbr=store_nbr, city="Quito", state="Pichincha", type="D", cluster=13))
    db.flush()
    rows = [*_history(), *_history(family="BOOKS", sales=2.0), *_history(store_nbr=2, sales=300.0)]
    db.add_all(SalesTransaction(kaggle_id=number, **row) for number, row in enumerate(rows))
    db.add_all([OilPrice(date=date(2016, 10, 10), dcoilwtico=48.0), OilPrice(date=date(2016, 12, 1), dcoilwtico=None)])
    db.add(HolidayEvent(
        date=date(2016, 12, 25), type="Holiday", locale="National", locale_name="Ecuador", description="Navidad",
    ))
    add_branch(db, 1, ml_store_nbr=1)
    add_branch(db, 2, ml_store_nbr=2)
    add_branch(db, 3)
    db.flush()


def test_the_saved_model_still_gives_the_numbers_it_gave_after_training():
    row = {
        "store_nbr": 1, "family": "BEVERAGES", "city": "Quito", "state": "Pichincha", "cluster": 13, "store_type": "D",
        "rolling_7d_sales": 1500.0, "rolling_14d_sales": 1450.0, "rolling_30d_sales": 1400.0, "rolling_7d_std": 300.0,
        "is_weekend": False, "days_since_payday": 6, "onpromotion": 12.0, "lag_1": 1600.0, "lag_2": 1500.0,
        "lag_3": 1450.0, "lag_7": 1550.0, "lag_14": 1400.0, "lag_30": 1300.0, "day_of_week": 2, "is_month_end": False,
        "is_holiday_or_event": False, "days_to_next_holiday": 4, "oil_price": 52.0,
    }
    rows = pd.DataFrame([row, {**row, "store_nbr": 999, "family": "TIDAK DIKENAL"}])[FEATURES]
    for horizon, expected in GOLDEN.items():
        assert model_files.load(horizon).predict(rows).tolist() == pytest.approx(expected, rel=1e-3)


def test_sales_features_only_look_at_earlier_days():
    sales = pd.DataFrame(_history(days=40, last=date(2016, 12, 31)))
    sales["sales"] = range(len(sales))  # baris pertama 0, jadi dianggap belum mulai dijual
    sales["date"] = pd.to_datetime(sales["date"])
    stores = pd.DataFrame([{"store_nbr": 1, "city": "Quito", "state": "Pichincha", "cluster": 13, "store_type": "D"}])
    oil = pd.DataFrame({"date": pd.to_datetime(["2016-12-01"]), "oil_price": [50.0]})
    rows = build_features(sales, stores, oil, pd.Series(pd.to_datetime(["2016-12-24", "2016-12-30"])))

    assert len(rows) == len(sales) - 1
    last = rows.iloc[-1]
    assert (last["sales"], last["lag_1"], last["lag_7"], last["rolling_7d_sales"]) == (38, 37, 31, 34)
    assert last["is_month_end"] and last["days_since_payday"] == 0
    by_day = rows.set_index("date")
    assert by_day.loc["2016-12-15", "days_since_payday"] == 0
    assert by_day.loc["2016-12-20", "days_since_payday"] == 5
    assert by_day.loc["2016-12-20", "days_to_next_holiday"] == 4
    assert by_day.loc["2016-12-30", "is_holiday_or_event"] and by_day.loc["2016-12-30", "days_to_next_holiday"] == 0
    assert by_day.loc["2016-12-31", "days_to_next_holiday"] == 30  # tidak ada hari libur lagi
    assert set(rows["oil_price"]) == {50.0}


def test_replayed_days_were_not_used_for_training_and_keep_the_weekday():
    for back in (0, 1, 30, 216, 217, 1000):
        today = TODAY + timedelta(days=back)
        day = model_runner.replay_day(today)
        assert day.weekday() == today.weekday()
        # Setelah masa latihan dan kalibrasi, dan 28 hari sesudahnya masih ada di data (sampai 15 Agustus 2017).
        assert date(2016, 12, 7) <= day <= date(2017, 7, 18)
    assert model_runner.replay_day(TODAY) == date(2016, 12, 21)


def test_batch_saves_one_forecast_per_branch_family_and_horizon(db_session):
    _fill(db_session)

    for _ in range(2):  # dijalankan ulang: diganti, bukan ditambah
        run = model_runner.run_batch(db_session, TODAY)
        assert (run.forecasts, run.branches, run.replayed_day) == (3 * 4, 2, date(2016, 12, 21))

    rows = db_session.query(AIPredictionLog).all()
    assert {(row.store_nbr, row.family) for row in rows} == {(1, "BEVERAGES"), (1, "BOOKS"), (2, "BEVERAGES")}
    assert {(row.horizon_days, row.predicted_for_date) for row in rows} == {
        (days, TODAY + timedelta(days=days)) for days in (7, 14, 21, 28)
    }
    week = {(row.store_nbr, row.family): row for row in rows if row.horizon_days == 7}
    ordered = [week[key].predicted_value for key in ((1, "BOOKS"), (1, "BEVERAGES"), (2, "BEVERAGES"))]
    assert ordered == sorted(ordered)


def test_reasons_add_up_to_the_difference_from_the_usual_forecast(db_session):
    _fill(db_session)
    model_runner.run_batch(db_session, TODAY)

    for row in db_session.query(AIPredictionLog):
        effects = sum(driver["effect"] for driver in row.details["drivers"])
        difference = row.predicted_value - row.details["usual"]
        assert effects == pytest.approx(difference, abs=0.02 + row.predicted_value * 1e-3)
        assert [driver["factor"] for driver in row.details["drivers"]][-1] == "other"
        shown = {driver["factor"]: (driver["now"], driver["usual"]) for driver in row.details["drivers"]}
        assert shown["holiday"][0] == 4 and shown["weekday"][0] == 2 and shown["payday"][0] == 6
        assert shown["sales"][0] == shown["sales"][1]  # penjualannya rata


def test_a_jump_in_sales_is_named_as_the_reason(db_session):
    _fill(db_session)
    recent = db_session.query(SalesTransaction).filter(
        SalesTransaction.store_nbr == 1, SalesTransaction.family == "BEVERAGES",
        SalesTransaction.date.between(date(2016, 12, 7), date(2016, 12, 20)),
    )
    recent.update({"sales": 250.0})
    model_runner.run_batch(db_session, TODAY)

    row = db_session.query(AIPredictionLog).filter_by(store_nbr=1, family="BEVERAGES", horizon_days=7).one()
    first = row.details["drivers"][0]
    assert first["factor"] == "sales" and first["effect"] > 0 and first["now"] > first["usual"]
    assert row.details["history"] == [700.0, 700.0, 1750.0, 1750.0]


def test_history_counts_closed_days_as_zero_and_ends_yesterday(db_session):
    _fill(db_session)
    model_runner.run_batch(db_session, date(2026, 12, 29))  # diputar: 27 Desember 2016

    rows = {row.horizon_days: row for row in db_session.query(AIPredictionLog).filter_by(store_nbr=2)}
    assert rows[7].details["history"] == [2100.0, 2100.0, 2100.0, 1800.0]
    assert rows[28].details["history"] == [8400.0, 8100.0]
    assert "dibanding 1800 dalam 7 hari terakhir" in rows[7].reasoning_text


def test_batch_on_a_day_without_sales_uses_the_day_before(db_session):
    _fill(db_session)
    christmas = date(2026, 12, 27)
    assert model_runner.replay_day(christmas) == date(2016, 12, 25)
    assert model_runner.run_batch(db_session, christmas).forecasts == 3 * 4


def test_batch_without_favorita_data_changes_nothing(db_session):
    assert model_runner.record_batch(db_session, "manual") is None
    assert db_session.query(AIBatchRun).count() == 0


def test_a_failed_batch_is_recorded_and_keeps_the_old_forecasts(monkeypatch):
    def broken(*_args):
        raise ValueError("model rusak\nbaris kedua")

    with committing_session() as db:
        _fill(db)
        good = model_runner.record_batch(db, "schedule", "https://github.com/x/y/actions/runs/1")
        assert good.error is None and good.finished_at >= good.started_at
        monkeypatch.setattr(model_runner, "predict_day", broken)

        failed = model_runner.record_batch(db, "manual")

        assert (failed.error, failed.forecasts) == ("ValueError: model rusak", 0)
        assert db.query(AIPredictionLog).count() == good.forecasts
        assert db.query(AIBatchRun).count() == 2


def test_accuracy_compares_the_model_with_the_average_of_four_weeks(db_session):
    # Terjual 100 per hari, lalu 200 mulai 1 Januari 2017: rata-rata 4 minggu terlambat mengikuti.
    _fill(db_session)
    db_session.query(SalesTransaction).filter(SalesTransaction.family == "BOOKS").delete()
    db_session.query(SalesTransaction).filter(SalesTransaction.store_nbr == 2).delete()
    db_session.query(SalesTransaction).filter(SalesTransaction.date >= date(2017, 1, 1)).update({"sales": 200.0})
    features = model_runner.favorita_features(db_session)

    results = measure(features, pd.Timestamp("2017-01-01"), 7)

    # Hanya jangka 7 hari yang sudah diketahui hasilnya: perkiraan 1 sampai 3 Januari, data sampai 10 Januari.
    assert [(row["horizon_days"], row["forecasts"]) for row in results] == [(7, 3)]
    usual = [(27 * 100, 28), ((26 * 100 + 200), 28), ((25 * 100 + 400), 28)]  # hari Natal dihitung 0
    expected = sum(200 - total / days for total, days in usual) / 600
    assert results[0]["usual_wape"] == pytest.approx(expected, abs=1e-3)
    assert measure(features.iloc[:0], pd.Timestamp("2017-01-01"), 7) == []


# ---------- Skrip ----------


@pytest.fixture
def csv_folder(tmp_path):
    rows = pd.DataFrame([*_history(days=180), *_history(store_nbr=9)]).assign(id=lambda frame: range(len(frame)))
    rows.to_csv(tmp_path / "train.csv", index=False)
    pd.DataFrame(
        [{"store_nbr": n, "city": "Quito", "state": "Pichincha", "type": "D", "cluster": 13} for n in (1, 2, 3, 9)]
    ).to_csv(tmp_path / "stores.csv", index=False)
    oil = pd.DataFrame({"date": ["2016-12-01", "2016-12-02"], "dcoilwtico": [50.1, None]})
    oil.to_csv(tmp_path / "oil.csv", index=False)
    pd.DataFrame([{
        "date": "2016-12-25", "type": "Holiday", "locale": "National", "locale_name": "Ecuador",
        "description": "Navidad", "transferred": False,
    }]).to_csv(tmp_path / "holidays_events.csv", index=False)
    return tmp_path


def test_loader_and_batch_refuse_a_database_that_is_not_a_demo(csv_folder, monkeypatch, capsys):
    with committing_session() as db:
        for script, arguments in ((load_favorita, [str(csv_folder)]), (ai_batch, [])):
            monkeypatch.setattr(script, "SessionLocal", lambda: db)
            assert script.main(arguments) == 1
            assert "demo" in capsys.readouterr().err
        assert all(db.query(table).count() == 0 for table in (Store, SalesTransaction, AIPredictionLog))


def test_loader_takes_only_what_the_demo_needs_and_can_run_again(csv_folder, monkeypatch, capsys):
    with committing_session() as db:
        settings = settings_repo.find(db) or settings_repo.add(db)
        settings.is_demo = True
        db.commit()
        monkeypatch.setattr(load_favorita, "SessionLocal", lambda: db)
        for _ in range(2):
            assert load_favorita.main([str(csv_folder)]) == 0
            sold = db.query(SalesTransaction).all()
            assert {row.store_nbr for row in sold} == {1}
            assert min(row.date for row in sold) == load_favorita.FIRST_DAY
            assert db.query(Store).count() == 4
            assert {row.dcoilwtico for row in db.query(OilPrice)} == {50.1, None}
            assert db.query(HolidayEvent).count() == 1

        assert load_favorita.main([str(csv_folder / "kosong")]) == 1
        assert "train.csv" in capsys.readouterr().err
