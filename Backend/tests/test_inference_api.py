import asyncio
from datetime import datetime, timedelta

import httpx
import pytest

from app.artifacts import FILES
from app.config import Settings, load_settings
from app.main import create_app
from app.traffic import CACHE

TARGET = "2024-07-10T12:00:00Z"
FUSION = {"id_institution": 241, "target": TARGET}
GAP = {"id_institution": 8, "target": "2024-06-03T12:00:00Z"}
HOUR = 3600000
STAMP = 1720612800000
ROW = [STAMP-HOUR, 1200, 10, 20, .25, .4, .5, .6]


def request(app, path, payload=None, **params):
    async def call():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),
                                     base_url="http://test/api/v1/") as client:
            if payload is None:
                return await client.get(path, params=params)
            return await client.post(path, json=payload)
    return asyncio.run(call())


@pytest.fixture(scope="module")
def api():
    pytest.importorskip("torch")
    pytest.importorskip("xgboost")
    settings = load_settings()
    if not (settings.artifact_root / FILES["configuration"]).exists() or not CACHE.exists():
        pytest.skip("Research bundle and Phase 05 cache required")
    return create_app(settings)


def test_missing_bundle_does_not_disable_health():
    settings = Settings(_env_file=None, env="local", artifact_root=CACHE.parent / "missing")
    app = create_app(settings)
    res = request(app, "inference/status")
    assert res.status_code == 503
    assert res.json() == {"error": "Inference engine unavailable"}
    assert request(app, "system/health").status_code == 200


@pytest.mark.parametrize("rows", [
    [], [ROW, ROW], [[STAMP, *ROW[1:]]], [[STAMP+HOUR, *ROW[1:]]],
    [[STAMP-169*HOUR, *ROW[1:]]], [[STAMP-1, *ROW[1:]]],
    [[ROW[0], -1, *ROW[2:]]], [[*ROW[:-1], 1.1]], [ROW[:-1]], [ROW]*169,
])
def test_reject_invalid_input(rows):
    res = request(create_app(), "inference/predict", {"id": "241", "target": STAMP, "rows": rows})
    assert res.status_code == 422


@pytest.mark.parametrize("target", ["2024-07-10T12:30Z", "2024-07-10T12:00"])
def test_requires_aware_hour(target):
    assert request(create_app(), "inference/historical", dict(FUSION, target=target)).status_code == 422


def test_status(api):
    assert request(api, "inference/status").json() == {
        "status": "ready", "profiles": 283, "features": 25, "lstmMembers": 3, "horizonHours": 1}


@pytest.mark.parametrize("payload", [FUSION, GAP, dict(FUSION, id_institution=128)])
def test_historical_matches_replay_and_manual_input(api, payload):
    target = datetime.fromisoformat(payload["target"])
    id_ = payload["id_institution"]
    row, = request(api, "forecasts", id_institution=id_, start=target.isoformat(),
                   end=(target+timedelta(hours=1)).isoformat()).json()
    response = request(api, "inference/historical", payload)
    assert response.status_code == 200
    actual = response.json()
    assert "observedBytes" not in actual
    for key in ("institutionId", "hourStart", "previousBytes", "fallback"):
        assert actual[key] == row[key]
    for key in ("xgbBytes", "predictedBytes", "lstmBytes", "fusionBytes"):
        if row[key] is None:
            assert actual[key] is None
        else:
            assert actual[key] == pytest.approx(row[key], abs=1000, rel=1e-5)
    assert actual["model"] == ("XGBoost Fallback" if row["fallback"] else "Fusion 50/50")
    history = request(api, "traffic/history", id_institution=id_, format="playground",
                      start=(target-timedelta(hours=168)).isoformat(), end=target.isoformat()).json()
    assert request(api, "inference/predict", history).json() == actual
    history["rows"][-1][1] += 1000000000
    changed = request(api, "inference/predict", history).json()
    assert changed["previousBytes"] == actual["previousBytes"] + 1000000000
    assert changed["predictedBytes"] != actual["predictedBytes"]


