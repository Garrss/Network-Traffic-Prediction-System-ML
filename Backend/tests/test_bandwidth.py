import asyncio
import json
from datetime import datetime
from types import SimpleNamespace

import httpx
import pytest

from app.bandwidth import GB, TABLES, Profile, reserve
from app.config import BACKEND, Settings, load_settings
from app.main import create_app
from app.traffic import CACHE

STAMP = "2024-07-10T12:00:00Z"
START = dict(id_institution=241, start=STAMP)


def call(api, path, payload=None):
    async def fetch():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=api),
                                     base_url="http://test/api/v1/bandwidth/") as client:
            if payload is None:
                return await client.get(path)
            return await client.post(path, json=payload)
    return asyncio.run(fetch())


@pytest.fixture(scope="module")
def api():
    pytest.importorskip("pandas")
    settings = load_settings()
    if not (settings.artifact_root / TABLES / "allocation_plan.json").is_file():
        pytest.skip("Research reports required")
    return create_app(settings)


def test_report_matches_frontend_reference(api):
    path = BACKEND.parent / "Frontend/src/features/bandwidth/infrastructure/report.json"
    assert call(api, "report").json() == json.loads(path.read_bytes())


def test_unavailable_reports():
    api = create_app(Settings(_env_file=None, env="local", artifact_root=BACKEND / "absent"))
    response = call(api, "report")
    assert response.status_code == 503
    assert response.json() == {"error": "Allocation data unavailable"}


@pytest.mark.parametrize("limit,policy,expected", [
    (.05, "fusion", 66356631.38272046), (.01, "xgboost", 355343697.8384837)])
def test_recommendation_parity(api, limit, policy, expected):
    pytest.importorskip("torch")
    pytest.importorskip("xgboost")
    if not CACHE.exists():
        pytest.skip("Traffic cache required")
    payload = dict(id_institution=241, target="2024-07-10T14:00:00+02:00", limit=limit)
    res = call(api, "allocate", payload)
    assert res.status_code == 200
    data = res.json()
    assert data["policy"] == policy and data["hourStart"] == STAMP
    assert data["block"] == "low_2"
    assert data["reservedBytes"] == pytest.approx(expected, abs=1000)
    assert "observedBytes" not in data and "congested" not in data
    assert data["reservedMbps"] == pytest.approx(expected * 8 / 3_600_000_000, abs=.000003)
    replay = call(api, "simulate", dict(START, limit=limit, hours=1)).json()
    assert replay["rows"][0]["reservedBytes"] == pytest.approx(expected)
    assert replay["congestion"] == (1 if limit == .05 else 0)


@pytest.mark.parametrize("hours", [24, 48, 72])
def test_replay_balance(api, hours):
    replay = call(api, "simulate", dict(START, hours=hours)).json()
    rows = replay["rows"]
    assert replay["targets"] == len(rows) == hours
    assert replay["congestion"] == sum(r["congested"] for r in rows)/hours
    assert replay["reservedGB"] == pytest.approx(sum(r["reservedBytes"] for r in rows)/GB)
    actual = sum(r["observedBytes"] for r in rows)/GB
    assert replay["reservedGB"] + replay["shortfallGB"] == pytest.approx(actual + replay["wasteGB"])
    for row in rows:
        assert row["baseBytes"] + row["marginBytes"] == pytest.approx(row["reservedBytes"])
        assert row["wasteBytes"] * row["shortfallBytes"] == 0


def test_gap_population_and_fallback(api):
    payload = dict(id_institution=8, start="2024-06-02T22:00Z", hours=48)
    op = call(api, "simulate", payload).json()
    assert (op["targets"], op["missingHours"], op["excludedHours"]) == (46, 2, 0)
    first = op["rows"][0]
    assert first["fallback"] and first["source"] == "xgboost"
    shared = call(api, "simulate", dict(payload, population="shared", policy="hybrid")).json()
    assert (shared["targets"], shared["missingHours"], shared["excludedHours"]) == (21, 2, 25)
    assert not any(r["fallback"] for r in shared["rows"])


def test_floor_and_hybrid_use_only_previous_busy_flag():
    profile = Profile(p95=1000, p99=2000, band="high")
    pred = SimpleNamespace(hourStart=datetime.fromisoformat(STAMP), previousBytes=1000, fusionBytes=100)
    cfg = dict(policy="fusion_floor", margin="multiplier", parameter=2, gamma=.5)
    assert reserve(pred, profile, cfg).reservedBytes == pytest.approx(1500)
    assert reserve(pred, profile, dict(cfg, policy="hybrid")).reservedBytes == pytest.approx(3000)
    pred.previousBytes = 999
    assert reserve(pred, profile, cfg).reservedBytes == pytest.approx(300)
    assert reserve(pred, profile, dict(cfg, policy="hybrid")).reservedBytes == pytest.approx(300)


@pytest.mark.parametrize("params,status", [
    (dict(limit=.2), 422), (dict(hours=0), 422), (dict(hours=73), 422),
    (dict(policy="lstm"), 422), (dict(policy="unknown"), 422),
    (dict(start="2024-07-10T12:30Z"), 422), (dict(start="2024-07-10T12:00"), 422),
    (dict(id_institution=999999), 404), (dict(start="2025-07-10T12:00Z"), 404),
    (dict(observedBytes=100), 422),
])
def test_invalid_simulation(api, params, status):
    assert call(api, "simulate", START | params).status_code == status
