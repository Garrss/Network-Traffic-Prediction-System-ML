"""Hourly CESNET history. All ranges are [start, end) in absolute time."""
import csv
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.parquet as pq

from app.artifacts import UTC
from app.config import BACKEND

CACHE = BACKEND / ".local/history.parquet"
HOUR = timedelta(hours=1)
PRAGUE = ZoneInfo("Europe/Prague")
MEASURES = ["n_bytes", "n_flows", "n_packets", "tcp_udp_ratio_bytes",
            "tcp_udp_ratio_packets", "dir_ratio_bytes", "dir_ratio_packets"]


def utc_hour(value: datetime) -> datetime:
    if value.utcoffset() is None:
        raise ValueError("Timezone required")
    value = value.astimezone(timezone.utc)
    if value.minute or value.second or value.microsecond:
        raise ValueError("Expected an hourly boundary")
    return value


def load_holidays(root: Path) -> set[date]:
    with (root / "data/processed/calendar_by_date.csv").open(encoding="utf-8-sig", newline="") as f:
        return {date.fromisoformat(row["Date"]) for row in csv.DictReader(f)
                if row["listed_holiday"] == "True"}


def calendar_features(target: datetime, holidays: set[date]) -> dict:
    local = utc_hour(target).astimezone(PRAGUE)
    return {"local_time": local, "is_weekend": local.weekday() >= 5,
            "is_listed_holiday": local.date() in holidays}


def traffic_units(n_bytes: int) -> tuple[float, float]:
    """Decimal GB and average Mbps over one hour."""
    if n_bytes < 0:
        raise ValueError("Negative traffic")
    return n_bytes / 1e9, n_bytes * 8 / 3_600_000_000


class TrafficRepository:
    def __init__(self, path: Path = CACHE):
        self.path = path

    def _read(self, institution: int, start: datetime, end: datetime, column: str, fields: list):
        start, end = utc_hour(start), utc_hour(end)
        if end <= start:
            raise ValueError("Empty or reversed interval")
        return pq.read_table(self.path, columns=fields, filters=[
            ("id_institution", "=", institution), (column, ">=", pa.scalar(start, UTC)),
            (column, "<", pa.scalar(end, UTC))])

    def history(self, institution: int, start: datetime, end: datetime):
        # Do not expose labels to inference callers. Missing measurements stay absent.
        return self._read(institution, start, end, "time", ["id_institution", "time", *MEASURES])

    def targets(self, institution: int, start: datetime, end: datetime):
        return self._read(institution, start, end, "target_time",
                          ["id_institution", "time", "target_time", "target_n_bytes", "split"])

    def coverage(self, institution: int):
        table = pq.read_table(self.path, columns=["time", "split"],
                              filters=[("id_institution", "=", institution)])
        if not len(table):
            raise KeyError(institution)
        first, last = table["time"][0].as_py(), table["time"][-1].as_py()
        return {"first": first, "last": last, "observations": len(table),
                "missing_inside_span": (last - first) // HOUR + 1 - len(table),
                "targets": {v["values"]: v["counts"] for v in
                            pc.value_counts(table["split"]).to_pylist() if v["values"]}}
