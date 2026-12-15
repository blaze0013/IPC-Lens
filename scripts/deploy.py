"""Upload one local build with the SCP sink protocol on the trusted SSH session."""
from uuid import uuid4

from backend.collector import Collector, DEMO
from backend.config import ROOT, Settings


def ack(stream):
    if stream.read(1) != b"\0":
        raise RuntimeError("QNX scp rejected the upload. Check the guest directory and available space.")


def deploy():
    binary = (ROOT / "qnx-demo/bin/lens-demo").read_bytes()
    client = Collector(Settings.load())
    temporary = ".upload-" + uuid4().hex
    try:
        client.run('umask 077 && mkdir -p "$HOME/ipc-lens"')
        state = client.run(DEMO["status"]).split()[0]
        if state not in {"undeployed", "stopped"}:
            raise RuntimeError("Reset the active demo before replacing its executable.")
        with client.connect().get_transport().open_session(timeout=10) as ch:
            ch.settimeout(10)
            ch.exec_command('scp -t "$HOME/ipc-lens"')
            with ch.makefile("rb") as stream:
                ack(stream)
                ch.sendall(f"C0700 {len(binary)} {temporary}\n".encode())
                ack(stream)
                ch.sendall(binary)
                ch.sendall(b"\0")
                ack(stream)
                ch.shutdown_write()
                if ch.recv_exit_status() != 0:
                    raise RuntimeError("Remote scp failed")
        client.run(f'cd "$HOME/ipc-lens" && chmod 700 {temporary} && mv {temporary} lens-demo')
        print("Deployed via SCP. Controller status:", client.run(DEMO["status"]).strip())
    finally:
        client.close()


if __name__ == "__main__":
    deploy()
