"""Validate research pairs against original observations and publish a local read cache."""

from contextlib import ExitStack
from pathlib import Path
from tempfile import TemporaryDirectory

import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.csv as csv
import pyarrow.parquet as pq
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert

from app.artifacts import FILES, SCHEMAS, UTC
from app.config import load_settings
from app.database import build_engine, database_ready
from app.models import institutions
from app.traffic import CACHE, HOUR, MEASURES


def assemble(i, raw, clock, pairs):
    ids = raw["id_time"].to_pylist()
    if not ids or ids != sorted(set(ids)) or ids[0] < 0 or ids[-1] >= len(clock):
        raise ValueError(f"Invalid observation keys for {i}")
    if any(raw[k].null_count or pc.min(raw[k]).as_py() < 0 for k in MEASURES[:3]):
        raise ValueError(f"Invalid traffic counters for {i}")
    # Only consecutive observations form supervised pairs.
    positions = [j for j in range(len(ids)-1) if ids[j+1] == ids[j]+1]
    current = pa.array(positions, pa.int64())
    future = pc.add(current, 1)
    times = pc.take(clock, raw["id_time"])
    expected = {"time": times.take(current), "target_time": times.take(future),
                "target_n_bytes": raw["n_bytes"].take(future),
                **{k: raw[k].take(current) for k in MEASURES}}
    if len(pairs) != len(positions) or pc.unique(pairs["id_institution"]).to_pylist() != [i]:
        raise ValueError(f"Unexpected pair count or institution order for {i}")
    for name, values in expected.items():
        if not pairs[name].combine_chunks().equals(values.combine_chunks()):
            raise ValueError(f"Research mismatch for {i} in {name}")
    slots = [None] * len(ids)
    for index, pos in enumerate(positions):
        slots[pos] = index
    labels = pairs.select(["target_time", "target_n_bytes", "split"]).take(pa.array(slots, pa.int64()))
    return pa.table({"id_institution": pa.repeat(pa.scalar(i, pa.int64()), len(ids)),
                     "time": times, **{k: raw[k] for k in MEASURES},
                     **{k: labels[k] for k in labels.column_names}})


def build(root: Path, destination: Path):
    source = root / "Extracted"
    directory = source / "institutions"
    ids = csv.read_csv(directory / "identifiers.csv")["id_institution"].to_pylist()
    timeline = csv.read_csv(source / "times/times_1_hour.csv")
    clock = timeline["time"].cast(UTC)
    stamps = clock.to_pylist()
    if (not stamps or timeline["id_time"].to_pylist() != list(range(len(clock)))
            or any(b-a != HOUR for a, b in zip(stamps, stamps[1:]))):
        raise ValueError("Invalid hourly clock")
    pairs = pq.read_table(root / FILES["history"], columns=[*SCHEMAS["history"], "split"])
    pairs = pairs.set_column(pairs.schema.get_field_index("split"), "split", pairs["split"].cast(pa.string()))
    counts = {v["values"]: v["counts"] for v in pc.value_counts(pairs["id_institution"]).to_pylist()}
    if len(ids) != 283 or len(counts) != len(ids) or set(ids) != counts.keys():
        raise ValueError("Institution list differs from prepared data")
    splits = {v["values"]: v["counts"] for v in pc.value_counts(pairs["split"]).to_pylist()}
    if splits != {"train": 1316064, "validation": 280473, "test": 280826}:
        raise ValueError(f"Unexpected CESNET splits: {splits}")
    options = csv.ConvertOptions(include_columns=["id_time", *MEASURES],
                                 column_types=SCHEMAS["history"])
    offset = observations = gaps = 0
    with ExitStack() as stack:
        for i in sorted(ids):
            raw = csv.read_csv(directory / "agg_1_hour" / f"{i}.csv", convert_options=options)
            table = assemble(i, raw, clock, pairs.slice(offset, counts[i]))
            if not offset:
                writer = stack.enter_context(pq.ParquetWriter(destination, table.schema, compression="zstd"))
            writer.write_table(table)
            offset += counts[i]
            observations += len(raw)
            gaps += raw["id_time"][-1].as_py() - raw["id_time"][0].as_py() + 1 - len(raw)
    print(f"{observations} observations, {gaps} internal gaps, {offset} exact pairs, {splits}")
    return ids


def sync(conn, ids):
    stmt = insert(institutions).values([{"id": i} for i in ids]).on_conflict_do_nothing(index_elements=["id"])
    conn.execute(stmt)
    if set(conn.scalars(select(institutions.c.id))) != set(ids):
        raise ValueError("Database and CESNET IDs differ. Existing rows preserved.")


def main():
    settings = load_settings()
    CACHE.parent.mkdir(exist_ok=True)
    with TemporaryDirectory(dir=CACHE.parent) as tmp:
        path = Path(tmp) / CACHE.name
        ids = build(settings.artifact_root, path)
        engine = build_engine(settings, direct=True)
        if not database_ready(engine):
            raise RuntimeError("Check PostgreSQL and Alembic")
        try:
            with engine.begin() as conn:
                sync(conn, ids)
            path.replace(CACHE)
            print(f"Published {len(ids)} institutions")
        finally:
            engine.dispose()


if __name__ == "__main__":
    main()
