"""Exercise the actual guest, retaining raw evidence from the first repetition."""
import argparse
import json
import time
from datetime import UTC, datetime
from pathlib import Path

from backend.collector import COMMANDS, DEMO
from backend.config import ROOT, Settings
from backend.service import Monitor


def capture(snapshot, directory):
    directory.mkdir(parents=True, exist_ok=False)
    for name, output in snapshot.raw.items():
        (directory / (name + ".txt")).write_text(output, encoding="utf-8")
    metadata = {"started": snapshot.started.isoformat(), "finished": snapshot.finished.isoformat(),
                "sequence": snapshot.sequence, "duration_ms": snapshot.duration_ms,
                "commands": {**COMMANDS, "hostname": "uname -n"}}
    (directory / "timing.json").write_text(json.dumps(metadata, indent=2), encoding="utf-8")


def verify(repetitions, destination):
    monitor = Monitor(Settings.load())
    remote = monitor.collector
    if remote.run(DEMO["status"]).strip() != "stopped":
        raise RuntimeError("Verification requires a deployed, stopped demo.")
    results = []

    def sample():
        for attempt in range(3):
            monitor.poll()
            if not monitor.error:
                return monitor.snapshot
            if monitor.state != "invalid_data":
                raise RuntimeError(monitor.error)
            invalid = destination / datetime.now(UTC).strftime("invalid-%H%M%S%f")
            invalid.mkdir(parents=True)
            for key, value in monitor.last_invalid_raw.items():
                (invalid / (key + ".txt")).write_text(value, encoding="utf-8")
            print(f"Rejected sample ({attempt + 1}/3): {monitor.error}", flush=True)
        raise RuntimeError(monitor.error)

    try:
        for index in range(repetitions):
            try:
                state, *ids = remote.run(DEMO["start"]).split()
                pids = list(map(int, ids))
                assert state == "normal" and len(set(pids)) == 3, "Workers failed to start"
                for _ in range(8):
                    normal = sample()
                    observed = {(w.source, w.target) for w in normal.waits}
                    if (pids[0], pids[1]) in observed and (pids[1], pids[2]) in observed:
                        break
                else:
                    raise RuntimeError("Normal exchange was not observed")
                assert not any(set(c.members) & set(pids) for c in normal.cycles)
                if index == 0:
                    capture(normal, destination / "normal")
                remote.run(DEMO["trigger"])
                for _ in range(monitor.settings.threshold + 1):
                    dead = sample()
                    cycles = [c for c in dead.cycles if c.persistent and set(c.members) == set(pids)]
                    if cycles:
                        break
                    time.sleep(monitor.settings.poll_ms / 1000)
                assert cycles and cycles[0].confidence == "single-thread circular wait", "Missing persistent cycle"
                expected = {(pids[i], pids[(i+1) % 3]) for i in range(3)}
                assert {(w.source, w.target) for w in cycles[0].evidence} == expected
                if index == 0:
                    capture(dead, destination / "deadlock")
            finally:
                remote.run(DEMO["reset"])
            recovery = sample()
            assert not set(pids).intersection(p.pid for p in recovery.processes), "Workers survived reset"
            assert not any(set(c.members) & set(pids) for c in recovery.cycles)
            if index == 0:
                capture(recovery, destination / "recovery")
            results.append({"pids_ABC": pids, "waits": [w.model_dump() for w in cycles[0].evidence],
                            "samples": cycles[0].samples, "recovered": recovery.finished.isoformat()})
            (destination / "runs.json").write_text(json.dumps(results, indent=2), encoding="utf-8")
            print(f"Run {index+1}/{repetitions}: normal, persistent circular wait, recovery verified", flush=True)
    finally:
        remote.close()


if __name__ == "__main__":
    args = argparse.ArgumentParser()
    args.add_argument("--runs", type=int, default=10, choices=range(1, 101), metavar="1..100")
    args.add_argument("--output", type=Path)
    parsed = args.parse_args()
    folder = parsed.output or ROOT / "tests/fixtures" / datetime.now(UTC).strftime("live-%Y%m%dT%H%M%SZ")
    if folder.exists():
        raise SystemExit("Output folder already exists. Choose a fresh path.")
    verify(parsed.runs, folder)
