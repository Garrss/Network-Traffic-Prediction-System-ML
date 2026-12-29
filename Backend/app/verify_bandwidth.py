"""Offline parity check of all published reservation scenarios. Run from Backend."""
from collections import defaultdict
from math import isclose

from app.bandwidth import GB, plan, profiles, report, reserve
from app.config import load_settings
from app.forecasts import read_bundle, series


def verify(root):
    table, info = read_bundle(root)
    training = profiles(root)
    _, configs = plan(root)
    totals = defaultdict(lambda: [0, 0, 0., 0., 0., 0, 0, 0.])
    for institution in info.institutions:
        profile = training[institution]
        for pred in series(table, institution, None, None):
            for (limit, policy), entry in configs.items():
                if pred.fallback and policy in ("hybrid", "lstm"):
                    continue
                reserved = reserve(pred, profile, entry["settings"]).reservedBytes / GB
                delta = pred.observedBytes / GB - reserved
                busy = pred.observedBytes >= profile.p95
                for population in ("shared", "operational"):
                    if (population == "shared" and pred.fallback or
                            population == "operational" and policy in ("hybrid", "lstm")):
                        continue
                    t = totals[population, limit, policy]
                    t[0] += 1
                    t[1] += delta > 0
                    t[2] += reserved
                    t[3] += max(0., -delta)
                    t[4] += max(0., delta)
                    if busy:
                        t[5] += 1
                        t[6] += delta > 0
                        t[7] += max(0., delta)
    for scenario in report(root).scenarios:
        for row in scenario.rows:
            key = scenario.population, scenario.limit, row.policy
            t = totals[key]
            if (t[0], t[5]) != (scenario.targets, scenario.busyTargets):
                raise ValueError(f"Population mismatch for {key}")
            actual = (t[1]/t[0], t[2], t[3], t[4], t[6]/t[5], t[7])
            expected = (row.rate, row.reserved, row.waste, row.shortfall, row.busyRate, row.busyShortfall)
            if not all(isclose(a, b, rel_tol=1e-9, abs_tol=1e-9) for a, b in zip(actual, expected)):
                raise ValueError(f"Mismatch for {key}: {actual} vs {expected}")
    print(f"Verified {len(totals)} policy scenarios across {info.targets} institution-hours.")


if __name__ == "__main__":
    verify(load_settings().artifact_root)
