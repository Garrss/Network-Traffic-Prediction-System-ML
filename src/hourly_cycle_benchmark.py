"""Replay one-hour reservation decisions on CPU using the frozen project models."""
import hashlib
import json
import platform
from pathlib import Path
from time import perf_counter

import numpy as np
import pandas as pd
import torch
import xgboost as xgb

from src.prepare_reference import ROOT, LOCAL_TZ, load_calendar
from src.recurrent_experiments import GB, RecurrentHead

CONTEXT = ["n_flows", "n_packets", "tcp_udp_ratio_bytes", "tcp_udp_ratio_packets",
           "dir_ratio_bytes", "dir_ratio_packets"]


def checked_model(member):
    path = ROOT / member["path"]
    assert hashlib.sha256(path.read_bytes()).hexdigest() == member["sha256"]
    return path


def main():
    processed = ROOT / "data/processed"
    bundle = processed / "fixed_fusion_50_50"
    frozen = json.loads((bundle / "frozen_config.json").read_text())
    plan = json.loads((ROOT / "reports/tables/bandwidth_reservations_t4/v1_snapshot/allocation_plan.json").read_text())
    reservation = next(e["settings"] for e in plan["selected"]
                       if e["limit"] == .05 and e["settings"]["policy"] == "fusion")
    assert reservation["margin"] == "multiplier"
    ref = pd.read_parquet(bundle / "test_operational_with_hybrid.parquet",
                          columns=["target_time", "id_institution", "fusion_50_50_fallback_xgb", "rnn_available"])
    ref = ref.sort_values(["target_time", "id_institution"])
    med = pd.read_parquet(processed / "institutions_hourly_prepared.parquet", columns=["id_institution","target_n_bytes"],
                          filters=[("split","==","train")]).groupby("id_institution").target_n_bytes.median()
    ids = pd.Index(sorted(ref.id_institution.unique()))
    times = pd.read_csv(ROOT / "Extracted/times/times_1_hour.csv").set_index("id_time")["time"]
    clock = pd.DatetimeIndex(pd.to_datetime(times, utc=True))
    assert clock.is_monotonic_increasing and (np.diff(clock.asi8) == np.diff(clock.asi8)[0]).all()
    features = frozen["xgboost"]["features"]
    holidays = load_calendar(ROOT / "Extracted/weekends_and_holidays.csv")
    cached = np.full((len(ids),len(clock),1+len(CONTEXT)),np.nan)
    for i, institution in enumerate(ids):
        data = pd.read_csv(ROOT / f"Extracted/institutions/agg_1_hour/{institution}.csv",
                           usecols=["id_time","n_bytes",*CONTEXT])
        positions = times.index.get_indexer(data.id_time)
        assert (positions >= 0).all()
        cached[i, positions] = data[["n_bytes",*CONTEXT]].to_numpy()
    scale = np.log1p(med.reindex(ids).to_numpy())
    torch.set_num_threads(2)
    start = perf_counter()
    booster = xgb.Booster(params={"nthread":2})
    booster.load_model(checked_model(frozen["xgboost"]))
    nets = []
    for member in frozen["lstm"]["members"]:
        net = RecurrentHead("lstm", frozen["lstm"]["hidden"])
        net.load_state_dict(torch.load(checked_model(member), map_location="cpu", weights_only=True))
        nets.append(net.eval())
    load_ms = 1000*(perf_counter()-start)

    @torch.inference_mode()
    def cycle(hour, institutions):
        rows = ids.get_indexer(institutions)
        pos = clock.get_loc(hour)
        assert pos >= 168 and (rows >= 0).all()
        window = cached[rows,pos-24:pos,0]
        prior = window[:,-1]
        good = np.isfinite(window).all(axis=1)
        mean = window.mean(axis=1)
        cols = {f"bytes_lag_{lag}h":cached[rows,pos-lag,0] for lag in [1,2,3,24,168]}
        cols.update({f"{col}_lag_1h":cached[rows,pos-1,i+1] for i,col in enumerate(CONTEXT)})
        local = hour.tz_convert(LOCAL_TZ)
        date = local.tz_localize(None).normalize()
        cols.update(bytes_mean_24h=mean, bytes_std_24h=window.std(axis=1), observed_hours_24h=np.isfinite(window).sum(axis=1),
                    bytes_diff_1h=prior-window[:,-2],bytes_mean_3h=window[:,-3:].mean(axis=1),
                    bytes_mean_6h=window[:,-6:].mean(axis=1),log_inst_median_bytes=scale[rows],
                    lag1_to_mean24=np.divide(prior,mean,out=np.full_like(mean,np.nan),where=mean>0),
                    hour_sin=np.sin(2*np.pi*local.hour/24),hour_cos=np.cos(2*np.pi*local.hour/24),
                    weekday_sin=np.sin(2*np.pi*local.weekday()/7),weekday_cos=np.cos(2*np.pi*local.weekday()/7),
                    is_weekend=int(local.weekday()>=5),is_listed_holiday=int(date in holidays.index and holidays.at[date,"listed_holiday"]))
        inputs = pd.DataFrame(cols,index=institutions)[features].to_numpy(dtype=np.float32,na_value=np.nan)
        matrix = xgb.DMatrix(inputs,feature_names=features,nthread=2)
        predicted = np.maximum(prior + GB*booster.predict(matrix).astype(float),0)
        if good.any():
            seq = torch.from_numpy(np.log1p(window[good]/GB).astype("float32")).unsqueeze(-1)
            members = [np.maximum(prior[good]/GB + net(seq).numpy(),0)*GB for net in nets]
            predicted[good] = 0.5*predicted[good] + 0.5*np.mean(members,axis=0)
        return predicted*(1+reservation["parameter"])/GB, good

    records = []
    for hour, group in ref.groupby("target_time",sort=True):
        institutions = group.id_institution.to_numpy()
        if not records:
            cycle(hour,institutions)
        start = perf_counter()
        reserved, available = cycle(hour,institutions)
        elapsed = 1000*(perf_counter()-start)
        np.testing.assert_array_equal(available,group.rnn_available)
        expected = group.fusion_50_50_fallback_xgb.to_numpy()*(1+reservation["parameter"])/GB
        np.testing.assert_allclose(reserved,expected,rtol=1e-5,atol=1e-6)
        records.append((hour,len(group),int((~available).sum()),elapsed))
    hourly = pd.DataFrame(records,columns=["target_time","institutions","fallback_count","cycle_ms"])
    report = dict(hours=len(hourly),institution_hours=int(hourly.institutions.sum()),min_institutions=int(hourly.institutions.min()),
                  max_institutions=int(hourly.institutions.max()),fallback_count=int(hourly.fallback_count.sum()),
                  median_ms=float(hourly.cycle_ms.median()),p95_ms=float(hourly.cycle_ms.quantile(.95)),
                  model_load_and_verify_ms=load_ms,cpu=platform.processor(),os=platform.platform(),threads=2,
                  torch=str(torch.__version__),xgboost=xgb.__version__,policy=reservation)
    dest = ROOT / "reports/tables/hourly_cycle_benchmark"
    dest.mkdir(exist_ok=True)
    hourly.to_csv(dest / "hourly.csv",index=False)
    (dest / "summary.json").write_text(json.dumps(report,indent=2))
    print(json.dumps(report,indent=2))


if __name__ == "__main__":
    main()