def test_model_selection_and_missing_history(api):
    for model, field in [("XGBoost", "xgbBytes"), ("LSTM ensemble", "lstmBytes"),
                         ("Fusion 50/50", "fusionBytes")]:
        data = request(api, "inference/historical", dict(FUSION, model=model)).json()
        assert data["model"] == model and data["predictedBytes"] == data[field]
        if model != "XGBoost":
            assert request(api, "inference/historical", dict(GAP, model=model)).status_code == 422
    assert request(api, "inference/historical", dict(GAP, id_institution=999999)).status_code == 404
    for row in (ROW, [STAMP-168*HOUR, *ROW[1:]]):
        payload = {"id": "241", "target": STAMP, "rows": [row]}
        assert request(api, "inference/predict", payload).status_code == 422


@pytest.mark.parametrize("payload,wx,wl", [
    (FUSION, .5, .5), (GAP, 1, 0), (dict(FUSION, model="XGBoost"), 1, 0),
    (dict(FUSION, model="LSTM ensemble"), 0, 1),
])
def test_local_attributions(api, payload, wx, wl):
    plain = request(api, "inference/historical", payload).json()
    assert "explanation" not in plain
    data = request(api, "inference/historical", dict(payload, explain=True)).json()
    e = data.pop("explanation")
    assert data == plain
    assert e["xgbWeight"] == wx and e["lstmWeight"] == wl
    assert e["xgbMethod"] == ("TreeSHAP" if wx else None)
    assert e["lstmMethod"] == ("Integrated Gradients" if wl else None)
    factors = e["factors"]
    assert sum(f["source"] == "XGBoost" for f in factors) == (25 if wx else 0)
    assert sum(f["source"] == "LSTM" for f in factors) == (24 if wl else 0)
    assert (e["lstmReferenceBytes"] is None) == (wl == 0)
    if wx:
        assert {f["key"] for f in factors if f["value"] is None} == set(data["missingFeatures"])
    effects = [f["contributionBytes"] for f in factors]
    assert effects == sorted(effects, key=abs, reverse=True)
    assert abs(e["numericalErrorBytes"]) < 1000
    total = sum(effects) + e["referenceCorrectionBytes"] + e["floorAdjustmentBytes"]
    assert total + e["numericalErrorBytes"] == pytest.approx(e["changeBytes"], abs=1e-5)
    assert e["changeBytes"] + data["previousBytes"] == data["predictedBytes"]


def test_flat_input_and_fusion_weights(api):
    rows = [[STAMP - i*HOUR, *ROW[1:]] for i in [168, *range(24, 0, -1)]]
    payload = dict(id="241", target=STAMP, rows=rows, explain=True)

    def explain(model):
        response = request(api, "inference/predict", dict(payload, model=model))
        assert response.status_code == 200
        return response.json()["explanation"]

    fusion = explain("Auto")
    lstm = explain("LSTM ensemble")
    xgb = explain("XGBoost")
    assert lstm["lstmReferenceBytes"] == 1200
    assert all(f["contributionBytes"] == 0 for f in lstm["factors"])
    separate = {(f["source"], f["key"]): f["contributionBytes"] for f in lstm["factors"] + xgb["factors"]}
    for f in fusion["factors"]:
        assert f["contributionBytes"] == .5 * separate[f["source"], f["key"]]
    assert fusion["floorAdjustmentBytes"] == .5 * (xgb["floorAdjustmentBytes"] + lstm["floorAdjustmentBytes"])


def test_historical_missing_weekly_matches_replay_with_explanation(api):
    target = "2024-06-04T22:00:00Z"
    row, = request(api, "forecasts", id_institution=8, start=target,
                   end="2024-06-04T23:00:00Z").json()
    result = request(api, "inference/historical", dict(id_institution=8, target=target, explain=True))
    assert result.status_code == 200
    data = result.json()
    assert "bytes_lag_168h" in data["missingFeatures"]
    assert data["explanation"]["factors"]
    assert data["predictedBytes"] == pytest.approx(row["predictedBytes"], abs=1000, rel=1e-5)
