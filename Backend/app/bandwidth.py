"""Frozen allocation policies from notebook 10. No observed target enters reserve()."""
import csv
import hashlib
import json
from dataclasses import dataclass
from datetime import datetime
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, FiniteFloat

from app.artifacts import BUNDLE, FILES
from app.traffic import PRAGUE

GB = 1e9
TABLES = Path("reports/tables/bandwidth_reservations_t4")
POLICIES = ("fusion", "fusion_floor", "hybrid", "xgboost", "lstm", "persistence", "static")
OPERATIONAL = tuple(p for p in POLICIES if p not in ("hybrid", "lstm"))
Policy = Literal["fusion", "fusion_floor", "hybrid", "xgboost", "lstm", "persistence", "static"]
Limit = Literal[0.01, 0.05]


@dataclass(frozen=True)
class Profile:
    p95: float
    p99: float
    band: str


def plan(root):
    data = json.loads((root / TABLES / "allocation_plan.json").read_bytes())
    manifest = (root / BUNDLE / "test_operational_with_hybrid_manifest.json").read_bytes()
    if hashlib.sha256(manifest).hexdigest() != data["test_manifest_sha256"]:
        raise ValueError("Allocation snapshot mismatch")
    configs = {(row["limit"], row["settings"]["policy"]): row for row in data["selected"]}
    if (len(configs) != 14 or len(data["selected"]) != 14 or data["limits"] != [.05, .01]
            or set(configs) != {(limit, p) for limit in data["limits"] for p in POLICIES}):
        raise ValueError("Invalid allocation policies")
    return data, configs


def profiles(root):
    paths = (root / FILES["history"], root / BUNDLE / "hybrid_train_p95.parquet")
    return _profiles(*paths, tuple(p.stat().st_mtime_ns for p in paths))


@lru_cache(maxsize=1)
def _profiles(history, threshold, revisions):
    import pandas as pd

    train = pd.read_parquet(history, columns=["id_institution", "target_n_bytes"],
                            filters=[("split", "==", "train")])
    stats = train.groupby("id_institution").target_n_bytes.quantile([.5, .95, .99]).unstack()
    cutoff = pd.read_parquet(threshold).set_index("id_institution").train_p95_bytes
    if len(stats) != 283 or not (stats[.95] - cutoff.reindex(stats.index)).abs().le(.001).all():
        raise ValueError("Training threshold mismatch")
    lo, hi = stats[.5].quantile([1/3, 2/3])
    return {i: Profile(float(cutoff[i]), float(r[.99]),
                       "low" if r[.5] <= lo else "middle" if r[.5] <= hi else "high")
            for i, r in stats.iterrows()}


class Decision(BaseModel):
    hourStart: datetime
    policy: Policy
    source: str
    previousBusy: bool
    fallback: bool
    block: str
    baseBytes: FiniteFloat
    marginBytes: FiniteFloat
    reservedBytes: FiniteFloat
    reservedMbps: FiniteFloat


def reserve(pred, profile, cfg):
    policy = cfg["policy"]
    busy = pred.previousBytes >= profile.p95
    block = f"{profile.band}_{pred.hourStart.astimezone(PRAGUE).hour // 6}"
    source = policy
    fallback = False
    if policy == "static":
        if cfg["margin"] != "train_quantile" or cfg["parameter"] != .99:
            raise ValueError("Invalid static policy")
        source, base = "train_p99", profile.p99
    elif policy == "persistence" or (policy == "hybrid" and busy):
        source, base = "previous_hour", pred.previousBytes
    elif policy == "xgboost":
        base = pred.xgbBytes
    elif policy == "lstm":
        base = pred.lstmBytes
    else:
        fallback = pred.fusionBytes is None
        source = "xgboost" if fallback else "fusion"
        base = pred.xgbBytes if fallback else pred.fusionBytes
        if policy == "fusion_floor" and busy:
            floor = cfg["gamma"] * pred.previousBytes
            if floor > base:
                source, base = "previous_hour_floor", floor
    base_gb = base / GB
    if policy == "static":
        reserved = base_gb
    elif cfg["margin"] == "multiplier":
        reserved = base_gb * (1 + cfg["parameter"])
    elif cfg["margin"] == "residual_quantile":
        reserved = base_gb + cfg["offsets"].get(block, cfg["pooled"])
    else:
        raise ValueError("Unknown margin")
    if not reserved >= base_gb >= 0:
        raise ValueError("Invalid reservation")
    return Decision(hourStart=pred.hourStart, policy=policy, source=source,
                    previousBusy=busy, fallback=fallback, block=block, baseBytes=base,
                    marginBytes=(reserved - base_gb) * GB, reservedBytes=reserved * GB,
                    reservedMbps=reserved * 8000 / 3600)


