# Hourly network traffic forecasting with CESNET-TimeSeries24

This thesis project uses CESNET-TimeSeries24 to forecast traffic volume one hour ahead for each institution and evaluates bandwidth allocation through simulation.

Start with the [notebook and artifact index](ARTIFACT_INDEX.md) for the full experiment sequence and the files supporting each stage. The [forecast and reservation report](reports/hourly_forecast_and_allocation.md) follows one hourly decision from traffic measurement to bandwidth reservation and documents the CPU timing benchmark.

## Project structure

| Directory | Contents | Git tracking |
| --- | --- | --- |
| `notebooks/` | Numbered experiment notebooks, starting with [data loading](notebooks/01_load_data.ipynb) | Tracked |
| `Dataset/` | Original CESNET archives and supporting CSV files | Local only |
| `Extracted/` | Extracted time series and metadata | Local only |
| `data/processed/` | Prepared data, features, predictions, frozen exports and snapshots | Directory structure only |
| `src/` | Python code shared across experiments and simulations | Tracked |
| `models/` | Stage 06 XGBoost models and Stage 07 recurrent checkpoints, with their run configurations | Directory structure only |
| `reports/figures/` | EDA figures from Stage 03, post-hoc test figures from Stage 09 and reservation figures from Stage 10 | Tracked |
| `reports/tables/` | Model evaluation, reservation experiments, timing results and the Stage 01–02 reproducibility record | Intended for Git |

## Run the data loading notebook

Place the source archives and supporting CSV files in the local `Dataset/` directory at the project root. The hourly institution configuration uses `institutions.tar.gz` and `times.tar.gz`. The file `ids_relationship.csv` maps identifiers across aggregation levels, and `weekends_and_holidays.csv` contains the calendar.

The submitted workflow uses four source files in `Dataset/`: the two archives and two supporting CSVs listed above. Under `Extracted/`, it uses `institutions/identifiers.csv`, the 283 institution CSVs in `institutions/agg_1_hour/`, `times/times_1_hour.csv`, and copies of the two supporting CSVs. A fresh extraction in Stage 01 also unpacks the 10-minute and daily aggregations bundled in the archives. Those extra files are optional for the hourly workflow.

Run the first notebook with the kernel working directory set to the project root or `notebooks/`. The notebook extracts the data into `Extracted/`. Each `.gitkeep` file preserves an otherwise empty directory when the repository is cloned.

## Reproduce stages 1–4

The notebooks were run with Python 3.13.15. From the project root, install the [recorded package versions](requirements.txt) in the environment selected as the Jupyter kernel:

```bash
python -m pip install -r requirements.txt
```

