"""Build the calendar and validation references for the hourly CESNET experiments."""

import base64
import json
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
PROCESSED = ROOT / "data" / "processed"
EXTRACTED = ROOT / "Extracted"
KEY = ["id_institution", "target_time"]
LAGS = {"previous_hour": 1, "previous_day": 24, "previous_week": 168}
LOCAL_TZ = "Europe/Prague"


def training_coverage_subset(training_keys):
    """Select institutions covering at least 95% of all hourly training target slots."""
    keys = training_keys[[*KEY]].drop_duplicates()
    hours = (keys.target_time.max() - keys.target_time.min()) // pd.Timedelta(hours=1) + 1
    counts = keys.groupby("id_institution").size()
    return counts.index[counts * 100 >= 95 * hours]


def load_calendar(path):
    """Keep one row per listed local date, preserving all supplied day types."""
    rows = pd.read_csv(path, usecols=["Date", "Type"], parse_dates=["Date"])
    if rows.isna().any().any() or not rows["Type"].isin(["Weekend", "Holiday"]).all():
        raise ValueError("Unexpected calendar date or day type")
    flags = rows.assign(
        listed_weekend=rows["Type"].eq("Weekend"),
        listed_holiday=rows["Type"].eq("Holiday"),
    )
    return flags.groupby("Date")[["listed_weekend", "listed_holiday"]].any()


def attach_calendar(targets, calendar):
    """Align calendar flags to local target dates while preserving target rows."""
    dates = targets["target_time"].dt.tz_convert(LOCAL_TZ).dt.tz_localize(None).dt.normalize()
    result = targets.assign(local_date=dates).join(calendar, on="local_date", validate="many_to_one")
    result["is_weekend"] = dates.dt.dayofweek.ge(5)
    result["is_listed_holiday"] = result["listed_holiday"].eq(True)
    return result.drop(columns=["listed_weekend", "listed_holiday"])


def exact_lag(history, targets, hours):
    """Look up observed bytes at T minus a positive elapsed-hour lag."""
    if hours < 1 or int(hours) != hours:
        raise ValueError("Use a positive whole-hour lag")
    keys = pd.MultiIndex.from_arrays(
        [targets["id_institution"], targets["target_time"] - pd.Timedelta(hours=hours)],
        names=history.index.names,
    )
    return history.reindex(keys).to_numpy()


def score_on_shared_targets(reference, predictions):
    """Score forecast columns (in bytes) on identical validation pairs."""
    if predictions.empty or predictions.columns.empty:
        raise ValueError("Provide forecasts indexed by institution and target time")
    if predictions.index.names != KEY or not predictions.index.is_unique:
        raise ValueError(f"Predictions require unique keys: {KEY}")
    actual = reference.set_index(KEY)["target_n_bytes"]
    if not actual.index.is_unique or actual.isna().any():
        raise ValueError("Expected one observed target per validation key")
    if not predictions.index.isin(actual.index).all():
        raise ValueError("Predictions contain keys outside the validation reference")
    shared = predictions.dropna()
    if shared.empty or not np.isfinite(shared.to_numpy()).all():
        raise ValueError("No usable shared forecasts, or an infinite forecast")
    errors = shared.astype("float64").sub(actual.loc[shared.index], axis=0) / 1e9
    return pd.DataFrame({
        "shared_targets": len(errors),
        "institutions": errors.index.get_level_values("id_institution").nunique(),
        "mae_gb": errors.abs().mean(),
        "rmse_gb": errors.pow(2).mean().pow(0.5),
        "mean_institution_mae_gb": errors.abs().groupby(level="id_institution").mean().mean(),
    }).rename_axis("forecast")


