"""Durable automatic prediction schedules."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table("automatic_schedules",
        sa.Column("id", sa.BigInteger, sa.Identity(), primary_key=True),
        sa.Column("institution_id", sa.BigInteger, sa.ForeignKey("institutions.id"), nullable=False),
        sa.Column("starts_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("hours", sa.Integer, nullable=False),
        sa.Column("interval_seconds", sa.Integer, nullable=False),
        sa.Column("elapsed", sa.Integer, nullable=False, server_default="0"),
        sa.Column("revision", sa.Integer, nullable=False, server_default="0"),
        sa.Column("status", sa.Text, nullable=False),
        sa.Column("next_run_at", sa.DateTime(timezone=True)),
        sa.Column("settings", JSONB, nullable=False),
        sa.Column("skipped", JSONB, nullable=False, server_default="[]"),
        sa.Column("error", sa.Text),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint("hours IN (1,24,48,72) AND elapsed BETWEEN 0 AND hours", name="progress"),
        sa.CheckConstraint("interval_seconds BETWEEN 5 AND 3600", name="interval"),
        sa.CheckConstraint("status IN ('running','paused','completed','failed','cancelled')", name="status"),
        sa.CheckConstraint("(status = 'running') = (next_run_at IS NOT NULL)", name="timer"),
        sa.UniqueConstraint("id", "institution_id"))
    op.create_index("ix_automatic_due", "automatic_schedules", ["next_run_at"])
    op.add_column("prediction_runs", sa.Column("schedule_id", sa.BigInteger))
    op.create_foreign_key("fk_prediction_runs_schedule_id", "prediction_runs", "automatic_schedules",
                          ["schedule_id", "institution_id"], ["id", "institution_id"])
    op.create_unique_constraint("uq_prediction_runs_schedule_id_target_time", "prediction_runs",
                                ["schedule_id", "target_time"])
    op.create_check_constraint("scheduled", "prediction_runs", "schedule_id IS NULL OR mode = 'automatic'")
    op.execute("""
        DO $$ BEGIN
            IF current_schema() = 'public' AND EXISTS (SELECT FROM pg_roles WHERE rolname='cesnet_app') THEN
                GRANT SELECT, INSERT, UPDATE ON TABLE public.automatic_schedules TO cesnet_app;
                GRANT USAGE ON SEQUENCE public.automatic_schedules_id_seq TO cesnet_app;
            END IF;
        END $$;
    """)


def downgrade():
    op.drop_constraint("scheduled", "prediction_runs", type_="check")
    op.drop_constraint("uq_prediction_runs_schedule_id_target_time", "prediction_runs", type_="unique")
    op.drop_constraint("fk_prediction_runs_schedule_id", "prediction_runs", type_="foreignkey")
    op.drop_column("prediction_runs", "schedule_id")
    op.drop_index("ix_automatic_due", table_name="automatic_schedules")
    op.drop_table("automatic_schedules")
