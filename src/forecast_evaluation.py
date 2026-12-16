"""Score institution-hour forecasts using the Stage 8 training reference metrics."""
from src.prepare_reference import KEY, baseline_relative_metrics, score_on_shared_targets


def score_forecasts(frame, columns, thresholds):
    target = "target_n_bytes"
    observed = frame[[target]].reset_index()
    preds = frame[columns]
    assert preds.notna().all().all()
    metrics = baseline_relative_metrics(observed, preds)
    result = score_on_shared_targets(observed, preds).join(metrics)
    cutoff = frame.index.get_level_values(KEY[0]).map(thresholds)
    mask = frame[target].ge(cutoff)
    assert int(mask.sum()) == metrics.attrs["busy_targets"]
    result["busy_targets"] = int(mask.sum())
    result["targets_without_threshold"] = int(metrics.attrs["targets_without_threshold"])
    result["busy_shortfall_gb"] = preds.loc[mask].astype(float).rsub(
        frame.loc[mask, target], axis=0
    ).clip(lower=0).div(1e9).sum()
    return result
