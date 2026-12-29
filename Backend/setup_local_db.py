"""Create an isolated, local-only PostgreSQL cluster once. Run from Backend."""
import os
from pathlib import Path
import secrets
import subprocess

import psycopg
from psycopg import sql
from dotenv import dotenv_values

base = Path(__file__).resolve().parent
local = base / ".local"
data = local / "pgdata"
env = base / ".env"
if data.exists() or "CESNET_DATABASE_URL" in dotenv_values(env) or os.getenv("CESNET_DATABASE_URL"):
    raise SystemExit("Existing database configuration detected. No changes made.")
local.mkdir(exist_ok=True)
admin_file = local / "admin-password"
with admin_file.open("x", encoding="ascii") as out:
    out.write(secrets.token_hex(32))

subprocess.run(["initdb", "-D", data, "-U", "cesnet_admin", "--pwfile", admin_file,
                "-A", "scram-sha-256", "-E", "UTF8", "--locale=C"], check=True)
with (data / "postgresql.conf").open("a", encoding="ascii") as out:
    out.write("\nlisten_addresses = '127.0.0.1'\nport = 55432\ntimezone = 'UTC'\n")
subprocess.run(["pg_ctl", "-D", data, "-l", local / "postgres.log", "-w", "start"], check=True)
password = secrets.token_hex(32)
with psycopg.connect(host="127.0.0.1", port=55432, dbname="postgres", user="cesnet_admin",
                     password=admin_file.read_text(), autocommit=True) as conn:
    conn.execute(sql.SQL("CREATE ROLE cesnet_app LOGIN PASSWORD {}").format(sql.Literal(password)))
    conn.execute("CREATE DATABASE cesnet OWNER cesnet_app")
with env.open("a", encoding="utf-8") as out:
    out.write(f"\nCESNET_DATABASE_URL=postgresql+psycopg://cesnet_app:{password}@127.0.0.1:55432/cesnet\n")
