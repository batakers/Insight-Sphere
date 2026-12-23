"""Batch AI demo (SPEC 4.7): model Favorita, fitur, tanggal yang diputar ulang, dan pemuat datanya."""
from datetime import date, timedelta

import pandas as pd
import pytest

from domains.dataset.models import HolidayEvent, SalesTransaction, Store
from domains.intelligence import model_files, model_runner
from domains.intelligence.feature_engineering import NO_HOLIDAY, SALES_FEATURES, build_features
from domains.intelligence.accuracy import measure
from domains.intelligence.models import AIBatchRun, AIPredictionLog
from domains.intelligence.schemas import HORIZONS
from domains.settings import repository as settings_repo
from scripts import ai_batch, load_favorita, train_favorita
from tests.factories import add_branch, committing_session

TODAY = date(2026, 12, 23)
# Perkiraan per jangka waktu tepat setelah model dilatih (23 Desember 2026). Versi XGBoost lain pernah salah
# membaca nilai dasar model lama tanpa pesan error. Ganti angka ini hanya setelah model dilatih ulang.
GOLDEN = {
    7: [994.757, 5.436, 0],
    14: [1026.835, 6.588, 0],
    21: [1001.211, 5.964, 0],
    28: [1022.458, 6.35, 0],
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
    db.add(HolidayEvent(
        date=date(2016, 12, 25), type="Holiday", locale="National", locale_name="Ecuador", description="Navidad",
    ))
    add_branch(db, 1, ml_store_nbr=1)
    add_branch(db, 2, ml_store_nbr=2)
    add_branch(db, 3)
    db.flush()


def test_the_saved_model_still_gives_the_numbers_it_gave_after_training():
    row = {name: 1.0 for name in SALES_FEATURES} | {
        "ratio_average_7d": 1.2, "ratio_lag_1": 1.4, "ratio_lag_7": 1.3, "ratio_spread_7d": 0.3, "day_of_week": 2,
        "is_weekend": False, "is_month_end": False, "is_holiday": False, "days_to_next_holiday": 2,
        "holidays_past_28d": 1, "days_since_payday": 6, "paydays_past_28d": 2, "usual_sales": 1000.0,
    }
    for days in HORIZONS:
        row |= {f"holidays_next_{days}d": days // 7, f"paydays_next_{days}d": days // 14}
    rows = pd.DataFrame([
        row, {**row, "usual_sales": 10.0, "ratio_average_7d": 0.5, "ratio_lag_1": 0.2}, {**row, "usual_sales": 0.0},
    ])
    for horizon, expected in GOLDEN.items():
        assert model_files.load(horizon).predict(rows).tolist() == pytest.approx(expected, rel=1e-3)


def test_features_know_earlier_sales_and_the_coming_calendar():
    sales = pd.DataFrame(_history(days=40, last=date(2016, 12, 31)))
    sales["sales"] = range(len(sales))  # baris pertama 0, jadi dianggap belum mulai dijual
    sales["date"] = pd.to_datetime(sales["date"])
    rows = build_features(sales, pd.Series(pd.to_datetime(["2016-12-24", "2016-12-25", "2016-12-30"])))

    assert len(rows) == len(sales) - 1
    last = rows.iloc[-1]
    # Terjual 38 hari ini; 28 hari sebelumnya 10 sampai 37, tujuh hari sebelumnya 31 sampai 37.
    assert (last["sales"], last["usual_sales"], last["recent_sales"]) == (38, 23.5, 34)
    assert last["ratio_lag_1"] == pytest.approx(37 / 23.5) and last["ratio_average_7d"] == pytest.approx(34 / 23.5)
    assert last["is_month_end"] and last["days_since_payday"] == 0
    by_day = rows.set_index("date")
    day = by_day.loc["2016-12-20"]
    assert (day["days_since_payday"], day["days_to_next_holiday"]) == (5, 4)
    assert (day["holidays_next_7d"], day["holidays_next_14d"], day["holidays_past_28d"]) == (2, 3, 0)
    assert (day["paydays_next_7d"], day["paydays_next_14d"], day["paydays_past_28d"]) == (0, 1, 2)
    # Hari ini tidak ikut hitungan "berikutnya".
    assert (by_day.loc["2016-12-30", "is_holiday"], by_day.loc["2016-12-30", "holidays_next_7d"]) == (True, 0)
    assert by_day.loc["2016-12-31", "days_to_next_holiday"] == NO_HOLIDAY


def test_training_target_is_the_average_of_the_days_after():
    """Skrip lama memakai jendela yang melihat ke belakang, jadi modelnya belajar mengulang masa lalu."""
    ahead = train_favorita.next_average(pd.Series(range(20), dtype="float64"), 7)

    assert ahead[10] == sum(range(11, 18)) / 7
    assert ahead[12] == sum(range(13, 20)) / 7
    assert ahead[13:].isna().all()  # belum genap 7 hari


def test_training_never_sees_the_test_period(monkeypatch):
    monkeypatch.setattr(train_favorita, "ROUNDS", 5)
    sales = pd.DataFrame(_history(days=200, last=date(2017, 2, 1)))
    sales["date"] = pd.to_datetime(sales["date"])
    sales["sales"] = 100.0 + sales["date"].dt.dayofyear % 13
    changed = sales.assign(sales=sales["sales"].where(sales["date"] < pd.Timestamp(model_runner.REPLAY_FROM), 9999))
    no_holidays = pd.Series([], dtype="datetime64[ns]")

    models = [train_favorita.fit(build_features(data, no_holidays), 7, "cpu") for data in (sales, changed)]

    assert models[0].tree.get_dump() == models[1].tree.get_dump()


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
        assert effects == pytest.approx(row.predicted_value - row.details["usual"], abs=0.01)
        now = {driver["factor"]: driver["now"] for driver in row.details["drivers"]}
        assert (now["holiday"], now["weekday"], now["payday"]) == (1, 2, 6)
        assert now["sales"] == pytest.approx(next(d["usual"] for d in row.details["drivers"] if d["factor"] == "sales"))


def test_a_group_that_stopped_selling_is_forecast_at_zero(db_session):
    _fill(db_session)
    db_session.query(SalesTransaction).filter(
        SalesTransaction.family == "BOOKS", SalesTransaction.date > date(2016, 11, 15)
    ).update({"sales": 0.0})
    model_runner.run_batch(db_session, TODAY)

    row = db_session.query(AIPredictionLog).filter_by(family="BOOKS", horizon_days=7).one()
    assert row.predicted_value == 0
    assert all(driver["effect"] == 0 for driver in row.details["drivers"])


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
            assert db.query(HolidayEvent).count() == 1

        assert load_favorita.main([str(csv_folder / "kosong")]) == 1
        assert "train.csv" in capsys.readouterr().err
