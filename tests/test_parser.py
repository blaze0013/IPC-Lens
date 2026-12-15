import pytest

from backend import parser
from conftest import FIXTURES


def test_live_runmasks_and_older_capture(raw):
    rows = parser.threads((FIXTURES / "affinity-threads.txt").read_text())[1].threads
    assert [t.allowed_cpus for t in rows[:4]] == [[0], [1], [2], [3]]
    assert rows[-1].allowed_cpus == [0, 1, 2, 3]
    assert parser.threads(raw["threads"])[1].threads[0].allowed_cpus is None


def test_real_inventory(raw):
    system = parser.system(raw["info"])
    assert (system.release, system.cpu, len(system.processors)) == ("8.0.0", "X86_64", 4)
    assert system.free_bytes == 3751 * 2**20
    assert (system.processes, system.threads) == (29, 180)
    processes = parser.threads(raw["threads"])
    assert len(processes[1].threads) == 30
    assert processes[81926].threads[1].name == "py Collection Thread"
    assert processes[1].name == "/proc/boot/procnto-smp-instr"
    unknown = processes[1].threads[13]
    assert (unknown.raw_state, unknown.state, unknown.blocked) == ("???", "UNKNOWN", "")
    assert processes[274457].threads[1].blocked.startswith("(0x")
    channels = parser.channels(raw["channels"])
    assert len(channels) == 45
    channel = next(c for c in channels if c.pid == 81931 and c.chid == 14)
    assert (channel.flags, channel.pulse, channel.send, channel.receive, channel.reply) == ("00001101", 0, 0, 1, 0)
    assert sum(c.chid == 1 for c in channels) > 1


@pytest.mark.parametrize("decoder", [parser.system, parser.threads, parser.channels])
@pytest.mark.parametrize("text", ["", "permission denied"])
def test_unexpected_input(decoder, text):
    with pytest.raises(parser.InvalidCapture):
        decoder(text)


@pytest.mark.parametrize("name", ["threads", "channels"])
def test_partial_malformed_sample_rejected(raw, name):
    with pytest.raises(parser.InvalidCapture):
        getattr(parser, name)(raw[name] + "\n malformed")


def test_new_state_preserved(raw):
    # Synthetic extension of a genuine row, keeping its original field widths.
    row = raw["threads"].splitlines()[1].replace("RUNNING", "FUTURE ")
    rec = parser.threads(raw["threads"].splitlines()[0] + "\n" + row)[1].threads[0]
    assert (rec.state, rec.raw_state, rec.blocked) == ("UNKNOWN", "FUTURE", "")


def test_scheduled_capture_with_wide_live_pids():
    rows = parser.threads((FIXTURES / "demo-scheduled/deadlock/threads.txt").read_text())
    idle = rows[1].threads[0]
    assert (idle.name, idle.priority, idle.policy) == ("idle_cpu_0", 0, "FIFO")
    a = next(t for p in rows.values() for t in p.threads if t.name == "lens-A")
    b = rows[int(a.blocked)].threads[0]
    assert len(str(a.pid)) > 8
    assert (a.state, b.name, b.state) == ("REPLY", "lens-B", "REPLY")
    assert a.priority is not None and a.policy == "RR"


def test_header_only_channel_row_cannot_inherit_a_stale_pid(raw):
    bad = raw["channels"].splitlines()[:1] + ["   88     (Zombie)", "\t\t00000001: flags 00000000 PulseQ 0 SendQ 0 ReceiveQ 0 ReplyQ 0 Type -"]
    with pytest.raises(parser.InvalidCapture):
        parser.channels("\n".join(bad))
