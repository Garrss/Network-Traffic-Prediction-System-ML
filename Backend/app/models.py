"""Operational data only. Historical observations and research exports stay in Parquet."""
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

metadata = sa.MetaData(naming_convention={
    "pk": "pk_%(table_name)s", "fk": "fk_%(table_name)s_%(column_0_name)s",
    "ix": "ix_%(table_name)s_%(column_0_name)s",
    "uq": "uq_%(table_name)s_%(column_0_N_name)s", "ck": "ck_%(table_name)s_%(constraint_name)s",
})
utc = sa.DateTime(timezone=True)


def key():
    return sa.Column("id", sa.BigInteger, sa.Identity(), primary_key=True)


def ref(name, table, optional=False):
    return sa.Column(name, sa.BigInteger, sa.ForeignKey(table + ".id"), nullable=optional)


def created():
    return sa.Column("created_at", utc, nullable=False, server_default=sa.func.now())


def volume(name):
    # Predictions can contain fractional bytes. Exclude NaN and infinity.
    return sa.Column(name, sa.Float, nullable=False), sa.CheckConstraint(
        f"{name} >= 0 AND {name} < 'Infinity'::float8", name=name)


institutions = sa.Table("institutions", metadata,
    sa.Column("id", sa.BigInteger, primary_key=True, autoincrement=False),
    sa.Column("display_name", sa.Text), created())

models = sa.Table("model_versions", metadata, key(),
    sa.Column("name", sa.Text, nullable=False), sa.Column("version", sa.Text, nullable=False),
    sa.Column("configuration", JSONB, nullable=False), created(),
    sa.UniqueConstraint("name", "version"))

model_metrics = sa.Table("model_metrics", metadata, key(), ref("model_version_id", "model_versions"),
    sa.Column("split", sa.Text, nullable=False), sa.Column("population", sa.Text, nullable=False),
    sa.Column("metrics", JSONB, nullable=False),
    sa.UniqueConstraint("model_version_id", "split", "population"))

simulations = sa.Table("simulation_sessions", metadata, key(),
    ref("institution_id", "institutions"), sa.Column("starts_at", utc, nullable=False),
    sa.Column("ends_at", utc, nullable=False), sa.Column("settings", JSONB, nullable=False),
    sa.Column("status", sa.Text, nullable=False, server_default="pending"), created(),
    sa.CheckConstraint("ends_at > starts_at", name="period"),
    sa.CheckConstraint("status IN ('pending','running','paused','completed','failed','cancelled')", name="status"),
    sa.UniqueConstraint("id", "institution_id"), sa.Index("ix_session_institution", "institution_id"))

runs = sa.Table("prediction_runs", metadata, key(), ref("institution_id", "institutions"),
    sa.Column("simulation_id", sa.BigInteger), sa.Column("target_time", utc, nullable=False),
    sa.Column("mode", sa.Text, nullable=False), sa.Column("source", sa.Text, nullable=False),
    sa.Column("input_reference", JSONB, nullable=False), created(),
    sa.ForeignKeyConstraint(["simulation_id", "institution_id"],
                            ["simulation_sessions.id", "simulation_sessions.institution_id"]),
    sa.CheckConstraint("mode IN ('manual','automatic','simulation')", name="mode"),
    sa.CheckConstraint("(mode = 'simulation') = (simulation_id IS NOT NULL)", name="simulation"),
    sa.CheckConstraint("source IN ('precomputed','inference')", name="source"),
    sa.Index("ix_run_history", "institution_id", "target_time"),
    sa.UniqueConstraint("simulation_id", "target_time"))

predictions = sa.Table("predictions", metadata, key(), ref("run_id", "prediction_runs"),
    ref("model_version_id", "model_versions"), *volume("predicted_bytes"),
    sa.Column("fallback_reason", sa.Text), sa.UniqueConstraint("run_id", "model_version_id"),
    sa.Index("ix_prediction_model", "model_version_id"))

explanations = sa.Table("prediction_explanations", metadata, key(), ref("prediction_id", "predictions"),
    sa.Column("method", sa.Text, nullable=False), sa.Column("details", JSONB, nullable=False),
    sa.UniqueConstraint("prediction_id", "method"))

allocations = sa.Table("bandwidth_allocations", metadata, key(), ref("prediction_id", "predictions"),
    sa.Column("policy", sa.Text, nullable=False), sa.Column("parameters", JSONB, nullable=False),
    *volume("reserved_bytes"), sa.Index("ix_allocation_prediction", "prediction_id"))

results = sa.Table("simulation_results", metadata, key(), ref("allocation_id", "bandwidth_allocations"),
    sa.Column("actual_bytes", sa.BigInteger, nullable=False),
    sa.CheckConstraint("actual_bytes >= 0", name="actual"), sa.UniqueConstraint("allocation_id"))

evaluations = sa.Table("evaluation_metrics", metadata, key(), ref("simulation_id", "simulation_sessions"),
    sa.Column("strategy", sa.Text, nullable=False), sa.Column("metrics", JSONB, nullable=False),
    sa.UniqueConstraint("simulation_id", "strategy"))