Use the institution archives and support files from [CESNET-TimeSeries24](https://zenodo.org/records/13382427). This project analyzes secondary, hourly flow aggregates supplied by CESNET. The protocol fields describe aggregate TCP/UDP traffic composition. The thesis supervisor approved the use of publicly available datasets for this project.

| Stage | Notebook | Result |
| --- | --- | --- |
| 1 | [Load data](notebooks/01_load_data.ipynb) | Validate timestamps and unique institution–hour pairs. Distinguish internal gaps from hours outside the observed span. Retain all 283 institutions. |
| 2 | [Prepare dataset](notebooks/02_prepare_dataset.ipynb) | Write the exact next-hour targets and chronological splits to local Parquet. |
| 3 | [Explore training data](notebooks/03_eda.ipynb) | Review coverage, volume distributions, calendar profiles, and peaks. Save all seven figure outputs, including protocol mix, aggregate calendar profiles and lag correlations. |
| 4 | [Evaluate baselines](notebooks/04_baselines.ipynb) | Compare 1-, 24-, and 168-hour lags on shared validation targets. |

After these stages, run the following command from the project root to refresh the reference files and report exports. It reads the prepared data, original hourly observations, and saved EDA figures.

```bash
python src/prepare_reference.py
```

| Reference | Contents |
| --- | --- |
| `data/processed/calendar_by_date.csv` | One row per listed Czech local date, with separate source flags for weekends and holidays. |
| `data/processed/validation_baselines.parquet` | One row per validation institution and target hour, with observed bytes and three historical forecasts in bytes. Missing forecasts are retained. |
| [Validation baseline scores](reports/tables/validation_baselines.csv) | Availability by method and scores on shared targets, in decimal GB per hourly target. |
| [Volume distributions](reports/figures/distribution-plots.png), [calendar profiles](reports/figures/calendar-profiles.png), [four-week series](reports/figures/traffic-timeline.png), [weekly relative traffic](reports/figures/weekly-relative-traffic.png), [protocol mix](reports/figures/protocol-mix.png), [aggregate profiles](reports/figures/aggregate-profiles.png), [lag correlations](reports/figures/lag-correlations.png) | Stage 03 saves these plots directly. Copies can also be exported from the saved notebook by the [reference script](src/prepare_reference.py). |

## Stage 02 Parquet versions and reproducibility

The saved experiments used the original 24-column Parquet, which includes the source time counter `id_time`. The current Stage 02 notebook exports 23 columns after mapping that counter to UTC. The model feature sets exclude the counter. The artifact index identifies both local files by SHA-256.

An isolated rerun of Stages 01–02 reproduced all 1,877,363 rows across 283 institutions in the same order. All 23 retained columns matched exactly, including the chronological split assignments (1,316,064 training, 280,473 validation and 280,826 test rows). Stages 03–10 were reviewed using their saved code, outputs and artifacts. [Reproducibility result](reports/tables/stage_02_reproducibility.json) · [Parquet checksums](ARTIFACT_INDEX.md#selected-report-and-appendix-files)

## Follow stages 5–10

To replay the published evaluation with the frozen predictions, preserve the local fusion bundle and its matching snapshot at the paths below. Stages 09 and 10 check the snapshot inventory against pinned SHA-256 values. A Git-only checkout needs these local artifacts for that replay.

Stage 05 builds features from the prepared examples and raw hourly history. Stage 06 fits XGBoost models. The remaining execution order is **07 → 08 → 07 → 09 → 10**.

1. **07, first pass.** Complete MS-E, then F-Freeze and F-Export to produce the ensemble forecasts and fixed fusion bundle.
2. **08.** Run setup, V1–V12 and H1–H3. H3 records the secondary hybrid rule and its training thresholds.
3. **07, second pass.** Run T1–T4 with the Stage 08 decision. T4 publishes the test predictions and manifest used downstream.
4. **09.** Score the frozen T4 predictions on the shared and operational test populations.
5. **10.** Apply the reservation policies to the same T4 predictions and fallback rule. S1–S7 report the original simulation. R1–R7 and E1–E5 document post-hoc experiments.

| Location | Role |
| --- | --- |
| `data/processed/fixed_fusion_50_50/` | Forecast exports and configuration passed between the modeling, evaluation and simulation stages. |
| `data/processed/snapshots/` | Archived copies with a checksum inventory for the corresponding experiment version. |
| `reports/tables/fixed_fusion_50_50/` and `fixed_fusion_test/` under `reports/tables/` | Validation decisions and test evaluation results, respectively. |
| `reports/tables/bandwidth_reservations_t4/` | Stage 10 reservation results, including the original protocol snapshot and subsequent post-hoc analyses. |

## Forecast timing and evaluation

- Define each example by institution and target hour `T` in UTC. When issuing the forecast, the last available hourly observation is `T - 1h`. Construct lags from original observations by exact timestamp. A complete 24-hour rolling window spans `T - 24h` through `T - 1h` inclusive. Document the treatment of incomplete windows and retain gaps as missing until that policy is applied.
- Derive known calendar features from the target timestamp in `Europe/Prague`. The supplied calendar has 91 entries covering 89 dates. Use the unique date lookup and a many-to-one join. The helper derives weekends from weekdays and treats only dates explicitly marked `Holiday` as listed holidays. Duplicate `Weekend` entries alone do not establish a holiday.
- Estimate preprocessing parameters, including scaling and imputation, on training data. Apply those fitted transformations to later splits. Choose features and hyperparameters on validation and reserve test performance for final evaluation.
- Use the previous-hour forecast as the primary reference. For a model comparison, align predictions in bytes by `(id_institution, target_time)`, select the common targets, and report coverage, MAE, and RMSE. Use the same evaluation keys for both forecasts. The published 0.63728 GB MAE uses the 279,637 validation pairs supported by all three baselines.
- Stage 10 compares dynamic and static reservations against the same observed institution-hours within each evaluation population. Hourly volumes support average bandwidth calculations for each interval.

For example, from a Python process at the project root, compare model predictions with the previous-hour reference on the model's available targets:

```python
import pandas as pd
from src.prepare_reference import KEY, score_on_shared_targets

reference = pd.read_parquet("data/processed/validation_baselines.parquet")
# model_predictions contains one validation forecast in bytes per institution and target_time.
model = model_predictions.set_index(KEY)["predicted_bytes"].rename("model")
forecasts = model.to_frame().join(reference.set_index(KEY)["previous_hour"])
scores = score_on_shared_targets(reference, forecasts)
```
