"""Synthetic graph cases. The native workload regression at the end uses genuine captures."""
from datetime import UTC, datetime, timedelta
import json

import pytest

from backend.analysis import Detector, wait_graph
from backend.models import Process, Thread
from conftest import FIXTURES, read_capture

NOW = datetime(2026, 12, 13, tzinfo=UTC)


def synthetic(rows):
    processes = {}
    for pid, tid, state, blocked in rows:
        process = processes.setdefault(pid, Process(pid=pid, name=str(pid)))
        process.threads.append(Thread(pid=pid, tid=tid, name=str(tid), state=state, raw_state=state, blocked=blocked))
    return wait_graph(processes)


def ring(ids):
    return [(pid, 1, "SEND", str(ids[(i+1) % len(ids)])) for i, pid in enumerate(ids)]


@pytest.mark.parametrize("rows,count", [([], 0), ([(1, 1, "RECEIVE", "1")], 0),
                                         (ring([1]), 1), (ring([1, 2]), 1), (ring([1, 2, 3]), 1),
                                         (ring([1, 2]) + ring([3, 4, 5]) + [(6, 1, "READY", "1")], 2)])
def test_components(rows, count):
    assert len(Detector(1).analyze(synthetic(rows), NOW)) == count


def test_resource_and_residual_values():
    rows = [(i+1, 1, state, "1") for i, state in enumerate(
        ["RUNNING", "READY", "MUTEX", "CONDVAR", "SEM", "RECEIVE", "NANOSLEEP", "UNKNOWN"])]
    assert synthetic(rows) == []


def test_unresolved_and_missing_pid():
    waits = synthetic([(1, 1, "SEND", "bogus"), (2, 3, "REPLY", "999")])
    assert [(w.target, w.evidence) for w in waits] == [(None, "unresolved"), (999, "unresolved")]
    assert not Detector(1).analyze(waits, NOW)


def test_parallel_threads_are_not_a_proven_deadlock():
    waits = synthetic(ring([1, 2]) + [(1, 2, "REPLY", "2"), (1, 3, "READY", "2")])
    cycle, = Detector(1).analyze(waits, NOW)
    assert len(cycle.evidence) == 3
    assert cycle.confidence == "potential process cycle"
    assert next(w for w in waits if w.target == 1).inferred_tid is None


def test_persistence_and_discontinuities():
    detector = Detector(2)
    waits = synthetic(ring([4, 6, 5]))
    first, = detector.analyze(waits, NOW)
    assert not first.persistent
    last, = detector.analyze(waits, NOW+timedelta(seconds=2))
    assert last.chain == [4, 6, 5, 4]
    assert last.first == NOW and last.persistent and last.samples == 2
    detector.analyze([], NOW)
    restarted, = detector.analyze(waits, NOW)
    assert restarted.samples == 1


def test_genuine_native_normal_deadlock_and_recovery(monitor, monkeypatch):
    folder = FIXTURES / "demo"
    a,b,c = json.loads((folder/"runs.json").read_text())[0]["pids_ABC"]
    for phase in ("normal", "deadlock", "deadlock", "recovery"):
        data = read_capture(folder / phase)
        monkeypatch.setattr(monitor.collector, "collect", lambda: data)
        monitor.poll()
        s = monitor.snapshot
        if phase == "normal":
            assert {(w.source,w.target) for w in s.waits} >= {(a,b),(b,c)}
            assert not s.cycles
        if phase == "deadlock":
            cycle, = s.cycles
            assert cycle.confidence == "single-thread circular wait"
            assert cycle.chain == [a,b,c,a]
            assert {(w.source,w.tid,w.state,w.target,w.inferred_tid) for w in cycle.evidence} == {
                (a,1,"REPLY",b,1),(b,1,"REPLY",c,1),(c,1,"SEND",a,1)}
            assert cycle.persistent == (s.sequence == 3)
        if phase == "recovery":
            assert not s.cycles and not {a,b,c}.intersection(p.pid for p in s.processes)
