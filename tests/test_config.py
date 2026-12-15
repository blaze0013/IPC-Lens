import pytest

from backend import config


@pytest.mark.parametrize(("setting", "override", "expected"), [
    ("QNX_HOST", "C:/sdk/host/win64/x86_64", "guest.local"),
    ("QNX_HOST", r"C:\sdk\host\win64", "guest.local"),
    ("QNX_HOST", "other.local", "other.local"),
    ("IPC_LENS_TARGET_HOST", "::1", "::1"),
])
def test_guest_address_in_sdk_shell(tmp_path, monkeypatch, setting, override, expected):
    monkeypatch.setattr(config, "ROOT", tmp_path)
    monkeypatch.delenv("IPC_LENS_TARGET_HOST", raising=False)
    monkeypatch.setenv("QNX_HOST", "/sdk/host")
    monkeypatch.setenv(setting, override)
    (tmp_path / ".env").write_text("QNX_HOST=guest.local\n")
    assert config.Settings.load().host == expected
