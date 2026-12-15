from pathlib import Path

import pytest

from backend.config import Settings
from backend.service import Monitor

FIXTURES = Path(__file__).parent / "fixtures"


def read_capture(path):
    data = {key: (path / (key + ".txt")).read_text() for key in ("info", "threads", "channels")}
    data["hostname"] = (path / "hostname.txt").read_text().strip() if (path / "hostname.txt").exists() else ""
    return data


@pytest.fixture
def raw():
    return read_capture(FIXTURES)


@pytest.fixture
def monitor(raw, monkeypatch):
    service = Monitor(Settings())
    monkeypatch.setattr(service.collector, "collect", lambda: raw.copy())
    return service
