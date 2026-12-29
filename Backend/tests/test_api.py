import asyncio
import hashlib
import json
from pathlib import Path
from tempfile import TemporaryDirectory

import httpx
import pyarrow as pa
import pyarrow.parquet as pq
import pytest
from pydantic import ValidationError

from app.config import Settings, load_settings
from app.main import create_app
from app.artifacts import FILES, SCHEMAS

SYSTEM = "/api/v1/system"
ORIGIN = "http://localhost:5173"


@pytest.fixture
def artifact_root():
    # Windows sandbox and desktop users can have separate ACLs on pytest's shared temp root.
    with TemporaryDirectory(prefix="cesnet-") as directory:
        yield Path(directory)


@pytest.fixture
def api(artifact_root):
    return create_app(Settings(_env_file=None, env="local", database_url=None, artifact_root=artifact_root, cors_origins=[ORIGIN]))


def request(api, path, method="GET", **kwargs):
    async def send():
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=api), base_url="http://test"
        ) as client:
            return await client.request(method, path, **kwargs)
    return asyncio.run(send())


def test_health_and_docs(api):
    assert request(api, SYSTEM + "/health").json() == {"status": "ok"}
    assert request(api, "/docs").status_code == 200
    paths = request(api, "/openapi.json").json()["paths"]
    assert "503" in paths[SYSTEM + "/readiness"]["get"]["responses"]


def test_readiness_changes_without_restart(api, artifact_root):
    result = request(api, SYSTEM + "/readiness")
    assert result.status_code == 503
    assert artifact_root.name not in result.text
    assert not any(result.json()["checks"].values())
    make_bundle(artifact_root)
    result = request(api, SYSTEM + "/readiness")
    assert result.status_code == 200 and result.json()["status"] == "ready"
    (artifact_root / FILES["forecasts"]).write_bytes(b"")
    result = request(api, SYSTEM + "/readiness")
    assert result.status_code == 503 and not result.json()["checks"]["forecasts"]


def test_cors(api):
    headers = {"Origin": ORIGIN, "Access-Control-Request-Method": "GET"}
    result = request(api, SYSTEM + "/health", "OPTIONS", headers=headers)
    assert result.headers["access-control-allow-origin"] == ORIGIN
    headers["Origin"] = "https://untrusted.example"
    result = request(api, SYSTEM + "/health", "OPTIONS", headers=headers)
    assert result.status_code == 400 and "access-control-allow-origin" not in result.headers


def test_errors(api):
    @api.get("/test")
    def broken(number: int):
        raise RuntimeError("private detail")

    assert request(api, "/missing").json() == {"error": "Not Found"}
    assert request(api, "/test").status_code == 422
    response = request(api, "/test?number=1", headers={"Origin": ORIGIN})
    assert response.status_code == 500 and "private detail" not in response.text
    assert response.headers["access-control-allow-origin"] == ORIGIN


def test_settings(monkeypatch, artifact_root):
    monkeypatch.setenv("CESNET_ARTIFACT_ROOT", str(artifact_root))
    assert Settings(_env_file=None).artifact_root == artifact_root
    with pytest.raises(ValidationError):
        Settings(_env_file=None, artifact_root="relative")
    with pytest.raises(ValidationError):
        Settings(_env_file=None, cors_origins=["https://example.org/path"])


def test_method_and_logging(api, caplog):
    with caplog.at_level("INFO", logger="cesnet.api"):
        response = request(api, SYSTEM + "/health?token=private", "POST")
    assert response.status_code == 405 and "GET" in response.headers["allow"]
    assert "POST /api/v1/system/health 405" in caplog.text
    assert "token=private" not in caplog.text


def test_invalid_log_level():
    with pytest.raises(ValidationError):
        Settings(_env_file=None, log_level="VERBOSE")


