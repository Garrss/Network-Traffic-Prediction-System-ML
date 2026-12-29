import pytest
from sqlalchemy.pool import NullPool

from app.config import Settings, load_settings
from app.database import build_engine

DIRECT = "postgresql://owner:example@ep-test.region.aws.neon.tech/cesnet?sslmode=require"
POOL = DIRECT.replace("owner", "cesnet_app").replace("ep-test.", "ep-test-pooler.")


def profile(pool=POOL, direct=DIRECT):
    return Settings(_env_file=None, env="neon", database_url=pool, database_direct_url=direct)


def test_neon_driver_and_roles():
    app = build_engine(profile())
    migration = build_engine(profile(), direct=True)
    assert app.url.drivername == "postgresql+psycopg"
    assert app.url.username == "cesnet_app"
    assert migration.url.username == "owner"
    assert isinstance(migration.pool, NullPool)
    assert app.pool.size() == 3
    assert app.url.query["sslmode"] == "require"
    assert "example" not in repr(profile())


@pytest.mark.parametrize("pool", [None, DIRECT, POOL.replace("cesnet_app", "owner"), POOL.replace("require", "disable"),
                                 POOL.replace("ep-test", "ep-other"), POOL + "&host=localhost",
                                 POOL.replace("cesnet?", "another?")])
def test_reject_unsafe_or_mismatched_pool(pool):
    with pytest.raises(ValueError):
        build_engine(profile(pool))


@pytest.mark.parametrize("url", [None, POOL])
def test_direct_required_for_migrations(url):
    with pytest.raises(ValueError):
        build_engine(profile(direct=url), direct=True)


def test_environment_selection(monkeypatch):
    monkeypatch.delenv("CESNET_ENV", raising=False)
    assert load_settings().env == "local"
    monkeypatch.setenv("CESNET_ENV", "typo")
    with pytest.raises(ValueError):
        load_settings()
    monkeypatch.setenv("CESNET_ENV", "neon")
    monkeypatch.setenv("CESNET_DATABASE_URL", POOL)
    monkeypatch.setenv("CESNET_DATABASE_DIRECT_URL", DIRECT)
    assert build_engine(load_settings()).url.username == "cesnet_app"
