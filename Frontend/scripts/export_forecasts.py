"""Rebuild the small dashboard replay from the frozen operational test split."""
from pathlib import Path
import json

import pandas as pd

root = Path(__file__).resolve().parents[1]
source = root.parent / "data/processed/fixed_fusion_50_50"
data = pd.read_parquet(source / "test_operational_predictions.parquet")
data = data.sort_values(["id_institution", "target_time"])
ids = [241, 128]
# Include a real fallback example with missing time slots for the recovery UI.
fallback = data.loc[~data.rnn_available & (data.previous_hour > 0)]
short = data.groupby("id_institution").size().between(900, 1007)
example = fallback[fallback.id_institution.isin(short[short].index)].iloc[0]
ids.append(int(example.id_institution))
rows = []
for row in data[data.id_institution.isin(ids)].itertuples():
    rows.append(dict(
        institutionId=str(row.id_institution),
        hourStart=row.target_time.isoformat(),
        observedBytes=int(row.target_n_bytes),
        previousBytes=int(row.previous_hour),
        predictedBytes=round(row.fusion_50_50_fallback_xgb, 3),
        xgbBytes=round(row.xgb_temporal_context_scene_residual, 3),
        lstmBytes=round(row.lstm_ensemble, 3) if row.rnn_available else None,
    ))
output = root / "src/features/forecast/infrastructure/replay.json"
output.write_text(json.dumps(rows, allow_nan=False, separators=(",", ":")), encoding="utf-8")
print(ids, len(rows), example.target_time)
