import asyncio
import json
from datetime import datetime

import httpx
import pytest

from app.artifacts import FILES
from app.config import BACKEND, Settings, load_settings
from app.main import create_app

FIXTURES = BACKEND.parent / "Frontend/src/features"


def get(api, path="forecasts", **params):
    async def fetch():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=api),
                                     base_url="http://test/api/v1/") as client:
            return await client.get(path, params=params)
    return asyncio.run(fetch())


@pytest.fixture
def api():
    settings = load_settings()
    if not (settings.artifact_root / FILES["forecasts"]).exists():
        pytest.skip("Research artifacts not installed")
    return create_app(settings)


def test_missing_artifact_is_sanitized():
    tmp_path = BACKEND / 'missing-artifacts'
    api = create_app(Settings(_env_file=None, env="local", artifact_root=tmp_path))
    for path in ("forecasts", "forecasts/institutions", "evaluations/models"):
        res = get(api, path, id_institution=8)
        assert res.status_code == 503
        assert str(tmp_path) not in res.text


@pytest.mark.parametrize("params", [{}, {"id_institution": -1},
    {"id_institution": 8, "start": "2024-06-03T12:00"},
    {"id_institution": 8, "start": "2024-06-03T12:30Z"},
    {"id_institution": 8, "start": "2024-06-03T12:00Z", "end": "2024-06-03T12:00Z"}])
def test_invalid_query(params):
    assert get(create_app(), **params).status_code == 422


def test_catalogue_and_range(api):
    info = get(api, "forecasts/institutions").json()
    assert (len(info["institutions"]), len(info["hours"])) == (280, 1008)
    assert (info["targets"], info["fallbacks"]) == (280826, 2216)
    assert get(api, id_institution=999999).status_code == 404
    assert get(api, id_institution=8, end=info["hours"][0]).json() == []
    row, = get(api, id_institution=8, start="2024-06-03T14:00+02:00", end="2024-06-03T13:00Z").json()
    assert row["hourStart"] == "2024-06-03T12:00:00Z"
    assert row["fallback"] and row["predictedBytes"] == row["xgbBytes"]
    assert row["lstmBytes"] is row["gruBytes"] is row["fusionBytes"] is None


def test_replay_matches_original_export(api):
    rows = json.loads((FIXTURES / "forecast/infrastructure/replay.json").read_bytes())
    for id_ in {r["institutionId"] for r in rows}:
        actual = get(api, id_institution=id_).json()
        expected = sorted((r for r in rows if r["institutionId"] == id_), key=lambda r: r["hourStart"])
        for a, e in zip(actual, expected, strict=True):
            assert datetime.fromisoformat(a["hourStart"]) == datetime.fromisoformat(e["hourStart"])
            for key in ("institutionId", "previousBytes", "observedBytes"):
                assert a[key] == e[key]
            for key in ("xgbBytes", "lstmBytes", "predictedBytes"):
                assert a[key] == pytest.approx(e[key], abs=0.00051) if e[key] is not None else a[key] is None
            if not a["fallback"]:
                assert a["gruBytes"] is not None
                assert a["predictedBytes"] == a["fusionBytes"] == (a["lstmBytes"] + a["xgbBytes"]) / 2


def test_evaluation_matches_published_report(api):
    expected = json.loads((FIXTURES / "evaluation/infrastructure/report.json").read_bytes())
    assert get(api, "evaluations/models").json() == expected
