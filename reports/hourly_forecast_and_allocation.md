# From an hourly traffic observation to a reservation

## Data source and protocol features

CESNET supplies the historical measurements through the public CESNET-TimeSeries24 dataset. This study uses secondary data aggregated by institution and hour. Each observation includes a timestamp, total bytes, packet and flow counts, and measures of traffic composition. The project aligns these observations in time and uses the next hour's byte total as the forecast target. [CESNET-TimeSeries24 dataset](https://zenodo.org/records/13382427)

Two fields describe the mix of TCP and UDP traffic during an institution-hour. `tcp_udp_ratio_bytes` measures that mix by traffic volume, while `tcp_udp_ratio_packets` measures it by packet count. Together they let the model distinguish changes in the protocol mix by volume from changes by packet count. XGBoost uses both fields from the preceding hour, when the observations are already available. [Frozen model features](../data/processed/fixed_fusion_50_50/frozen_config.json)

## Hourly decision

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

In the simulation, an institution-hour counts as congested when observed traffic exceeds its reservation. The congestion rate is the fraction of evaluated institution-hours meeting that condition. Shortfall sums the GB of demand above the reservation in those hours. Waste sums the unused GB in hours when the reservation exceeds demand.

In the original allocation protocol, the validation-selected fusion policy for the 5% limit reserved three times the forecast. On shared test targets, it reduced waste to 907,296 GB against 1,669,686 GB for the static allocation. Its shortfall increased to 7,044 GB from 2,791 GB, and its realized congestion of 5.144% exceeded the limit. Static congestion was 0.942%. These policies operated at different service levels. [Original allocation scores](tables/bandwidth_reservations_t4/v1_snapshot/test_allocation_scores.csv)

### Post-hoc comparison at matched congestion

After reviewing the original test results, we used the same shared test targets to estimate waste at equal congestion rates. For each policy, we interpolated between points on its test congestion–waste curve. The table gives the estimated total waste in GB, rounded to the nearest GB. [Matched-congestion estimates](tables/bandwidth_reservations_t4/post_hoc_v2/matched_congestion.csv)

| Matched congestion rate | Fusion waste (GB) | Static waste (GB) |
| --- | ---: | ---: |
| 5% | 288,280 | 865,085 |
| 1% | 1,234,438 | 1,636,185 |

Fusion had lower estimated waste at both matched rates. Requiring 1% congestion increased estimated waste for both policies. This exploratory comparison describes the trade-off on the observed test period. Whether settings chosen in advance could deliver either rate on a new period remains untested.

### Simulation scope

The simulator reserves volume independently for each institution and hour. It assumes the preceding hour's observation is available at decision time and defines busy hours using each institution's training-period 95th percentile. It imposes no shared link capacity and models neither competition between institutions nor a delay in applying reservations. Hourly shortfall therefore measures potential unmet demand. Packet loss, queueing delay, within-hour peaks and user experience are outside the simulation.

## Measuring the hourly decision time

Run `python -m src.hourly_cycle_benchmark` from the project root using the notebook environment. The replay starts each timed cycle with the T4 target roster available, historical observations in memory and frozen models loaded on the CPU. The timer covers feature construction, forecasting and reservation for the entire hourly batch. After each timed cycle, the replay checks the result against the exported operational forecast multiplied by the frozen v1 margin. End-to-end deployment latency would also include telemetry arrival and ingestion, roster discovery, network communication and the time for equipment to apply the reservation. The replay excludes these steps.

After one warm-up batch, the CPU replay processed 1,008 consecutive target hours with 270–280 institutions per batch. Across 280,826 institution-hours, 2,216 used the XGBoost fallback. The median computation time for an entire hourly batch was **9.7315 ms**, and the 95th percentile was **12.7910 ms**. Both values were recomputed from the hourly CSV using linear interpolation and matched the benchmark summary. [Hourly measurements](tables/hourly_cycle_benchmark/hourly.csv)

Model verification and loading took **318.43 ms** once, before the timed batches. The benchmark ran on Windows 11 with an Intel CPU, two computation threads, PyTorch 2.15.0+cpu and XGBoost 3.4.1. [Benchmark summary](tables/hourly_cycle_benchmark/summary.json)
