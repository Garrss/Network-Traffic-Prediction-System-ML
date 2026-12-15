"""Volume-history residual experiments and chronological fusion exports for notebook 07."""
import hashlib
import json
import os
from dataclasses import asdict, dataclass
from pathlib import Path
from time import perf_counter
from uuid import uuid4

import numpy as np
import pandas as pd
import torch
from torch import nn

from src.prepare_reference import KEY

TARGET = "target_n_bytes"
GB = 1e9
SEEDS = (42, 43, 44)
ARCHS = ("lstm", "gru")


class RecurrentHead(nn.Module):
    def __init__(self, architecture, hidden, channels=1, side_size=0, layers=1, dropout=0.0):
        super().__init__()
        layer = {"lstm": nn.LSTM, "gru": nn.GRU}[architecture]
        self.encoder = layer(channels, hidden, num_layers=layers, dropout=dropout, batch_first=True)
        self.output = nn.Linear(hidden + side_size, 1)

    def forward(self, sequence, side=None):
        encoded, _ = self.encoder(sequence)
        last = encoded[:, -1]
        if side is not None:
            last = torch.cat([last, side], dim=1)
        return self.output(last).squeeze(-1)


@dataclass(frozen=True)
class Candidate:
    hidden: int = 32
    layers: int = 1
    dropout: float = 0.0
    lr: float = 0.001
    window: int = 24
    unit_bytes: int = 1_000_000_000


class VolumeData:
    def __init__(self, root, splits):
        file = root / "data/processed/institutions_hourly_features.parquet"
        self.frame = pd.read_parquet(file, columns=[*KEY, TARGET, "split", "bytes_lag_1h"],
                                     filters=[("split", "in", list(splits))]).sort_values(KEY, ignore_index=True)
        f = self.frame
        assert len(f) and not f.duplicated(KEY).any()
        assert np.isfinite(f[[TARGET, "bytes_lag_1h"]]).all().all()
        extracted = root / "Extracted"
        clock = pd.read_csv(extracted / "times/times_1_hour.csv").set_index("id_time")["time"]
        clock = pd.to_datetime(clock, utc=True)
        grid = pd.date_range(clock.min(), f.target_time.max(), freq="h")
        ids = pd.Index(f[KEY[0]].unique())
        self.raw = np.full((len(ids), len(grid)), np.nan)
        for row, institution in enumerate(ids):
            series = pd.read_csv(extracted / "institutions/agg_1_hour" / f"{institution}.csv",
                                 usecols=["id_time", "n_bytes"]).set_index("id_time")["n_bytes"]
            series.index = series.index.map(clock)
            assert series.index.is_unique and not series.index.hasnans
            self.raw[row] = series.reindex(grid)
        self.row = ids.get_indexer(f[KEY[0]])
        self.pos = grid.get_indexer(f.target_time)
        assert (self.pos >= 1).all()
        np.testing.assert_array_equal(self.raw[self.row, self.pos - 1], f.bytes_lag_1h)
        self.prefix = np.pad(np.isfinite(self.raw).cumsum(axis=1, dtype=np.int32), ((0, 0), (1, 0)))
        self.y = f[TARGET].to_numpy(dtype=float) / GB
        self.last = f.bytes_lag_1h.to_numpy(dtype=float) / GB
        self.delta = self.y - self.last
        self.history = {}

    def available(self, window):
        counts = self.prefix[self.row, self.pos] - self.prefix[self.row, np.maximum(0, self.pos-window)]
        return counts == window

    def inputs(self, idx, spec, device):
        if spec.unit_bytes not in self.history:
            self.history[spec.unit_bytes] = np.log1p(self.raw / spec.unit_bytes).astype("float32")
        times = self.pos[idx, None] + np.arange(-spec.window, 0)
        seq = self.history[spec.unit_bytes][self.row[idx, None], times]
        return torch.from_numpy(seq).unsqueeze(-1).to(device)


def atomic_write(path, write):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f".{path.name}.{uuid4().hex}.tmp")
    try:
        write(tmp)
        os.replace(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)


def save_json(path, value):
    atomic_write(path, lambda tmp: tmp.write_text(json.dumps(value, indent=2, allow_nan=False), encoding="utf8"))


def new_model(arch, spec, seed, device):
    torch.manual_seed(seed)
    net = RecurrentHead(arch, spec.hidden, layers=spec.layers, dropout=spec.dropout)
    nn.init.zeros_(net.output.weight)
    nn.init.zeros_(net.output.bias)
    return net.to(device)


def train_epoch(net, optimizer, data, idx, spec, rng, batch_size, device):
    net.train()
    order = rng.permutation(idx)
    for start in range(0, len(order), batch_size):
        batch = order[start:start+batch_size]
        y = torch.as_tensor(data.delta[batch], dtype=torch.float32, device=device)
        optimizer.zero_grad(set_to_none=True)
        loss = nn.functional.l1_loss(net(data.inputs(batch, spec, device)), y)
        loss.backward()
        nn.utils.clip_grad_norm_(net.parameters(), 1.0)
        optimizer.step()


