"""Read the frozen test split and the corresponding published research scores."""
import csv
import hashlib
import json
from datetime import datetime
from functools import lru_cache
from pathlib import Path

import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.parquet as pq
from pydantic import BaseModel, FiniteFloat

from app.artifacts import BUNDLE, FILES, SCHEMAS, valid_table


class Forecast(BaseModel):
    institutionId: str
    hourStart: datetime
    observedBytes: int
    previousBytes: int
    xgbBytes: FiniteFloat
    lstmBytes: FiniteFloat | None
    gruBytes: FiniteFloat | None
    fusionBytes: FiniteFloat | None
    predictedBytes: FiniteFloat
    fallback: bool


class Catalogue(BaseModel):
    institutions: list[int]
    hours: list[datetime]
    targets: int
    fallbacks: int


class Score(BaseModel):
    model: str
    mae: FiniteFloat
    rmse: FiniteFloat
    wape: FiniteFloat
    bias: FiniteFloat
    busyBias: FiniteFloat
    shortfall: FiniteFloat


class Population(BaseModel):
    targets: int
    busy: int
    institutions: int
    scores: list[Score]


class Interval(BaseModel):
    delta: FiniteFloat
    low: FiniteFloat
    high: FiniteFloat


class Comparison(BaseModel):
    reference: str
    mae: Interval
    shortfall: Interval


class Benchmark(BaseModel):
    threads: int
    batches: int
    median: FiniteFloat
    p95: FiniteFloat
    load: FiniteFloat


class Evaluation(BaseModel):
    shared: Population
    operational: Population
    intervals: list[Comparison]
    days: int
    fallbacks: int
    cpu: Benchmark


def read_bundle(root: Path):
    paths = [root / FILES["forecasts"], root / BUNDLE / "test_operational_manifest.json"]
    return _load(*paths, tuple(p.stat().st_mtime_ns for p in paths))


@lru_cache(maxsize=1)
def _load(path: Path, manifest: Path, revisions: tuple):
    spec = json.loads(manifest.read_bytes())
    with path.open("rb") as stream:
        if hashlib.file_digest(stream, "sha256").hexdigest() != spec["sha256"]:
            raise ValueError("Forecast checksum mismatch")
    if not valid_table(path, SCHEMAS["forecasts"]) or spec["unit"] != "bytes" or spec["split"] != "test":
        raise ValueError("Unexpected forecast schema")
    table = pq.read_table(path, columns=list(SCHEMAS["forecasts"]))
    available = table["rnn_available"]
    for name in table.column_names:
        col = table[name]
        if name in ("lstm_ensemble", "gru_ensemble", "fusion_50_50"):
            if not pc.is_valid(col).equals(available):
                raise ValueError("Inconsistent recurrent availability")
        elif col.null_count:
            raise ValueError("Missing required forecast value")
    xgb = table["xgb_temporal_context_scene_residual"]
    fusion = pc.multiply(pc.add(table["lstm_ensemble"], xgb), 0.5)
    if not fusion.equals(table["fusion_50_50"]):
        raise ValueError("Invalid 50/50 fusion")
    operational = pc.coalesce(fusion, xgb)
    if not operational.equals(table["fusion_50_50_fallback_xgb"]):
        raise ValueError("Invalid fallback")
    catalogue = Catalogue(institutions=sorted(pc.unique(table["id_institution"]).to_pylist()),
                          hours=sorted(pc.unique(table["target_time"]).to_pylist()),
                          targets=len(table), fallbacks=table["fusion_50_50"].null_count)
    if catalogue.targets != spec["rows"] or catalogue.fallbacks != spec["fallback_targets"]:
        raise ValueError("Manifest count mismatch")
    return table, catalogue


def series(table, institution, start, end):
    data = table.filter(pc.equal(table["id_institution"], institution))
    for bound, compare in [(start, pc.greater_equal), (end, pc.less)]:
        if bound is not None:
            data = data.filter(compare(data["target_time"], bound))
    return [Forecast(institutionId=str(institution), hourStart=row["target_time"],
                     observedBytes=row["target_n_bytes"], previousBytes=row["previous_hour"],
                     xgbBytes=row["xgb_temporal_context_scene_residual"],
                     lstmBytes=row["lstm_ensemble"], gruBytes=row["gru_ensemble"],
                     fusionBytes=row["fusion_50_50"], predictedBytes=row["fusion_50_50_fallback_xgb"],
                     fallback=not row["rnn_available"])
            for row in data.sort_by("target_time").to_pylist()]


def evaluation(root: Path, catalogue: Catalogue) -> Evaluation:
    tables = root / "reports/tables"

    def records(name):
        with (tables / "fixed_fusion_test" / f"{name}.csv").open(encoding="utf-8-sig", newline="") as f:
            return list(csv.DictReader(f))

    def population(name, count, expected):
        rows = records(name + "_scores")
        if len(rows) != count or len({r["forecast"] for r in rows}) != count:
            raise ValueError("Invalid model roster")
        first = rows[0]
        for r in rows:
            if (int(r["shared_targets"]) != expected or r["busy_targets"] != first["busy_targets"]
                    or r["institutions"] != first["institutions"]):
                raise ValueError("Inconsistent score population")
        return Population(targets=expected, busy=first["busy_targets"], institutions=first["institutions"],
                          scores=[Score(model=r["forecast"], mae=r["mae_gb"], rmse=r["rmse_gb"],
                                        wape=r["wape_pct"], bias=r["forecast_bias_pct"],
                                        busyBias=r["busy_bias_pct"], shortfall=r["busy_shortfall_gb"])
                                  for r in rows])

    pairs = records("paired_intervals")
    if len({r["days"] for r in pairs}) != 1:
        raise ValueError("Missing or inconsistent intervals")
    grouped = {}
    for r in pairs:
        grouped.setdefault(r["reference"], {})[r["metric"]] = Interval(
            delta=r["difference"], low=r["lower_95"], high=r["upper_95"])
    cpu = json.loads((tables / "hourly_cycle_benchmark/summary.json").read_bytes())
    if cpu["institution_hours"] != catalogue.targets or cpu["fallback_count"] != catalogue.fallbacks:
        raise ValueError("Inconsistent benchmark")
    return Evaluation(
        shared=population("shared", 6, catalogue.targets - catalogue.fallbacks),
        operational=population("operational", 3, catalogue.targets),
        intervals=[Comparison(reference=k, mae=v["mae_gb"], shortfall=v["busy_shortfall_gb"])
                   for k, v in grouped.items()],
        days=pairs[0]["days"], fallbacks=catalogue.fallbacks,
        cpu=Benchmark(threads=cpu["threads"], batches=cpu["hours"], median=cpu["median_ms"],
                      p95=cpu["p95_ms"], load=cpu["model_load_and_verify_ms"]))
