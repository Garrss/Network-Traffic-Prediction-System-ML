import asyncio
import json
from datetime import datetime, timezone
from pathlib import Path
from tempfile import TemporaryDirectory

import httpx
import pyarrow as pa
import pyarrow.parquet as pq
import pytest

from app.config import BACKEND, Settings, load_settings
from app.main import create_app
from app.traffic import CACHE, HOUR, TrafficRepository
from app.traffic_api import repository

START = datetime(2023, 10, 29, tzinfo=timezone.utc)
PARAMS = dict(id_institution=0, start=START.isoformat(), end=(START + 4*HOUR).isoformat())
ROUTES = ["history", "summary", "peak", "patterns", "protocols"]


def get(app, path, **params):
    async def fetch():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),
                                     base_url="http://test/api/v1/") as client:
            return await client.get(path, params=params)
    return asyncio.run(fetch())


@pytest.fixture
def api():
    app = create_app(Settings(_env_file=None, env="local", database_url=None))
    with TemporaryDirectory() as directory:
        path = Path(directory) / "test.parquet"
        pq.write_table(pa.table({
            "id_institution": [0]*3, "time": [START, START+HOUR, START+3*HOUR],
            "n_bytes": [450000000, 450000000, 0], "n_flows": [1, 2, 3], "n_packets": [3, 4, 5],
            "tcp_udp_ratio_bytes": [0.7]*3, "tcp_udp_ratio_packets": [0.8]*3,
            "dir_ratio_bytes": [0.1]*3, "dir_ratio_packets": [0.2]*3,
            "target_n_bytes": [1, 2, 3], "split": ["train", None, "test"]
        }), path)
        app.dependency_overrides[repository] = lambda: TrafficRepository(path)
        yield app


def test_history(api):
    response = get(api, "traffic/history", **PARAMS)
    assert response.status_code == 200
    data = response.json()
    assert data["requested_hours"] == 4 and data["observations"] == 3
    assert data["rows"][-1]["n_bytes"] == 0
    assert "target" not in response.text and "split" not in response.text
    short = dict(PARAMS, start="2023-10-29T02:00:00+02:00", end="2023-10-29T01:00:00Z")
    compact = get(api, "traffic/history", **short, format="playground").json()
    assert compact == {"id": "0", "target": 1698541200000,
                       "rows": [[1698537600000, 450000000, 1, 3, 0.7, 0.8, 0.1, 0.2]]}


def test_stats(api):
    summary = get(api, "traffic/summary", **PARAMS).json()
    assert summary["total_gb"] == 0.9 and summary["mean_mbps"] == pytest.approx(2/3)
    assert summary["total_packets"] == 12 and summary["total_flows"] == 6
    peak = get(api, "traffic/peak", **PARAMS).json()
    assert peak["peak_mbps"] == 1 and peak["peak"]["n_flows"] == 1
    buckets = get(api, "traffic/patterns", **PARAMS).json()["buckets"]
    assert [(v["key"], v["observations"]) for v in buckets] == [(2, 2), (4, 1)]
    assert get(api, "traffic/patterns", **PARAMS, group_by="weekday").json()["buckets"][0]["key"] == 6
    ratios = get(api, "traffic/protocols", **PARAMS).json()["rows"]
    assert ratios[0]["tcp_udp_ratio_bytes"] == 0.7 and "n_bytes" not in ratios[0]
    assert get(api, "institutions/0/coverage").json()["missing_inside_span"] == 1


@pytest.mark.parametrize("route", ROUTES)
def test_empty_and_unknown(api, route):
    path = "traffic/" + route
    empty = dict(PARAMS, start=(START+2*HOUR).isoformat(), end=(START+3*HOUR).isoformat())
    result = get(api, path, **empty).json()
    assert result["observations"] == 0
    assert result.get("peak") is None and result.get("mean_mbps") is None
    assert get(api, path, **dict(PARAMS, id_institution=1)).status_code == 404


@pytest.mark.parametrize("change", [{"start":"2023-10-29T00:00:00"}, {"end":PARAMS["start"]},
    {"id_institution":-1}, {"start":"2023-10-29T00:30Z"}, {"end":"2030-01-01T00:00Z"}])
def test_invalid(api, change):
    assert get(api, "traffic/history", **{**PARAMS, **change}).status_code == 422


def test_unavailable(api):
    assert get(api, "institutions").status_code == 503
    api.dependency_overrides[repository] = lambda: TrafficRepository(Path("absent.parquet"))
    for url, params in [("traffic/history", PARAMS), ("institutions/0/coverage", {})]:
        result = get(api, url, **params)
        assert result.status_code == 503 and "absent.parquet" not in result.text


def test_real_data():
    settings = load_settings()
    if not settings.database_url or not CACHE.exists():
        pytest.skip("Requires synced CESNET data")
    app = create_app(settings)
    try:
        items = get(app, "institutions").json()
        assert len(items) == 283 and items[0]["id"] == 0 and items[-1]["id"] == 284
        assert get(app, "institutions/0").json() == items[0]
        assert get(app, "institutions/999").status_code == 404
        assert get(app, "institutions/0/coverage").json()["observations"] == 6717
        for route in ROUTES:
            assert get(app, "traffic/"+route, **PARAMS).status_code == 200
        fixture = BACKEND.parent / "Frontend/src/features/playground/infrastructure/history.json"
        for key, rows in json.loads(fixture.read_bytes()).items():
            start = datetime.fromtimestamp(rows[0][0]/1000, timezone.utc)
            end = datetime.fromtimestamp(rows[-1][0]/1000, timezone.utc) + HOUR
            result = get(app, "traffic/history", id_institution=key, format="playground",
                         start=start.isoformat(), end=end.isoformat()).json()
            assert result["rows"] == rows
    finally:
        app.state.engine.dispose()