@torch.inference_mode()
def predict(net, data, idx, spec, batch_size, device):
    net.eval()
    result = np.empty(len(idx))
    for start in range(0, len(idx), batch_size):
        batch = idx[start:start+batch_size]
        correction = net(data.inputs(batch, spec, device)).cpu().numpy()
        result[start:start+len(batch)] = np.maximum(data.last[batch] + correction, 0)
    assert np.isfinite(result).all()
    return result


class Study:
    def __init__(self, root, device, batch_size=1024, epochs=40, patience=3):
        self.root, self.device = Path(root), device
        self.batch, self.epochs, self.patience = batch_size, epochs, patience
        self.tables = self.root / "reports/tables/recurrent_fusion_selection"
        self.models = self.root / "models/recurrent/fusion_selection"
        self.data = VolumeData(self.root, ("train",))
        f = self.data.frame
        end = f.target_time.max() + pd.Timedelta(hours=1)
        self.fusion_start = end - pd.Timedelta(days=14)
        self.tune_start = self.fusion_start - pd.Timedelta(days=14)
        self.fit = f.target_time.lt(self.tune_start).to_numpy()
        self.tune = f.target_time.between(self.tune_start, self.fusion_start, inclusive="left").to_numpy()
        assert self.fit.any() and self.tune.any()
        digest = hashlib.sha256(pd.util.hash_pandas_object(f, index=False).to_numpy().tobytes())
        digest.update(self.data.raw.tobytes())
        digest.update(Path(__file__).read_bytes())
        self.protocol = dict(train_hash=digest.hexdigest(), batch=batch_size, epochs=epochs, patience=patience,
                             torch_version=str(torch.__version__), device=str(device),
                             tuning_start=self.tune_start.isoformat(), fusion_holdout_start=self.fusion_start.isoformat())

    def trial(self, arch, spec, seed, support):
        signature = dict(**self.protocol, arch=arch, spec=asdict(spec), seed=seed, support=support)
        token = hashlib.sha256(json.dumps(signature, sort_keys=True).encode()).hexdigest()
        path = self.tables / "trials" / f"{token}.json"
        if path.exists():
            record = json.loads(path.read_text("utf8"))
            assert record["signature"] == signature
            return record["result"]
        available = self.data.available(support)
        assert support >= spec.window
        fit = np.flatnonzero(self.fit & available)
        tune = np.flatnonzero(self.tune & available)
        assert len(fit) and len(tune)
        net = new_model(arch, spec, seed, self.device)
        optimizer = torch.optim.Adam(net.parameters(), lr=spec.lr)
        rng = np.random.default_rng(seed)
        curve = []
        best = np.inf
        for epoch in range(1, self.epochs + 1):
            train_epoch(net, optimizer, self.data, fit, spec, rng, self.batch, self.device)
            pred = predict(net, self.data, tune, spec, self.batch, self.device)
            mae = float(np.abs(pred - self.data.y[tune]).mean())
            curve.append(mae)
            print(f"{arch.upper()} seed {seed} | {spec} | epoch {epoch}: {mae:.5f} GB", flush=True)
            if mae < best:
                best, best_epoch = mae, epoch
            if epoch - best_epoch >= self.patience:
                break
        result = dict(architecture=arch, seed=seed, **asdict(spec), best_epoch=best_epoch,
                      holdout_mae_gb=best, shared_fit=len(fit), shared_holdout=len(tune),
                      available_holdout=int((self.tune & self.data.available(spec.window)).sum()),
                      total_holdout=int(self.tune.sum()))
        save_json(path, dict(signature=signature, result=result, curve=curve))
        return result

    def compare(self, arch, specs, support, seeds=(42,)):
        rows = [self.trial(arch, s, seed, support) for s in dict.fromkeys(specs) for seed in seeds]
        table = pd.DataFrame(rows)
        winner = min(dict.fromkeys(specs), key=lambda s: np.mean([
            r["holdout_mae_gb"] for r in rows if all(r[k] == v for k, v in asdict(s).items())]))
        return winner, table

    def report(self, name, tables):
        frame = pd.concat(tables, ignore_index=True)
        atomic_write(self.tables / f"{name}.csv", lambda p: frame.to_csv(p, index=False))
        return frame

    def freeze(self, specs, confirmation):
        configs = {}
        for arch, spec in specs.items():
            subset = confirmation.loc[confirmation.architecture.eq(arch)]
            for k, v in asdict(spec).items():
                subset = subset.loc[subset[k].eq(v)]
            assert sorted(subset.seed) == list(SEEDS)
            configs[arch] = dict(spec=asdict(spec), epochs=dict(zip(subset.seed.map(str), subset.best_epoch)))
        frozen = dict(protocol=self.protocol, architectures=configs, seeds=list(SEEDS),
                      selection="lowest mean per-seed tuning MAE on common 168-hour support",
                      ensemble="equal-weight mean in bytes", fallback="previous_hour")
        save_json(self.models / "frozen_config.json", frozen)
        return frozen

    def export(self, frozen):
        assert frozen == json.loads((self.models / "frozen_config.json").read_text("utf8"))
        assert frozen["protocol"] == self.protocol
        data = VolumeData(self.root, ("train", "validation", "test"))
        f = data.frame
        train = f.split.eq("train").to_numpy()
        pd.testing.assert_frame_equal(f.loc[train].reset_index(drop=True), self.data.frame)
        assert f.loc[train, "target_time"].max() < f.loc[f.split.eq("validation"), "target_time"].min()
        assert f.loc[f.split.eq("validation"), "target_time"].max() < f.loc[f.split.eq("test"), "target_time"].min()
        splits = {"holdout": train & f.target_time.ge(self.fusion_start).to_numpy(),
                  "validation": f.split.eq("validation").to_numpy(), "test": f.split.eq("test").to_numpy()}
        out_dir = self.root / "data/processed"
        manifest_path = self.models / "fusion_export.json"
        outputs = {k: f.loc[mask, [*KEY, TARGET, "bytes_lag_1h"]].rename(columns={"bytes_lag_1h":"previous_hour"}).copy()
                   for k, mask in splits.items()}
        timing = []
        for arch, config in frozen["architectures"].items():
            spec = Candidate(**config["spec"])
            available = data.available(spec.window)
            for mode, fit_mask, names in [("pre_holdout", train & ~splits["holdout"], ["holdout"]),
                                          ("full_train", train, ["validation", "test"])]:
                fit = np.flatnonzero(fit_mask & available)
                assert len(fit) and all(f.loc[fit, "target_time"].max() < outputs[k].target_time.min() for k in names)
                for seed in SEEDS:
                    net = new_model(arch, spec, seed, self.device)
                    epochs = config["epochs"][str(seed)]
                    signature = dict(protocol=self.protocol, architecture=arch, spec=config["spec"], seed=seed,
                                     fit=mode, epochs=epochs)
                    token = hashlib.sha256(json.dumps(signature, sort_keys=True).encode()).hexdigest()[:20]
                    weights = self.models / "weights" / f"{arch}_{seed}_{mode}_{token}.pt"
                    if weights.exists():
                        saved = torch.load(weights, map_location=self.device, weights_only=True)
                        assert saved["signature"] == signature
                        net.load_state_dict(saved["weights"])
                        seconds = saved["fit_seconds"]
                    else:
                        optimizer = torch.optim.Adam(net.parameters(), lr=spec.lr)
                        rng = np.random.default_rng(seed)
                        start = perf_counter()
                        for _ in range(epochs):
                            train_epoch(net, optimizer, data, fit, spec, rng, self.batch, self.device)
                        if self.device.type == "cuda":
                            torch.cuda.synchronize(self.device)
                        seconds = perf_counter() - start
                        atomic_write(weights, lambda p: torch.save(dict(weights=net.state_dict(), signature=signature,
                                                                         fit_seconds=seconds), p))
                    for name in names:
                        out = outputs[name]
                        mask = available[out.index]
                        idx = out.index.to_numpy()[mask]
                        col = f"{arch}_seed_{seed}"
                        out[f"{arch}_available"] = mask
                        out[col] = out.previous_hour.astype(float)
                        start = perf_counter()
                        out.loc[mask, col] = predict(net, data, idx, spec, self.batch, self.device) * GB
                        timing.append(dict(architecture=arch, seed=seed, split=name, fit=mode, epochs=epochs,
                                           fit_seconds=seconds, prediction_rows=len(idx),
                                           predict_seconds=perf_counter()-start, checkpoint=weights.name))
            for out in outputs.values():
                cols = [f"{arch}_seed_{s}" for s in SEEDS]
                out[f"{arch}_ensemble"] = out[cols].mean(axis=1)
                out.loc[~out[f"{arch}_available"], f"{arch}_ensemble"] = out.previous_hour
        coverage = []
        # The manifest is the completion marker for this group of exports.
        manifest_path.unlink(missing_ok=True)
        files = {}
        for name, out in outputs.items():
            out["rnn_available"] = out.lstm_available & out.gru_available
            assert np.isfinite(out.select_dtypes("number")).all().all() and not out.duplicated(KEY).any()
            path = out_dir / f"recurrent_fusion_{name}_predictions.parquet"
            files[name] = path.name
            atomic_write(path, lambda p: out.to_parquet(p, index=False))
            coverage.append(dict(split=name, rows=len(out), lstm_available=int(out.lstm_available.sum()),
                                 gru_available=int(out.gru_available.sum()), both_available=int(out.rnn_available.sum())))
        self.report("timing", [pd.DataFrame(timing)])
        report = self.report("coverage", [pd.DataFrame(coverage)])
        save_json(manifest_path, dict(config=frozen, files=files, keys=KEY, unit="bytes",
                                      availability="per-architecture mask; rnn_available requires both",
                                      holdout_fit_end_exclusive=self.fusion_start.isoformat()))
        return report
