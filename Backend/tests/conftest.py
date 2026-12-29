import pytest
from sqlalchemy.orm import Session

from app.config import load_settings
from app.database import get_session
from app.main import create_app
from app.traffic import CACHE


@pytest.fixture
def database():
    settings = load_settings()
    if not settings.database_url or not CACHE.exists():
        pytest.skip("Configured PostgreSQL and CESNET data required")
    pytest.importorskip("pandas")
    app = create_app(settings)
    engine = app.state.engine
    try:
        with engine.connect() as conn:
            tx = conn.begin()

            def testing_session():
                with Session(bind=conn, join_transaction_mode="create_savepoint") as session:
                    yield session

            app.dependency_overrides[get_session] = testing_session
            try:
                yield app, conn
            finally:
                tx.rollback()
    finally:
        engine.dispose()
