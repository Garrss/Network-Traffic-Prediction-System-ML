from datetime import date, datetime, timezone
from pathlib import Path
from tempfile import TemporaryDirectory

import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.csv as csv
import pyarrow.parquet as pq
import pytest
from sqlalchemy import select

from app.artifacts import FILES, UTC
from app.config import load_settings
from app.database import build_engine
from app.models import institutions
from app.sync_dataset import assemble
from app.traffic import (CACHE, HOUR, MEASURES, TrafficRepository, calendar_features,
                         load_holidays, traffic_units, utc_hour)

START = datetime(2024, 1, 1, tzinfo=timezone.utc)


def sample(target=10):
    clock = pa.chunked_array([[START + i * HOUR for i in range(4)]], type=UTC)
    raw = pa.table({"id_time": [0, 1, 3], **{k: [0, 10, 50] for k in MEASURES}})
    pairs = pa.table({"id_institution": [284], "time": [START], "target_time": [START + HOUR],
                      "target_n_bytes": [target], "split": ["train"], **{k: [0] for k in MEASURES}})
    return assemble(284, raw, clock, pairs)


def test_history_and_target_are_separate():
    with TemporaryDirectory() as tmp:
        path = Path(tmp) / "history.parquet"
        pq.write_table(sample(), path)
        repo = TrafficRepository(path)
        history = repo.history(284, START, START+3*HOUR)
        assert history["n_bytes"].to_pylist() == [0, 10]
        assert "target_n_bytes" not in history.column_names
        assert repo.history(284, START+3*HOUR, START+4*HOUR)["n_bytes"][0].as_py() == 50
        assert repo.targets(284, START, START+HOUR).num_rows == 0
        assert repo.targets(284, START+HOUR, START+4*HOUR)["target_n_bytes"].to_pylist() == [10]
        assert repo.coverage(284)["missing_inside_span"] == 1
        assert not len(repo.history(1, START, START+HOUR))
        with pytest.raises(KeyError):
            repo.coverage(1)
        with pytest.raises(ValueError):
            repo.history(284, START, START)


def test_bad_target_rejected():
    with pytest.raises(ValueError, match="target_n_bytes"):
        sample(50)


def test_time_and_units():
    assert traffic_units(450_000_000) == (0.45, 1)
    with pytest.raises(ValueError):
        traffic_units(-1)
    for invalid in (START.replace(tzinfo=None), START.replace(minute=30)):
        with pytest.raises(ValueError):
            utc_hour(invalid)
    assert calendar_features(START-HOUR, {date(2024, 1, 1)})["is_listed_holiday"]
    spring = datetime(2024, 3, 31, tzinfo=timezone.utc)
    assert [calendar_features(spring+i*HOUR, set())["local_time"].hour for i in (0, 1)] == [1, 3]
    fall = datetime(2023, 10, 29, tzinfo=timezone.utc)
    assert [calendar_features(fall+i*HOUR, set())["local_time"].fold for i in (0, 1)] == [0, 1]


def test_published_dataset():
    settings = load_settings()
    if not settings.database_url or not CACHE.exists():
        pytest.skip("Run python -m app.sync_dataset first")
    root = settings.artifact_root
    assert date(2024, 1, 1) in load_holidays(root)
    ids = set(csv.read_csv(root / "Extracted/institutions/identifiers.csv")["id_institution"].to_pylist())
    engine = build_engine(settings)
    try:
        with engine.connect() as conn:
            assert set(conn.scalars(select(institutions.c.id))) == ids
    finally:
        engine.dispose()
    cols = ["id_institution", "time", "target_time", "target_n_bytes", "split", *MEASURES]
    with pq.ParquetFile(CACHE) as f:
        assert f.num_row_groups == len(ids) == 283
        assert f.metadata.num_rows == 1880182
        for j, i in enumerate(sorted(ids)):
            stats = f.metadata.row_group(j).column(0).statistics
            assert stats.min == stats.max == i
    cached = pq.read_table(CACHE, columns=cols, filters=[("target_n_bytes", ">=", 0)])
    source = pq.read_table(root / FILES["history"], columns=cols)
    assert len(cached) == len(source) == 1877363
    for col in cols:
        expected = source[col].cast(pa.string()) if col == "split" else source[col]
        assert cached[col].equals(expected), col
    assert len(pc.unique(cached["id_institution"])) == 283
    repo = TrafficRepository()
    assert repo.coverage(0)["missing_inside_span"] == 1
    last = datetime(2024, 7, 14, 21, tzinfo=timezone.utc)
    assert repo.history(0, last, last+HOUR)["n_bytes"].to_pylist() == [47724906088]