def baseline_relative_metrics(reference, forecasts):
    """Compute Stage 4 percentage errors and institution-scaled MAE."""
    training = pd.read_parquet(
        PROCESSED / "institutions_hourly_prepared.parquet",
        columns=[*KEY, "time", "n_bytes", "target_n_bytes"],
        filters=[("split", "==", "train")],
    )
    if not (training["target_time"] - training["time"]).eq(pd.Timedelta(hours=1)).all():
        raise ValueError("Training targets must have exact previous-hour observations")
    if training.empty or training["target_time"].max() >= reference["target_time"].min():
        raise ValueError("Expected training targets strictly before validation")

    train_actual = training["target_n_bytes"].astype("float64")
    naive_errors = (train_actual - training["n_bytes"].astype("float64")).abs()
    scale = naive_errors.groupby(training["id_institution"]).mean()
    thresholds = training.groupby("id_institution")["target_n_bytes"].quantile(0.95)

    shared = forecasts.dropna()
    actual = reference.set_index(KEY).loc[shared.index, "target_n_bytes"]
    errors = shared.astype("float64").sub(actual, axis=0)
    absolute_errors = errors.abs()
    institution_mae = absolute_errors.groupby(level="id_institution").mean()
    scale = scale.reindex(institution_mae.index)
    mase = institution_mae.div(scale.where(scale.gt(0)), axis=0)

    target_thresholds = actual.index.get_level_values("id_institution").map(thresholds)
    busy = actual.ge(target_thresholds)
    total = float(actual.sum())
    busy_total = float(actual.loc[busy].sum())
    metrics = pd.DataFrame(index=shared.columns)
    metrics["wape_pct"] = 100 * absolute_errors.sum() / total if total > 0 else np.nan
    metrics["forecast_bias_pct"] = 100 * errors.sum() / total if total > 0 else np.nan
    metrics["busy_bias_pct"] = 100 * errors.loc[busy].sum() / busy_total if busy_total > 0 else np.nan
    metrics["median_institution_mase"] = mase.median()
    metrics["mase_excluded_institutions"] = mase.isna().sum()
    metrics.attrs["busy_targets"] = int(busy.sum())
    metrics.attrs["targets_without_threshold"] = int(target_thresholds.isna().sum())
    return metrics


def build_validation_reference():
    targets = pd.read_parquet(
        PROCESSED / "institutions_hourly_prepared.parquet",
        columns=[*KEY, "n_bytes", "target_n_bytes"],
        filters=[("split", "==", "validation")],
    )
    times = pd.read_csv(EXTRACTED / "times" / "times_1_hour.csv").set_index("id_time")
    clock = pd.to_datetime(times["time"], utc=True)
    results = []
    for institution, group in targets.groupby("id_institution"):
        raw = pd.read_csv(
            EXTRACTED / "institutions" / "agg_1_hour" / f"{institution}.csv",
            usecols=["id_time", "n_bytes"],
        )
        history = raw.assign(id_institution=institution, time=raw["id_time"].map(clock))
        history = history.set_index(["id_institution", "time"])["n_bytes"]
        group = group.copy()
        for name, hours in LAGS.items():
            group[name] = exact_lag(history, group, hours)
        results.append(group)
    reference = pd.concat(results, ignore_index=True)
    if not reference["previous_hour"].eq(reference.pop("n_bytes")).all():
        raise ValueError("Previous-hour lookup disagrees with the prepared dataset")
    return reference


def export_eda_figures():
    notebook = json.loads((ROOT / "notebooks" / "03_eda.ipynb").read_text(encoding="utf-8"))
    figures = ROOT / "reports" / "figures"
    figures.mkdir(parents=True, exist_ok=True)
    figure_names = {
        "distribution-plots": "distribution-plots",
        "calendar-profiles": "calendar-profiles",
        "traffic-timeline": "traffic-timeline",
        "df222e0d": "weekly-relative-traffic",
        "protocol-mix": "protocol-mix",
        "aggregate-profiles": "aggregate-profiles",
        "lag-correlations": "lag-correlations",
    }
    for cell_id, figure_name in figure_names.items():
        cell = next(cell for cell in notebook["cells"] if cell["id"] == cell_id)
        images = [out["data"]["image/png"] for out in cell["outputs"]
                  if "image/png" in out.get("data", {})]
        if len(images) != 1:
            raise ValueError(f"Expected one saved figure in {cell_id}")
        (figures / f"{figure_name}.png").write_bytes(base64.b64decode(images[0]))


def main():
    PROCESSED.mkdir(parents=True, exist_ok=True)
    calendar = load_calendar(EXTRACTED / "weekends_and_holidays.csv")
    reference = build_validation_reference()
    joined = attach_calendar(reference[KEY], calendar)
    if not joined[KEY].equals(reference[KEY]):
        raise ValueError("Calendar join changed validation keys")
    forecasts = reference.set_index(KEY)[list(LAGS)]
    scores = score_on_shared_targets(reference, forecasts)
    scores = scores.join(baseline_relative_metrics(reference, forecasts))
    coverage = forecasts.count().rename("available_targets").to_frame()
    coverage["missing_targets"] = len(reference) - coverage["available_targets"]
    scores = coverage.join(scores).rename_axis("baseline")
    tables = ROOT / "reports" / "tables"
    tables.mkdir(parents=True, exist_ok=True)
    calendar.to_csv(PROCESSED / "calendar_by_date.csv")
    reference.to_parquet(PROCESSED / "validation_baselines.parquet", index=False)
    scores.to_csv(tables / "validation_baselines.csv")
    export_eda_figures()
    print(f"Verified {len(calendar)} listed dates and {len(reference):,} validation pairs.")
    print(scores.round(5).to_string())


if __name__ == "__main__":
    main()