def make_bundle(root):
    for path in FILES.values():
        (root / path).parent.mkdir(parents=True, exist_ok=True)
    for name, fields in SCHEMAS.items():
        schema = pa.schema({**fields, "split": pa.string()})
        pq.write_table(pa.Table.from_pylist([{"split": "test"}], schema=schema), root / FILES[name])

    def model(name, data):
        (root / FILES[name]).write_bytes(data)
        return {"path": FILES[name].as_posix(), "sha256": hashlib.sha256(data).hexdigest()}

    features = [f"feature_{i}" for i in range(25)]
    tree = json.dumps({"learner": {"feature_names": features}}).encode()
    config = {
        "unit": "bytes", "key": ["id_institution", "target_time"],
        "weights": {"lstm_ensemble": 0.5, "xgb_temporal_context_scene_residual": 0.5},
        "xgboost": {**model("xgboost", tree), "features": features},
        "lstm": {"window_hours": 24, "hidden": 32, "layers": 1, "members": [
            {"seed": i, **model(f"lstm_{i}", str(i).encode())} for i in (42, 43, 44)
        ]},
    }
    (root / FILES["configuration"]).write_text(json.dumps(config))
    return config


@pytest.mark.parametrize("name", list(FILES))
def test_corruption_and_recovery(api, artifact_root, name):
    make_bundle(artifact_root)
    target = artifact_root / FILES[name]
    original = target.read_bytes()
    target.write_bytes(b"corrupt")
    result = request(api, SYSTEM + "/readiness")
    assert result.status_code == 503 and not result.json()["checks"][name]
    assert request(api, SYSTEM + "/health").status_code == 200
    target.write_bytes(original)
    assert request(api, SYSTEM + "/readiness").status_code == 200


@pytest.mark.parametrize("case", ["order", "path", "seed", "weights", "digest"])
def test_invalid_config(api, artifact_root, case):
    config = make_bundle(artifact_root)
    match case:
        case "order": config["xgboost"]["features"].reverse()
        case "path": config["xgboost"]["path"] = "../other.json"
        case "seed": config["lstm"]["members"][0]["seed"] = 43
        case "weights": config["weights"]["lstm_ensemble"] = 0.7
        case "digest": config["xgboost"]["sha256"] = None
    (artifact_root / FILES["configuration"]).write_text(json.dumps(config))
    result = request(api, SYSTEM + "/readiness")
    assert result.status_code == 503 and not result.json()["checks"]["configuration"]


@pytest.mark.parametrize("case", ["empty", "timezone", "missing"])
def test_invalid_parquet(api, artifact_root, case):
    make_bundle(artifact_root)
    fields = {**SCHEMAS["history"], "split": pa.string()}
    if case == "timezone":
        fields["time"] = pa.timestamp("us")
    if case == "missing":
        del fields["n_bytes"]
    rows = [] if case == "empty" else [{"split": "train"}]
    pq.write_table(pa.Table.from_pylist(rows, schema=pa.schema(fields)), artifact_root / FILES["history"])
    result = request(api, SYSTEM + "/readiness")
    assert result.status_code == 503 and not result.json()["checks"]["history"]


def test_database_unconfigured(api):
    result = request(api, SYSTEM + "/database")
    assert result.status_code == 503 and result.json()["checks"] == {"database": False}


def test_database_offline(artifact_root):
    make_bundle(artifact_root)
    settings = Settings(_env_file=None, env="local", artifact_root=artifact_root,
                        database_url="postgresql+psycopg://app:private@127.0.0.1:1/cesnet")
    api = create_app(settings)
    assert "private" not in repr(settings)
    for url in ("/database", "/readiness"):
        result = request(api, SYSTEM + url)
        assert result.status_code == 503 and not result.json()["checks"]["database"]
        assert "private" not in result.text
    assert request(api, SYSTEM + "/health").status_code == 200


def test_configured_database_endpoint():
    settings = load_settings()
    if not settings.database_url:
        pytest.skip("No configured database")
    api = create_app(settings)
    try:
        response = request(api, SYSTEM + "/database")
        assert response.status_code == 200
        assert response.json() == {"status": "ready", "checks": {"database": True}}
    finally:
        api.state.engine.dispose()
