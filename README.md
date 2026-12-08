# Network-Traffic-Prediction-System-ML

This thesis project uses CESNET-TimeSeries24 to forecast traffic volume one hour ahead for each institution and evaluates bandwidth allocation through simulation.

## Project structure

| Directory | Contents | Git tracking |
| --- | --- | --- |
| `notebooks/` | Numbered experiment notebooks, starting with [data loading](notebooks/01_load_data.ipynb) | Tracked |
| `Dataset/` | Original CESNET archives and supporting CSV files | Local only |
| `Extracted/` | Extracted time series and metadata | Local only |
| `data/processed/` | Prepared datasets, features, and chronological splits | Directory structure only |
| `src/` | Python code shared across experiments and simulations | Tracked |
| `models/` | Trained models and feature transformations | Directory structure only |
| `reports/figures/` | Selected figures for the thesis | Tracked |
| `reports/tables/` | Model evaluation and simulation results | Tracked |

## Run the data loading notebook

Place the source archives and supporting CSV files in the local `Dataset/` directory at the project root. The hourly institution configuration uses `institutions.tar.gz` and `times.tar.gz`. The file `ids_relationship.csv` maps identifiers across aggregation levels, and `weekends_and_holidays.csv` contains the calendar.

Run the first notebook with the kernel working directory set to the project root or `notebooks/`. The notebook extracts the data into `Extracted/`. Each `.gitkeep` file preserves an otherwise empty directory when the repository is cloned.
