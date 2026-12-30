"""Check coverage and recompute every CESNET test target missing the weekly lag."""
from math import isclose

import pyarrow.compute as pc

from app.config import load_settings
from app.forecasts import read_bundle
from app.inference_api import engine_for_root, run
from app.traffic import HOUR, TrafficRepository


def main():
    root = load_settings().artifact_root
    engine = engine_for_root(root)
    table, catalogue = read_bundle(root)
    repo = TrafficRepository()
    affected = set()
    checked = fallback = 0
    for inst in catalogue.institutions:
        subset = table.filter(pc.equal(table["id_institution"], inst))
        history = {r["time"]: r for r in repo.history(
            inst, catalogue.hours[0] - 168 * HOUR, catalogue.hours[-1]).to_pylist()}
        for row in subset.select(["target_time", "fusion_50_50_fallback_xgb", "rnn_available"]).to_pylist():
            t = row["target_time"]
            if t - HOUR not in history or inst not in engine.profiles:
                raise ValueError(f"Missing required input at {inst} {t}")
            if t - 168 * HOUR in history:
                continue
            window = {t - i * HOUR: history[t - i * HOUR] for i in range(1, 169)
                      if t - i * HOUR in history}
            result = run(engine, inst, t, window, "Auto", True)
            if ("bytes_lag_168h" not in result.missingFeatures
                    or result.fallback == row["rnn_available"]
                    or not isclose(result.predictedBytes, row["fusion_50_50_fallback_xgb"],
                                   rel_tol=1e-5, abs_tol=1000)):
                raise ValueError(f"Replay mismatch at {inst} {t}")
            affected.add(inst)
            checked += 1
            fallback += result.fallback
    print(f"Eligible {len(table)} | weekly gaps {checked} | fallback {fallback} | institutions {len(affected)}")
    if (len(table), checked, fallback, len(affected)) != (280826, 766, 236, 32):
        raise ValueError("Unexpected CESNET evaluation population")


if __name__ == "__main__":
    main()
