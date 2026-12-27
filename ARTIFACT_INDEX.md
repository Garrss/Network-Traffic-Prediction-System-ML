# Thesis artifact index

Repository-relative links identify the saved artifacts used in the report and appendix. SHA-256 values identify the exact file bytes present when this index was generated. Notebook hashes include saved outputs. A re-save, a change in line endings or regeneration can change a digest. Links under `data/processed/` refer to local experiment files.

## Notebook order

| Stage | Notebook | Purpose and main outputs |
| --- | --- | --- |
| 01 | [01_load_data.ipynb](notebooks/01_load_data.ipynb) | Load and validate input traffic. Input validation and metadata outputs embedded in the notebook. |
| 02 | [02_prepare_dataset.ipynb](notebooks/02_prepare_dataset.ipynb) | Prepare next-hour targets and chronological splits. Prepared institution-hour dataset. |
| 03 | [03_eda.ipynb](notebooks/03_eda.ipynb) | Explore training traffic. Saved notebook plots and exported figures. |
| 04 | [04_baselines.ipynb](notebooks/04_baselines.ipynb) | Evaluate persistence and seasonal baselines. Validation reference and scores. |
| 05 | [05_feature_engineering.ipynb](notebooks/05_feature_engineering.ipynb) | Engineer features. Time-aligned features and feature-set specification. |
| 06 | [06_xgboost.ipynb](notebooks/06_xgboost.ipynb) | Compare XGBoost models. Residual forecasts and institution profiles. |
| 07 | [07_lstm_gru.ipynb](notebooks/07_lstm_gru.ipynb) | Fit recurrent models and export forecasts. MS-E ensemble, frozen Stage 7 bundle and final T4 test export. T4 depends on Stage 8 H3. |
| 08 | [08_lstm_xgboost_fusion.ipynb](notebooks/08_lstm_xgboost_fusion.ipynb) | Evaluate validation forecasts and freeze decisions. Fixed fusion, operational fallback and H3 secondary hybrid. |
| 09 | [09_test_evaluation.ipynb](notebooks/09_test_evaluation.ipynb) | Evaluate the frozen forecasts on test. Primary test evaluation and separately labelled post-hoc outputs. |
| 10 | [10_bandwidth_simulation.ipynb](notebooks/10_bandwidth_simulation.ipynb) | Simulate bandwidth reservations. S1–S7 original protocol (v1), R1–R7 post-hoc revision (v2), E1–E5 exploratory follow-ups. |

The handoff is **07 → 08 → 07 → 09 → 10**. Stage 07 first produces the ensemble and fixed fusion bundle (MS-E, F-Freeze, F-Export). Stage 08 evaluates validation forecasts and freezes the decision (V1–V12, H1–H3). Stage 07 then consumes H3 and publishes the test bundle (T1–T4). Stage 09 scores that bundle and Stage 10 uses it for reservations. The opening cells of 07, 08 and 10 give fresh-kernel execution paths.

## Selected report and appendix files

