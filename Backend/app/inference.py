"""CPU inference for the frozen 1-hour CESNET residual models."""
import hashlib
import io
import json
from pathlib import Path

import numpy as np
import pandas as pd
import torch
import xgboost as xgb
from torch import nn

from app.artifacts import FILES, model_checks
from app.traffic import HOUR, MEASURES, calendar_features, load_holidays

GB = 1e9


class LSTMHead(nn.Module):
    def __init__(self):
        super().__init__()
        self.encoder = nn.LSTM(1, 32, batch_first=True)
        self.output = nn.Linear(32, 1)

    def forward(self, sequence):
        encoded, _ = self.encoder(sequence)
        return self.output(encoded[:, -1]).squeeze(-1)


def verified(root, name, spec):
    data = (root / FILES[name]).read_bytes()
    if hashlib.sha256(data).hexdigest() != spec["sha256"]:
        raise ValueError("Model checksum mismatch")
    return data


class Engine:
    def __init__(self, root: Path):
        if not all(model_checks(root).values()):
            raise ValueError("Invalid model bundle")
        config = json.loads((root / FILES["configuration"]).read_bytes())
        self.names = config["xgboost"]["features"]
        self.booster = xgb.Booster(params={"nthread": 2})
        self.booster.load_model(bytearray(verified(root, "xgboost", config["xgboost"])))
        if self.booster.feature_names != self.names or self.booster.num_boosted_rounds() != 174:
            raise ValueError("Unexpected tree ensemble")
        torch.set_num_threads(2)
        self.nets = []
        for spec in config["lstm"]["members"]:
            net = LSTMHead()
            data = verified(root, f"lstm_{spec['seed']}", spec)
            net.load_state_dict(torch.load(io.BytesIO(data), map_location="cpu", weights_only=True))
            self.nets.append(net.eval())
        self.holidays = load_holidays(root)
        train = pd.read_parquet(root / FILES["history"], columns=["id_institution", "target_n_bytes"],
                                filters=[("split", "==", "train")])
        self.profiles = np.log1p(train.groupby("id_institution").target_n_bytes.median()).to_dict()
        if len(self.profiles) != 283 or len(train) != 1316064:
            raise ValueError("Unexpected training population")

    def features(self, institution, target, history):
        # Lag keys use elapsed UTC hours, calendar encodings use Prague civil time.
        def lag(hours):
            row = history.get(target - hours * HOUR)
            return np.nan if row is None else row["n_bytes"]

        previous = history[target - HOUR]
        window = np.array([lag(i) for i in range(24, 0, -1)], dtype=float)
        mean = window.mean()
        calendar = calendar_features(target, self.holidays)
        local = calendar.pop("local_time")
        h = 2 * np.pi * local.hour / 24
        w = 2 * np.pi * local.weekday() / 7
        cols = {f"bytes_lag_{i}h": lag(i) for i in (1, 2, 3, 24, 168)}
        cols.update({f"{key}_lag_1h": previous[key] for key in MEASURES[1:]})
        cols.update(calendar)
        cols.update(bytes_mean_24h=mean, bytes_std_24h=window.std(),
                    observed_hours_24h=np.isfinite(window).sum(),
                    bytes_diff_1h=window[-1] - window[-2],
                    bytes_mean_3h=window[-3:].mean(), bytes_mean_6h=window[-6:].mean(),
                    lag1_to_mean24=window[-1] / mean if mean > 0 else np.nan,
                    log_inst_median_bytes=self.profiles[institution],
                    hour_sin=np.sin(h), hour_cos=np.cos(h),
                    weekday_sin=np.sin(w), weekday_cos=np.cos(w))
        return window, np.array([[cols[k] for k in self.names]], dtype=np.float32)

    @torch.inference_mode()
    def predict(self, institution, target, history, choice, explain=False):
        window, features = self.features(institution, target, history)
        prior = window[-1]
        matrix = xgb.DMatrix(features, feature_names=self.names, nthread=2)
        raw_xgb = prior + GB * float(self.booster.predict(matrix)[0])
        xgb_bytes = max(0., raw_xgb)
        raw_lstm = []
        lstm = fusion = None
        count = int(np.isfinite(window).sum())
        if count == 24:
            sequence = torch.from_numpy(np.log1p(window / GB).astype("float32")).reshape(1, 24, 1)
            raw_lstm = [(prior / GB + net(sequence).item()) * GB for net in self.nets]
            lstm = float(np.mean(np.maximum(raw_lstm, 0.)))
            fusion = (xgb_bytes + lstm) / 2
        model = choice if choice != "Auto" else ("Fusion 50/50" if count == 24 else "XGBoost Fallback")
        predicted = {"Fusion 50/50": fusion, "LSTM ensemble": lstm,
                     "XGBoost": xgb_bytes, "XGBoost Fallback": xgb_bytes}[model]
        result = dict(institutionId=str(institution), hourStart=target, model=model,
                    previousBytes=int(prior), xgbBytes=xgb_bytes, lstmBytes=lstm,
                    fusionBytes=fusion, predictedBytes=predicted, observedHours24=count,
                    missingFeatures=[key for key, v in zip(self.names, features[0]) if np.isnan(v)],
                    fallback=model == "XGBoost Fallback")
        if explain:
            from app.attribution import explain as attribution
            result["explanation"] = attribution(self, matrix, features, window, raw_xgb, raw_lstm, result)
        return result
