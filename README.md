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
| `models/` | Trained models and feature transformations | Directory structure only |
| `reports/figures/` | Selected figures for the thesis | Tracked |
| `reports/tables/` | Model evaluation and simulation results | Tracked |

## Run the data loading notebook

Place the source archives and supporting CSV files in the local `Dataset/` directory at the project root. The hourly institution configuration uses `institutions.tar.gz` and `times.tar.gz`. The file `ids_relationship.csv` maps identifiers across aggregation levels, and `weekends_and_holidays.csv` contains the calendar.

The subnet and sample-IP archives are alternative dataset levels. Within the extracted institution data, the notebooks read traffic from `Extracted/institutions/agg_1_hour/`.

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
| [Volume distributions](reports/figures/distribution-plots.png), [calendar profiles](reports/figures/calendar-profiles.png), [four-week series](reports/figures/traffic-timeline.png), [weekly relative traffic](reports/figures/weekly-relative-traffic.png), [protocol mix](reports/figures/protocol-mix.png), [aggregate profiles](reports/figures/aggregate-profiles.png), [lag correlations](reports/figures/lag-correlations.png) | Training EDA figures exported from the saved notebook by the [reference script](src/prepare_reference.py). |

## Follow stages 5–10

Stage 05 builds features from the prepared examples and raw hourly history. Stage 06 fits XGBoost models. Stages 07–08 share an export dependency. Run the Stage 07 validation export first, then the Stage 08 validation and hybrid decisions, then return to Stage 07 for the test export. Stage 09 evaluates the frozen forecasts and Stage 10 uses them for reservation experiments. The [artifact index](ARTIFACT_INDEX.md) identifies the relevant notebook sections and files.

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
- For later system evaluation, record inference time and compare dynamic and static allocations using the same capacity and observed traffic. Hourly volumes support average bandwidth calculations for each interval.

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
