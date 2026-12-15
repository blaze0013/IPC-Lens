import socket
import time
from contextlib import contextmanager
from threading import Timer

import paramiko

from .config import Settings

COMMANDS = {
    "info": "LC_ALL=C sudo -n pidin info",
    "threads": "LC_ALL=C sudo -n pidin -F '%a %b %28n %h %p %J %B %i'",
    "channels": "LC_ALL=C sudo -n pidin channels",
}
DEMO = {action: f'if test -x "$HOME/ipc-lens/lens-demo"; then cd "$HOME/ipc-lens" && ./lens-demo {action}; else echo undeployed; fi'
        for action in ("start", "trigger", "reset", "status")}


class TargetError(Exception):
    def __init__(self, state: str, message: str):
        super().__init__(message)
        self.state = state


class StrictTrust(paramiko.RejectPolicy):
    def missing_host_key(self, client, hostname, key):
        raise TargetError("host_key_error", "Target key is absent from your SSH known_hosts file.")


@contextmanager
def classify_errors():
    try:
        yield
    except paramiko.BadHostKeyException as exc:
        raise TargetError("host_key_error", "Target host key differs from known_hosts.") from exc
    except paramiko.AuthenticationException as exc:
        raise TargetError("authentication_error", "SSH authentication failed. Check the configured password or key.") from exc
    except (TimeoutError, socket.timeout) as exc:
        raise TargetError("timeout", "Target connection or command timed out.") from exc
    except (paramiko.SSHException, OSError, EOFError) as exc:
        if "authentication methods" in str(exc).lower():
            raise TargetError("authentication_error", "Configure QNX_PASSWORD or QNX_KEY_PATH in .env.") from exc
        raise TargetError("offline", f"SSH connection unavailable ({type(exc).__name__}).") from exc


class Collector:
    def __init__(self, settings: Settings):
        self.settings = settings
        self.client = None

    def close(self):
        if self.client:
            self.client.close()
            self.client = None

    def connect(self):
        if self.client and self.client.get_transport() and self.client.get_transport().is_active():
            return self.client
        self.close()
        s = self.settings
        client = paramiko.SSHClient()
        try:
            client.load_system_host_keys()
            client.set_missing_host_key_policy(StrictTrust())
            with classify_errors():
                client.connect(s.host, port=s.port, username=s.username,
                               password=s.password.get_secret_value() if s.password else None,
                               key_filename=s.key_path, timeout=s.timeout, auth_timeout=s.timeout,
                               banner_timeout=s.timeout, channel_timeout=s.timeout)
        except Exception:
            client.close()
            raise
        self.client = client
        return client

    def run(self, command: str) -> str:
        timeout = self.settings.timeout
        with classify_errors():
            transport = self.connect().get_transport()
            with transport.open_session(timeout=timeout) as channel:
                deadline = time.monotonic() + timeout
                timer = Timer(timeout, channel.close)
                timer.daemon = True
                timer.start()
                output, errors = bytearray(), bytearray()
                try:
                    channel.exec_command(command)
                    while time.monotonic() < deadline:
                        if channel.recv_ready():
                            output.extend(channel.recv(65536))
                        if channel.recv_stderr_ready():
                            errors.extend(channel.recv_stderr(8192))
                        if len(output) + len(errors) > 16 * 1024 * 1024:
                            raise TargetError("command_error", "Target command exceeded the capture size limit.")
                        if channel.exit_status_ready() and not channel.recv_ready() and not channel.recv_stderr_ready():
                            code = channel.recv_exit_status()
                            if code != 0:
                                detail = errors.decode(errors="replace").strip()[:250]
                                raise TargetError("command_error", f"Target command exited {code}. {detail}")
                            return output.decode("utf-8", errors="replace")
                        time.sleep(0.01)
                finally:
                    timer.cancel()
                    if time.monotonic() >= deadline:
                        raise TargetError("timeout", "Remote command exceeded its deadline.")
        raise TargetError("timeout", "Remote command exceeded its deadline.")

    def collect(self) -> dict[str, str]:
        data = {key: self.run(cmd) for key, cmd in COMMANDS.items()}
        data["hostname"] = self.run("uname -n").strip()
        return data
