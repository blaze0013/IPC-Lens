from datetime import UTC, datetime
from threading import Event, Lock, Thread
from time import monotonic

from . import parser
from .analysis import Detector, wait_graph
from .collector import Collector, TargetError
from .models import Snapshot, Status, View


class Monitor:
    def __init__(self, settings):
        self.settings = settings
        self.collector = Collector(settings)
        self.detector = Detector(settings.threshold)
        self.snapshot = None
        self.last_invalid_raw = None
        self.state = "connecting"
        self.error = None
        self.lock = Lock()
        self.stop = Event()
        self.worker = Thread(target=self.loop, name="qnx-poll", daemon=True)

    def poll(self):
        start = datetime.now(UTC)
        before = monotonic()
        try:
            raw = self.collector.collect()
            system = parser.system(raw["info"])
            processes = parser.threads(raw["threads"])
            channels = parser.channels(raw["channels"])
            for channel in channels:
                if channel.pid in processes:
                    processes[channel.pid].channels.append(channel)
            waits = wait_graph(processes)
            end = datetime.now(UTC)
            cycles = self.detector.analyze(waits, end)
            for cycle in cycles:
                for pid in cycle.members:
                    processes[pid].in_cycle = cycle.persistent
            snapshot = Snapshot(sequence=self.snapshot.sequence + 1 if self.snapshot else 1,
                                started=start, finished=end, duration_ms=round(1000 * (monotonic() - before)),
                                system=system, processes=list(processes.values()), hostname=raw["hostname"],
                                channels=channels, waits=waits, cycles=cycles, raw=raw)
            with self.lock:
                self.snapshot, self.state, self.error = snapshot, "connected", None
        except (TargetError, parser.InvalidCapture) as exc:
            if isinstance(exc, parser.InvalidCapture):
                self.last_invalid_raw = raw
            self.collector.close()
            self.detector.previous.clear()
            with self.lock:
                self.state = exc.state if isinstance(exc, TargetError) else "invalid_data"
                self.error = str(exc)

    def loop(self):
        delay = self.settings.poll_ms / 1000
        failures = 0
        try:
            while not self.stop.is_set():
                start = monotonic()
                self.poll()
                failures = 0 if self.state == "connected" else min(failures + 1, 5)
                interval = max(delay, min(30, 2 ** failures)) if failures else delay
                self.stop.wait(max(0.05, interval - (monotonic() - start)))
        finally:
            self.collector.close()

    def view(self):
        with self.lock:
            snap = self.snapshot
            age = max(0, (datetime.now(UTC) - snap.finished).total_seconds()) if snap else None
            stale = bool(snap and (self.state != "connected" or age > 2 * self.settings.poll_ms / 1000 + snap.duration_ms / 1000))
            return View(snapshot=snap, status=Status(state=self.state, error=self.error, stale=stale,
                        target=f"{self.settings.host}:{self.settings.port}", age_s=age,
                        poll_ms=self.settings.poll_ms, sequence=snap.sequence if snap else 0,
                        duration_ms=snap.duration_ms if snap else None, last_success=snap.finished if snap else None))
