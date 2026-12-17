# From an hourly traffic observation to a reservation

For the first test target, 2 June 2024 at 22:00 UTC (midnight in Prague), the latest available observation covers 21:00–22:00 UTC. The system uses that history and the calendar for the upcoming hour to reserve traffic volume for 22:00–23:00 UTC. The measured volume for that hour enters the evaluation only after the hour ends.

```mermaid
flowchart LR
    H[Hourly institution history through T minus 1] --> X[XGBoost residual forecast]
    C[Calendar at T and training statistics] --> X
    H --> L[LSTM ensemble on complete 24-hour windows]
    X --> F[Equal-weight fusion]
    L --> F
    F --> R[Apply validation-selected reservation margin]
    X -->|Incomplete window| R
    R --> E[Measure congestion, waste and shortfall]
    A[Observed demand after hour T closes] --> E
```

## Forecast accuracy and allocation

On 278,610 shared test institution-hours, fusion achieved the lowest MAE among the six forecasts at 0.42035 GB, compared with 0.51946 GB for the previous-hour baseline. Persistence still had less busy-hour shortfall, 11,766 GB against 13,375 GB for fusion. XGBoost filled the 2,216 targets missing a complete recurrent window. The resulting operational forecast covered 280,826 targets with MAE of 0.41750 GB. The different populations matter when comparing the two fusion scores. [Shared forecasts](tables/fixed_fusion_test/shared_scores.csv) · [Operational forecasts](tables/fixed_fusion_test/operational_scores.csv)

In the original allocation protocol, the validation-selected fusion policy for the 5% limit reserved three times the forecast. On shared test targets, it reduced waste to 907,296 GB against 1,669,686 GB for the static allocation. Its shortfall increased to 7,044 GB from 2,791 GB, and its realized congestion of 5.144% exceeded the limit. Static congestion was 0.942%. These policies operated at different service levels. Later matched-congestion and cost analyses on the same test period are post hoc. Reservations are independent by institution and hour. The simulation omits a shared link capacity and device configuration delay. [Original allocation scores](tables/bandwidth_reservations_t4/v1_snapshot/test_allocation_scores.csv)

## Measuring the hourly decision time

Run `python -m src.hourly_cycle_benchmark` from the project root using the notebook environment. The replay uses the target roster in the T4 export, historical observations already in memory, and frozen CPU models. Each timed cycle constructs features, forecasts eligible institutions and computes their reservations. It verifies each result against the exported operational forecast multiplied by the frozen v1 margin. It excludes archive ingestion, roster discovery, network communication and equipment configuration.

After one warm-up batch, the CPU replay processed 1,008 consecutive target hours with 270–280 institutions per batch. Across 280,826 institution-hours, 2,216 used the XGBoost fallback. The median computation time for an entire hourly batch was **9.7315 ms**, and the 95th percentile was **12.7910 ms**. Both values were recomputed from the hourly CSV using linear interpolation and matched the benchmark summary. [Hourly measurements](tables/hourly_cycle_benchmark/hourly.csv)

Model verification and loading took **318.43 ms** once, before the timed batches. The benchmark ran on Windows 11 with an Intel CPU, two computation threads, PyTorch 2.15.0+cpu and XGBoost 3.4.1. [Benchmark summary](tables/hourly_cycle_benchmark/summary.json)
