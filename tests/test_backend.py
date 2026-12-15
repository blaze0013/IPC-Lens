from unittest.mock import MagicMock

from fastapi.testclient import TestClient
import paramiko
import pytest

from backend.collector import Collector, StrictTrust, TargetError
from backend.config import Settings
from backend.main import make_app


@pytest.mark.parametrize("error,state", [(paramiko.AuthenticationException(), "authentication_error"),
                                          (TimeoutError(), "timeout"), (ConnectionRefusedError(), "offline")])
def test_connection_failures(monkeypatch, error, state):
    ssh = MagicMock()
    ssh.connect.side_effect = error
    monkeypatch.setattr(paramiko, "SSHClient", lambda: ssh)
    with pytest.raises(TargetError) as caught:
        Collector(Settings()).connect()
    assert caught.value.state == state
    ssh.load_system_host_keys.assert_called_once()
    assert isinstance(ssh.set_missing_host_key_policy.call_args.args[0], StrictTrust)
    ssh.close.assert_called_once()


def test_unknown_host_key_rejected():
    with pytest.raises(TargetError, match="known_hosts"):
        StrictTrust().missing_host_key(None, "new-host", None)


def test_command_deadline(monkeypatch):
    collector = Collector(Settings(timeout=0.03))
    channel = MagicMock()
    channel.recv_ready.return_value = channel.recv_stderr_ready.return_value = False
    channel.exit_status_ready.return_value = False
    client = MagicMock()
    client.get_transport.return_value.open_session.return_value.__enter__.return_value = channel
    monkeypatch.setattr(collector, "connect", lambda: client)
    with pytest.raises(TargetError) as caught:
        collector.run("uname -n")
    assert caught.value.state == "timeout"


def test_stale_after_failure_and_reconnect(monitor, raw, monkeypatch):
    monitor.poll()
    success = monitor.snapshot
    monkeypatch.setattr(monitor.collector, "collect", lambda: {**raw, "info": "bad output"})
    monitor.poll()
    view = monitor.view()
    assert view.status.stale and view.status.state == "invalid_data"
    assert view.snapshot == success and view.status.last_success == success.finished
    monkeypatch.setattr(monitor.collector, "collect", lambda: raw)
    monitor.poll()
    assert monitor.view().status.sequence == 2 and not monitor.view().status.stale


def test_cached_api_and_controls(monitor, monkeypatch):
    with TestClient(make_app(monitor, polling=False)) as api:
        assert api.get("/api/health").json()["status"] == "ok"
        assert api.get("/").status_code == 200
        assert api.get("/api/snapshot").json()["snapshot"] is None
        assert api.get("/api/system").status_code == 503
        monitor.poll()
        for path in ["system", "target/status", "snapshot", "processes", "processes/1",
                     "processes/1/threads", "channels", "graph", "deadlocks"]:
            assert api.get("/api/"+path).is_success
        assert api.get("/api/processes/999").status_code == 404
        assert api.post("/api/demo/invalid").status_code == 422
        assert api.post("/api/demo/start").status_code == 403
        monkeypatch.setattr(Collector, "run", lambda self, cmd: "undeployed")
        assert api.get("/api/demo/status").json()["state"] == "undeployed"
        assert api.post("/api/demo/start", headers={"X-IPC-Lens":"dashboard"}).status_code == 409


def test_offline_status(monitor, monkeypatch):
    def offline():
        raise TargetError("offline", "Connection refused")
    monkeypatch.setattr(monitor.collector, "collect", offline)
    monitor.poll()
    with TestClient(make_app(monitor, polling=False)) as api:
        view = api.get("/api/snapshot").json()
        assert view["status"]["state"] == "offline" and view["snapshot"] is None