| Stage / version | Artifact | SHA-256 |
| --- | --- | --- |
| 01 notebook | [notebooks/01_load_data.ipynb](notebooks/01_load_data.ipynb) | `b2b22e10ee1274588dc30a4de0f1bcca8e692d58a638c7c4b334c7933f8f66a7` |
| 02 notebook | [notebooks/02_prepare_dataset.ipynb](notebooks/02_prepare_dataset.ipynb) | `4036f528fb37df6d5d7b4820184a4224c776a12653188e1c07eb992d4d54ccdd` |
| 02 original experiment input · 24 columns including `id_time` | [data/processed/institutions_hourly_prepared.parquet](data/processed/institutions_hourly_prepared.parquet) | `2af5e1ff9fbff75dac44a0974cd15d8cb61cc4503b6a495e7c1d534f488dc7c1` |
| 02 isolated rerun · 23 columns after removing `id_time` | [Reproduced Parquet](data/processed/repro_01_02_20261217_220826/data/processed/institutions_hourly_prepared.parquet) | `dbdb4748643dc0322ddf790efde039a825e9667333e93585e1002779b7ebb69f` |
| 01–02 reproducibility check | [Exact comparison of retained columns, row order and splits](reports/tables/stage_02_reproducibility.json) | `a7d678a88efce6d8375763327fb09cb9240e3f03a4a57721d6c6d9af6f10adc3` |
| 03 notebook | [notebooks/03_eda.ipynb](notebooks/03_eda.ipynb) | `77c10fcf3532b28d7f92e72a6c27e5f19b62e6f1178ee91034cdd242ea84ffc0` |
| 03 | [reports/figures/distribution-plots.png](reports/figures/distribution-plots.png) | `302f1cbe4541ed474412a62a6f2bd2a7cbd8297f1855c68c1843d5f4ee6e76e9` |
| 03 | [reports/figures/calendar-profiles.png](reports/figures/calendar-profiles.png) | `3cd4d66f63e29a7bf651718162fe3cb08017eef85fbffd76f3cb9c32b736c7c4` |
| 03 | [reports/figures/traffic-timeline.png](reports/figures/traffic-timeline.png) | `69c250cb6ef9b44a830b91550b8d74ec41e1f138c7d0fccb96d304a479c68160` |
| 03 | [reports/figures/weekly-relative-traffic.png](reports/figures/weekly-relative-traffic.png) | `14c515baa96c909126faaa9f16ccb03f7b3737fef2d6711fcbc2e5d80a5fdc9d` |
| 03 | [reports/figures/protocol-mix.png](reports/figures/protocol-mix.png) | `9fd2c12acb2f4e2ced39c4e03567d053e1d1e797cf9cd8d60e71749e24ea152f` |
| 03 | [reports/figures/aggregate-profiles.png](reports/figures/aggregate-profiles.png) | `4553926eb4375ad5b7e6c23764882020a18f7c7f76e366937f37767e7e359f4c` |
| 03 | [reports/figures/lag-correlations.png](reports/figures/lag-correlations.png) | `f3e6698881ce0a6b0b3d7b73c8cdf49dc75c30df23e82d8810c7afba0a6c5370` |
| 04 notebook | [notebooks/04_baselines.ipynb](notebooks/04_baselines.ipynb) | `043ebce6566154594c4e2f71d62230fc175c977905fc00faecafc10c5ec2090d` |
| 04 | [data/processed/validation_baselines.parquet](data/processed/validation_baselines.parquet) | `4c426faa277749efd608c8ddc9360fa017d7d2764df8fe1a4abb7999e1f70cf2` |
| 04 | [reports/tables/validation_baselines.csv](reports/tables/validation_baselines.csv) | `220251904d97e0d0b14570e6475fd9aa5b188ccff5ce6b6187522c5d96085053` |
| 05 notebook | [notebooks/05_feature_engineering.ipynb](notebooks/05_feature_engineering.ipynb) | `5b88189555f5f2ff7cba6039ab47c03bce94043f60279c177ba399daaa1531f4` |
| 05 | [data/processed/institutions_hourly_features.parquet](data/processed/institutions_hourly_features.parquet) | `d21d5db3885d5d62c4357b08f6c3e1033462fddbf6f4e32b7c33975cd0466d26` |
| 05 | [data/processed/institutions_hourly_feature_sets.json](data/processed/institutions_hourly_feature_sets.json) | `e206a420e917184e5d506cfb495be095bb08e30b8bb097f3f8010c91abdac0d3` |
| 06 notebook | [notebooks/06_xgboost.ipynb](notebooks/06_xgboost.ipynb) | `2b06b2b887eb5e0ae38bb631e4f52235a5357f08d15c7c30a6d18f3ea16b2e32` |
| 06 | [data/processed/xgboost_previous_hour_residual_validation_predictions.parquet](data/processed/xgboost_previous_hour_residual_validation_predictions.parquet) | `0fd3956660c699c631c2e469efc03571e19c60718fc070c6c8100c1cb6be1c15` |
| 06 | [reports/tables/xgboost_validation_institution_outcomes.csv](reports/tables/xgboost_validation_institution_outcomes.csv) | `8d151f38bae691819d121b3b721f2cb4d1248d05020dc6e84e5e616912bb2a90` |
| 07 notebook | [notebooks/07_lstm_gru.ipynb](notebooks/07_lstm_gru.ipynb) | `e4fb4ce2f924cb2bf5037cfceffb38d63ad37deea66309da5ccc09c0c8ed8727` |
| 07 | [data/processed/recurrent_residual_gb_seed_ensemble_validation_predictions.parquet](data/processed/recurrent_residual_gb_seed_ensemble_validation_predictions.parquet) | `8477be77938877fc47a1dc253b288a352054918ea6a2588885fadd2425807821` |
| 07 | [data/processed/fixed_fusion_50_50/export_manifest.json](data/processed/fixed_fusion_50_50/export_manifest.json) | `8bde9a0e2b00a066a50d6b335a52c2d41f30327e5961e9955e9410c91bd60016` |
| 07 | [data/processed/fixed_fusion_50_50/test_operational_with_hybrid.parquet](data/processed/fixed_fusion_50_50/test_operational_with_hybrid.parquet) | `4e3741b74831675bb3eb4daa46cf13d118e45fa41cb8e548417a5039971dd18d` |
| 07 | [data/processed/fixed_fusion_50_50/test_operational_with_hybrid_manifest.json](data/processed/fixed_fusion_50_50/test_operational_with_hybrid_manifest.json) | `ec0249b438ccff12099c209be8d49d4193958f1f86ba0f76663a0371c744edc5` |
| 08 notebook | [notebooks/08_lstm_xgboost_fusion.ipynb](notebooks/08_lstm_xgboost_fusion.ipynb) | `3294486beacbaf98ff19267eb23fcf79b63ea4b0075cea6552250caaf50027af` |
| 08 | [reports/tables/fixed_fusion_50_50/validation_common_scores_with_gru.csv](reports/tables/fixed_fusion_50_50/validation_common_scores_with_gru.csv) | `b9fc3f2ca9dc124a9b1365bb5397d8533345e53ef13070714131949512b6ed2a` |
| 08 | [reports/tables/fixed_fusion_50_50/validation_decision.json](reports/tables/fixed_fusion_50_50/validation_decision.json) | `19680d67cb2d72d27473afd0a848e4f765c999790161ceda6d746a8690d8999f` |
| 08 | [reports/tables/fixed_fusion_50_50/validation_decision_with_hybrid.json](reports/tables/fixed_fusion_50_50/validation_decision_with_hybrid.json) | `e900ba55f9da19a8a2d887b752fe9101fd5ad9b5b54822a2ad7c15a5d5f8d471` |
| 08 | [data/processed/fixed_fusion_50_50/validation_operational_predictions.parquet](data/processed/fixed_fusion_50_50/validation_operational_predictions.parquet) | `d9859509f81b42a07221c3b64a0fefd21b883a82c34234c90438d055ba1e1f32` |
| 08 | [data/processed/fixed_fusion_50_50/hybrid_train_p95.parquet](data/processed/fixed_fusion_50_50/hybrid_train_p95.parquet) | `d39aa7a7f209dd09fd81b3180b92403e7b147fdca1b2e8d515f91d74fe24871c` |
| 09 notebook | [notebooks/09_test_evaluation.ipynb](notebooks/09_test_evaluation.ipynb) | `aee577acb00cebdcc66cb2dd9a5194809c6a6daee8a98ab24439b87d003de457` |
| 09 | [reports/tables/fixed_fusion_test/shared_scores.csv](reports/tables/fixed_fusion_test/shared_scores.csv) | `7909dec6a30fb69dc7dc8a55e095d04921b3e09f136e1da780a9531a64d52dbf` |
| 09 | [reports/tables/fixed_fusion_test/operational_scores.csv](reports/tables/fixed_fusion_test/operational_scores.csv) | `55a98af2d69630aa304a7e2b736253a888c80b3cb76a2b1ba60318ac32d39f2c` |
| 09 | [reports/tables/fixed_fusion_test/paired_intervals.csv](reports/tables/fixed_fusion_test/paired_intervals.csv) | `27de69689acf414e53054a0264619af7a059289c2eee8642d06cb01a183390b5` |
| 09 | [reports/tables/fixed_fusion_test/test_findings.json](reports/tables/fixed_fusion_test/test_findings.json) | `e9e8940c13d577ed8173ea46153d949f60622d2f3efd53e3eb2a34b01d834a8e` |
| 09 | [reports/tables/fixed_fusion_test/post_hoc/test_findings.json](reports/tables/fixed_fusion_test/post_hoc/test_findings.json) | `ffc95654e12c4529ff0c9458bc46ad881d1f9b3ecef94d5576b97218cea5d909` |
| 10 notebook | [notebooks/10_bandwidth_simulation.ipynb](notebooks/10_bandwidth_simulation.ipynb) | `5f82b6e29a0326a0835a3804b929d5787b1b69405818c453e280de6b036493fe` |
| 10 v1 archive | [reports/tables/bandwidth_reservations_t4/v1_snapshot/sha256.json](reports/tables/bandwidth_reservations_t4/v1_snapshot/sha256.json) | `64168e9b3143ce414bff6aee4440962f1c5182886a3d84b94e572c0a09f676c0` |
| 10 v1 archive | [reports/tables/bandwidth_reservations_t4/v1_snapshot/allocation_plan.json](reports/tables/bandwidth_reservations_t4/v1_snapshot/allocation_plan.json) | `5b520cd5d848f942a544c75cfe0d950bccb08620e417b0da366e0adf19af8fbc` |
| 10 v1 archive | [reports/tables/bandwidth_reservations_t4/v1_snapshot/test_allocation_scores.csv](reports/tables/bandwidth_reservations_t4/v1_snapshot/test_allocation_scores.csv) | `602fde554a9156f9ce992b381cfbfbb75305fe400085b72f97d2af80d9200df7` |
| 10 v2 post-hoc | [reports/tables/bandwidth_reservations_t4/post_hoc_v2/allocation_plan.json](reports/tables/bandwidth_reservations_t4/post_hoc_v2/allocation_plan.json) | `adf7a9dd82c075e0c623603f19465fa70134489b9763ba915722f739b974b0f0` |
| 10 v2 post-hoc | [reports/tables/bandwidth_reservations_t4/post_hoc_v2/allocation_plan.sha256](reports/tables/bandwidth_reservations_t4/post_hoc_v2/allocation_plan.sha256) | `f4411c23808dd36f1f6a77b493ea685263a22dbaa507670d2418ff003a02d01d` |
| 10 v2 post-hoc | [reports/tables/bandwidth_reservations_t4/post_hoc_v2/test_selected.csv](reports/tables/bandwidth_reservations_t4/post_hoc_v2/test_selected.csv) | `7decbd40425d218ea058517dda1e141747380250f57e76d24b8a3918f692d91d` |
| 10 v2 post-hoc | [reports/tables/bandwidth_reservations_t4/post_hoc_v2/matched_congestion.csv](reports/tables/bandwidth_reservations_t4/post_hoc_v2/matched_congestion.csv) | `4da70ba4c044f295e8a605ff835542bd32f171f7bd1c7804109274c4f6c0123e` |
| 10 v2 post-hoc | [reports/figures/bandwidth_reservations_t4/post_hoc_v2/combined_frontiers.png](reports/figures/bandwidth_reservations_t4/post_hoc_v2/combined_frontiers.png) | `3e9f04bc0590715e75c9df4fbc507e58d1d88215eac108b609b77bc5ef324b61` |
| 10 v2 post-hoc | [reports/tables/bandwidth_reservations_t4/post_hoc_v2/paired_day_intervals.csv](reports/tables/bandwidth_reservations_t4/post_hoc_v2/paired_day_intervals.csv) | `4e0ad8ec9812e20cfd46fde6cd5b84ce561b32747bac9e670874f32121171dce` |
| 10 E1 matched rates | [reports/tables/bandwidth_reservations_t4/post_hoc_v2/matched_congestion.csv](reports/tables/bandwidth_reservations_t4/post_hoc_v2/matched_congestion.csv) | `4da70ba4c044f295e8a605ff835542bd32f171f7bd1c7804109274c4f6c0123e` |
| 10 E2 cost calibration | [reports/tables/bandwidth_reservations_t4/post_hoc_v2/exploratory_cost_and_pairs/validation_cost_plan.json](reports/tables/bandwidth_reservations_t4/post_hoc_v2/exploratory_cost_and_pairs/validation_cost_plan.json) | `dff0a7f02ae036151b59e024c49cc5383237ade1b5627898df21fa137f89d58e` |
| 10 E2 cost calibration | [reports/tables/bandwidth_reservations_t4/post_hoc_v2/exploratory_cost_and_pairs/validation_cost_plan.sha256](reports/tables/bandwidth_reservations_t4/post_hoc_v2/exploratory_cost_and_pairs/validation_cost_plan.sha256) | `e3223d95218789874d48e27fab41fe199bd2d097dc6a01eb05d660f5b8d77d24` |
| 10 E3 cost evaluation | [reports/tables/bandwidth_reservations_t4/post_hoc_v2/exploratory_cost_and_pairs/test_cost_calibrated.csv](reports/tables/bandwidth_reservations_t4/post_hoc_v2/exploratory_cost_and_pairs/test_cost_calibrated.csv) | `42f1c5950a3bfa915ddae1a9fca2cbdb09d4e4920c74ced432b97d791ea34fbf` |
| 10 E3 cost evaluation | [reports/figures/bandwidth_reservations_t4/post_hoc_v2/exploratory_cost_and_pairs/cost_calibrated_test.png](reports/figures/bandwidth_reservations_t4/post_hoc_v2/exploratory_cost_and_pairs/cost_calibrated_test.png) | `b17bbaf45018c11d542cd2769c8da93eb69821484e139d617a9f1365aa232041` |
| 10 E4 paired effects | [reports/tables/bandwidth_reservations_t4/post_hoc_v2/exploratory_cost_and_pairs/test_dynamic_paired_intervals.csv](reports/tables/bandwidth_reservations_t4/post_hoc_v2/exploratory_cost_and_pairs/test_dynamic_paired_intervals.csv) | `48e6155f3fb8d6a6c3b850061c103b03b6615ba742378a7fdeefdebea112e6e6` |
| 10 E4 paired effects | [reports/tables/bandwidth_reservations_t4/post_hoc_v2/exploratory_cost_and_pairs/dynamic_effect_sizes.csv](reports/tables/bandwidth_reservations_t4/post_hoc_v2/exploratory_cost_and_pairs/dynamic_effect_sizes.csv) | `45f665e8fc0f9c19a020ff1e39b3b206cbf9491ffcc8c1324db60cc54c17715c` |
| 10 E5 normalized offsets | [reports/tables/bandwidth_reservations_t4/post_hoc_v2/exploratory_cost_and_pairs/e5_scale_plan.json](reports/tables/bandwidth_reservations_t4/post_hoc_v2/exploratory_cost_and_pairs/e5_scale_plan.json) | `962c9ba3f86baa10f3544b903598c86fad11efa70d1ce5b78538bb3775ed3efe` |
| 10 E5 normalized offsets | [reports/tables/bandwidth_reservations_t4/post_hoc_v2/exploratory_cost_and_pairs/e5_scale_plan.sha256](reports/tables/bandwidth_reservations_t4/post_hoc_v2/exploratory_cost_and_pairs/e5_scale_plan.sha256) | `e4fe14b3ab154241c9f62c8441a5443d14c912870c3b545a93427bddfdc7a4ef` |
| 10 E5 normalized offsets | [reports/tables/bandwidth_reservations_t4/post_hoc_v2/exploratory_cost_and_pairs/e5_normalized_offset.csv](reports/tables/bandwidth_reservations_t4/post_hoc_v2/exploratory_cost_and_pairs/e5_normalized_offset.csv) | `1c94120c21a4fad4f710654caa86e3893deecb1616307c5e1bd7425972deb5cf` |
| 07–09 snapshot inventory | [data/processed/snapshots/fixed_fusion_50_50_20261216T025110Z/SHA256SUMS.txt](data/processed/snapshots/fixed_fusion_50_50_20261216T025110Z/SHA256SUMS.txt) | `7a8dd8f62a77aa844471d03989e6db123e3b26acdd8543225b98195b3fa8a3e6` |
