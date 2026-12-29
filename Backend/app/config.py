import os
from pathlib import Path
from typing import Literal

from pydantic import AnyHttpUrl, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND = Path(__file__).resolve().parents[1]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="CESNET_", env_file=BACKEND / ".env", env_file_encoding="utf-8-sig",
        dotenv_filtering="match_prefix", hide_input_in_errors=True
    )

    env: Literal["local", "neon"] = "local"
    database_direct_url: SecretStr | None = None
    database_url: SecretStr | None = None
    artifact_root: Path = BACKEND.parent
    cors_origins: list[AnyHttpUrl] = ["http://localhost:5173", "http://127.0.0.1:5173"]
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR"] = "INFO"

    @field_validator("artifact_root")
    @classmethod
    def absolute_root(cls, value: Path) -> Path:
        if not value.is_absolute():
            raise ValueError("Use an absolute research project path")
        return value

    @field_validator("cors_origins")
    @classmethod
    def origins_only(cls, values: list[AnyHttpUrl]) -> list[AnyHttpUrl]:
        for url in values:
            if (url.path != "/" or url.query is not None or url.fragment is not None
                    or url.username or url.password or "*" in url.host):
                raise ValueError("Each origin must contain only scheme, host and optional port")
        return values


def load_settings() -> Settings:
    """Select exactly one profile. Never fall back to a local URL in Neon mode."""
    profile = os.getenv("CESNET_ENV", "local")
    if profile not in ("local", "neon"):
        raise ValueError("CESNET_ENV must be local or neon")
    filename = ".env.neon" if profile == "neon" else ".env"
    return Settings(_env_file=BACKEND / filename, env=profile)
