"""Read-only checks for the frozen CESNET bundle. Never deserialize checkpoints here."""
import hashlib
import json
from pathlib import Path

import pyarrow as pa
import pyarrow.parquet as pq

BUNDLE = Path("data/processed/fixed_fusion_50_50")
FILES = {
    "history": Path("data/processed/institutions_hourly_prepared.parquet"),
    "forecasts": BUNDLE / "test_operational_predictions.parquet",
    "configuration": BUNDLE / "frozen_config.json",
    "xgboost": Path("models/xgboost/previous_hour_residual/xgb_temporal_context_scene_residual.json"),
    "lstm_42": Path("models/recurrent/residual_gb_40/lstm_residual_gb_24h.pt"),
    **{
        f"lstm_{seed}": Path(f"models/recurrent/residual_gb_multiseed/seed_{seed}/lstm_residual_gb_24h.pt")
        for seed in (43, 44)
    },
}

UTC = pa.timestamp("us", tz="UTC")
COMMON = {"id_institution": pa.int64(), "target_time": UTC, "target_n_bytes": pa.int64()}
SCHEMAS = {
    "history": {
        **COMMON, "time": UTC, "n_bytes": pa.int64(), "n_flows": pa.int64(),
        "n_packets": pa.int64(), "tcp_udp_ratio_bytes": pa.float64(),
        "tcp_udp_ratio_packets": pa.float64(), "dir_ratio_bytes": pa.float64(),
        "dir_ratio_packets": pa.float64(),
    },
    "forecasts": {
        **COMMON, "previous_hour": pa.int64(), "rnn_available": pa.bool_(),
        "xgb_temporal_context_scene_residual": pa.float64(), "lstm_ensemble": pa.float64(),
        "gru_ensemble": pa.float64(), "fusion_50_50": pa.float64(),
        "fusion_50_50_fallback_xgb": pa.float64(),
    },
}


def valid_table(path: Path, required: dict[str, pa.DataType]) -> bool:
    try:
        with pq.ParquetFile(path) as table:
            schema = table.schema_arrow
            split = schema.field("split").type
            if pa.types.is_dictionary(split):
                split = split.value_type
            return (table.metadata.num_rows > 0 and split == pa.string()
                    and all(schema.field(k).type == v for k, v in required.items()))
    except (OSError, pa.ArrowException, KeyError, ValueError):
        return False


def model_checks(root: Path) -> dict[str, bool]:
    checks = dict.fromkeys(["configuration", "xgboost", "lstm_42", "lstm_43", "lstm_44"], False)
    try:
        config = json.loads((root / FILES["configuration"]).read_bytes())
        lstm = config["lstm"]
        xgb = config["xgboost"]
        features = xgb["features"]
        members = lstm["members"]
        if not (
            config["unit"] == "bytes" and config["key"] == ["id_institution", "target_time"]
            and config["weights"] == {"lstm_ensemble": 0.5, "xgb_temporal_context_scene_residual": 0.5}
            and (lstm["window_hours"], lstm["hidden"], lstm["layers"]) == (24, 32, 1)
            and [m["seed"] for m in members] == [42, 43, 44]
            and isinstance(features, list) and len(features) == len(set(features)) == 25
            and all(isinstance(f, str) and f for f in features)
        ):
            return checks
        models = {"xgboost": xgb, **{f"lstm_{m['seed']}": m for m in members}}
        for name, model in models.items():
            digest = model["sha256"]
            if (model["path"] != FILES[name].as_posix() or not isinstance(digest, str)
                    or len(digest) != 64 or len(bytes.fromhex(digest)) != 32):
                return checks
    except (OSError, KeyError, TypeError, ValueError):
        return checks

    checks["configuration"] = True
    for name, model in models.items():
        try:
            data = (root / FILES[name]).read_bytes()
            if not data or hashlib.sha256(data).hexdigest() != model["sha256"]:
                continue
            if name == "xgboost" and json.loads(data)["learner"]["feature_names"] != features:
                checks["configuration"] = False
                continue
            checks[name] = True
        except (OSError, KeyError, TypeError, ValueError):
            continue
    return checks


def check_artifacts(root: Path) -> dict[str, bool]:
    tables = {name: valid_table(root / FILES[name], schema) for name, schema in SCHEMAS.items()}
    return {**tables, **model_checks(root)}