class Score(BaseModel):
    policy: Policy
    rate: FiniteFloat
    busyRate: FiniteFloat
    reserved: FiniteFloat
    waste: FiniteFloat
    shortfall: FiniteFloat
    busyShortfall: FiniteFloat
    margin: str
    parameter: FiniteFloat
    gamma: FiniteFloat


class Scenario(BaseModel):
    population: Literal["shared", "operational"]
    limit: Limit
    winner: Policy
    calibration: FiniteFloat
    validation: FiniteFloat
    targets: int
    busyTargets: int
    rows: list[Score]


class Matched(BaseModel):
    policy: Policy
    limit: Limit
    waste: FiniteFloat


class Report(BaseModel):
    scenarios: list[Scenario]
    matched: list[Matched]


def report(root: Path):
    def read(name):
        with (root / TABLES / f"{name}.csv").open(encoding="utf-8-sig", newline="") as f:
            return list(csv.DictReader(f))

    data, configs = plan(root)
    calibration = {int(r["candidate"]): r for r in read("validation_calibration_curve")}
    checks = {(float(r["limit"]), r["policy"]): r for r in read("validation_check")}
    test = read("test_allocation_scores")
    scenarios = []
    for limit in data["limits"]:
        winner = data["calibration_winners"][str(limit)]
        check = checks[limit, winner]
        candidate = configs[limit, winner]["candidate"]
        if candidate != int(check["candidate"]) or calibration[candidate]["policy"] != winner:
            raise ValueError("Calibration mismatch")
        for population, policies in [("shared", POLICIES), ("operational", OPERATIONAL)]:
            segment = {(r["policy"], r["segment"]): r for r in test
                       if float(r["limit"]) == limit and r["population"] == population}
            scores = []
            total, peak = segment[winner, "overall"]["targets"], segment[winner, "busy"]["targets"]
            for policy in policies:
                row, busy = segment[policy, "overall"], segment[policy, "busy"]
                selected = configs[limit, policy]
                cfg = selected["settings"]
                if (row["candidate"] != busy["candidate"] or int(row["candidate"]) != selected["candidate"]
                        or row["targets"] != total or busy["targets"] != peak or row["margin"] != cfg["margin"]
                        or any(float(row[k]) != cfg[k] for k in ("parameter", "gamma"))):
                    raise ValueError("Score mismatch")
                scores.append(Score(policy=policy, rate=row["congestion"], busyRate=busy["congestion"],
                                    reserved=row["reserved_gb"], waste=row["waste_gb"],
                                    shortfall=row["shortfall_gb"], busyShortfall=busy["shortfall_gb"],
                                    margin=cfg["margin"], parameter=cfg["parameter"], gamma=cfg["gamma"]))
            scenarios.append(Scenario(population=population, limit=limit, winner=winner, rows=scores,
                                      targets=total, busyTargets=peak, validation=check["congestion"],
                                      calibration=calibration[candidate]["congestion"]))
    matched = [Matched(policy=r["policy"], limit=float(r["limit"]), waste=r["interpolated_waste_gb"])
               for r in read("post_hoc_v2/matched_congestion") if r["split"] == "Test"]
    if len(matched) != 14 or {(r.limit, r.policy) for r in matched} != set(configs):
        raise ValueError("Incomplete matched waste")
    return Report(scenarios=scenarios, matched=matched)
