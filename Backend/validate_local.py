"""Run from Backend with the ML environment and local PostgreSQL available."""
import json
import os
import shutil
import socket
import subprocess
import sys
import threading
import time
from urllib.request import urlopen
from uuid import uuid4

import uvicorn
from sqlalchemy.orm import Session

from app import models
from app.config import BACKEND, load_settings
from app.database import get_session
from app.main import create_app
from app.sync_models import register


def browser_checks(app, frontend):
    # Keep readiness on the application's engine, and all schedules inside a rollback.
    with app.state.engine.connect() as conn, socket.socket() as sock:
        transaction = conn.begin()
        schema = "validation_" + uuid4().hex
        conn.exec_driver_sql("CREATE SCHEMA " + schema)
        conn.exec_driver_sql("SET LOCAL search_path = " + schema)
        models.metadata.create_all(conn)
        conn.execute(models.institutions.insert().values(id=241))
        register(conn, app.state.settings.artifact_root)

        def isolated_session():
            with Session(bind=conn, join_transaction_mode="create_savepoint") as session:
                yield session

        app.dependency_overrides[get_session] = isolated_session
        @app.get("/_validation", include_in_schema=False)
        def validation_context():
            return {"schema": schema}

        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
        # Disable the worker so no user schedule can be picked up by this process.
        server = uvicorn.Server(uvicorn.Config(app, lifespan="off", log_level="warning"))
        thread = threading.Thread(target=server.run, kwargs={"sockets": [sock]})
        thread.start()
        try:
            for _ in range(100):
                if server.started:
                    break
                if not thread.is_alive():
                    raise RuntimeError("Validation server stopped")
                time.sleep(.1)
            else:
                raise TimeoutError("Validation server did not start")
            with urlopen(f"http://127.0.0.1:{port}/api/v1/system/readiness", timeout=30) as response:
                readiness = json.load(response)
                if readiness["status"] != "ready" or not readiness["checks"].get("database"):
                    raise RuntimeError("Local prerequisites unavailable")
                print("Ready:", readiness["checks"], flush=True)
            subprocess.run(["node", "scripts/e2e.mjs", "--isolated", str(port), schema],
                           cwd=frontend, check=True, timeout=240)
        finally:
            server.should_exit = True
            thread.join()
            app.dependency_overrides.clear()
            transaction.rollback()


def main():
    os.environ["CESNET_ENV"] = "local"
    settings = load_settings()
    app = create_app(settings)
    engine = app.state.engine
    if settings.env != "local" or engine is None or engine.url.host not in {"127.0.0.1", "localhost", "::1"}:
        raise RuntimeError("Validation requires local PostgreSQL")
    frontend = BACKEND.parent / "Frontend"
    npm = shutil.which("npm.cmd" if os.name == "nt" else "npm")
    if not npm:
        raise RuntimeError("npm unavailable")
    try:
        subprocess.run([sys.executable, "-m", "alembic", "check"], cwd=BACKEND, check=True)
        subprocess.run([sys.executable, "-m", "pytest", "-q", "-p", "no:cacheprovider", "-rs"],
                       cwd=BACKEND, check=True)
        for task in ("typecheck", "test", "build"):
            subprocess.run([npm, "run", task], cwd=frontend, check=True,
                           env={**os.environ, "VITE_API_BASE_URL": "/api/v1"})
        browser_checks(app, frontend)
    finally:
        engine.dispose()


if __name__ == "__main__":
    main()
