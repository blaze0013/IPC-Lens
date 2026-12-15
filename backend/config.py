import os
from pathlib import Path

from dotenv import dotenv_values
from pydantic import BaseModel, Field, SecretStr

ROOT = Path(__file__).resolve().parent.parent


class Settings(BaseModel):
    host: str = "127.0.0.1"
    port: int = Field(2222, ge=1, le=65535)
    username: str = "qnxuser"
    password: SecretStr | None = None
    key_path: str | None = None
    timeout: float = Field(10, gt=0, le=120)
    poll_ms: int = Field(2000, ge=200, le=300000)
    threshold: int = Field(2, ge=1)
    app_host: str = "127.0.0.1"
    app_port: int = Field(8000, ge=1, le=65535)

    @classmethod
    def load(cls):
        local = dotenv_values(ROOT / ".env", interpolate=False)
        values = {**local, **os.environ}
        names = dict(port="QNX_PORT", username="QNX_USERNAME",
                     password="QNX_PASSWORD", key_path="QNX_KEY_PATH", timeout="QNX_SSH_TIMEOUT",
                     poll_ms="POLL_INTERVAL_MS", threshold="PERSISTENCE_SAMPLES",
                     app_host="APP_HOST", app_port="APP_PORT")
        fields = {k: values[v] for k, v in names.items() if values.get(v)}
        # Older configurations use QNX_HOST, which an SDP shell sets to a path.
        for host in (values.get("IPC_LENS_TARGET_HOST"), os.getenv("QNX_HOST"), local.get("QNX_HOST")):
            if host and "/" not in host and "\\" not in host:
                fields["host"] = host
                break
        return cls(**fields)
