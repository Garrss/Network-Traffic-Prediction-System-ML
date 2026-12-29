"""Local explanations in bytes. All reported effects include the selected model weight."""
from math import fsum

import numpy as np
import torch

GB = 1e9
# Gauss-Legendre quadrature on [0, 1]. No model parameters are differentiated.
_nodes, _weights = np.polynomial.legendre.leggauss(64)
ALPHAS = torch.tensor((_nodes + 1) / 2, dtype=torch.float32).reshape(-1, 1, 1)
WEIGHTS = torch.tensor(_weights / 2, dtype=torch.float64)


def temporal_effects(nets, window):
    # Explain the average *unclipped* residual in log-input space. The previous
    # hour bypass and the per-member nonnegative floors are accounted separately.
    reference = float(window.mean())
    with torch.inference_mode(False), torch.enable_grad():
        x = torch.tensor(np.log1p(window / GB), dtype=torch.float32).reshape(1, 24, 1)
        base = torch.full_like(x, np.log1p(reference / GB))
        path = (base + ALPHAS * (x - base)).requires_grad_(True)
        residual = torch.stack([net(path) for net in nets]).mean(dim=0)
        grad, = torch.autograd.grad(residual.sum(), path)
        effects = (WEIGHTS @ grad[:, :, 0].double()) * (x - base).flatten() * GB
        with torch.no_grad():
            bias = fsum(net(base).item() for net in nets) * GB / len(nets)
    return reference, bias, effects.tolist()


def explain(engine, matrix, features, window, raw_xgb, raw_lstm, result):
    model = result["model"]
    wx = {"Fusion 50/50": 0.5, "LSTM ensemble": 0.0}.get(model, 1.0)
    wl = 1 - wx
    factors = []
    bias = floor = 0.
    reference = None
    if wx:
        shap = engine.booster.predict(matrix, pred_contribs=True, approx_contribs=False)[0]
        bias += wx * float(shap[-1]) * GB
        floor += wx * max(0., -raw_xgb)
        for key, value, effect in zip(engine.names, features[0], shap[:-1], strict=True):
            factors.append(dict(source="XGBoost", key=key, value=None if np.isnan(value) else float(value),
                                contributionBytes=wx * float(effect) * GB))
    if wl:
        reference, baseline, effects = temporal_effects(engine.nets, window)
        bias += wl * baseline
        floor += wl * fsum(max(0., -v) for v in raw_lstm) / len(raw_lstm)
        for lag, value, effect in zip(range(24, 0, -1), window, effects, strict=True):
            factors.append(dict(source="LSTM", key=f"bytes_lag_{lag}h", value=float(value),
                                contributionBytes=wl * effect))
    factors.sort(key=lambda f: abs(f["contributionBytes"]), reverse=True)
    change = result["predictedBytes"] - result["previousBytes"]
    error = change - fsum([bias, floor, *(f["contributionBytes"] for f in factors)])
    return dict(xgbMethod="TreeSHAP" if wx else None,
                lstmMethod="Integrated Gradients" if wl else None,
                xgbWeight=wx, lstmWeight=wl, lstmReferenceBytes=reference,
                referenceCorrectionBytes=bias, floorAdjustmentBytes=floor, numericalErrorBytes=error,
                changeBytes=change, factors=factors)
