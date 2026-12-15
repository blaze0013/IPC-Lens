from contextlib import asynccontextmanager
from enum import Enum
from threading import Lock

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from starlette.middleware.trustedhost import TrustedHostMiddleware

from .collector import Collector, DEMO, TargetError
from .config import ROOT, Settings
from .models import Channel, Cycle, Process, Status, System, Thread, View, Wait
from .service import Monitor


class Action(str, Enum):
    start = "start"
    trigger = "trigger"
    reset = "reset"


class DemoState(BaseModel):
    state: str
    pids: list[int]


def make_app(monitor=None, *, polling=True):
    settings = monitor.settings if monitor else Settings.load()
    monitor = monitor or Monitor(settings)
    operation = Lock()

    @asynccontextmanager
    async def lifespan(app):
        if polling:
            monitor.worker.start()
        yield
        if polling:
            monitor.stop.set()
            monitor.worker.join(timeout=settings.timeout + 1)

    app = FastAPI(title="IPC-Lens", lifespan=lifespan)
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1", "[::1]", "testserver", settings.app_host])
    app.mount("/static", StaticFiles(directory=ROOT / "frontend"), name="static")

    @app.get("/")
    def home():
        return FileResponse(ROOT / "frontend" / "index.html")

    @app.get("/api/health")
    def health():
        return {"service": "IPC-Lens", "status": "ok"}

    @app.get("/api/snapshot")
    def snapshot() -> View:
        return monitor.view()

    @app.get("/api/target/status")
    def status() -> Status:
        return monitor.view().status

    def current():
        view = monitor.view()
        if view.snapshot is None:
            raise HTTPException(503, view.status.error or "Awaiting the first sample")
        return view.snapshot

    @app.get("/api/processes")
    def processes() -> list[Process]:
        return current().processes

    @app.get("/api/processes/{pid}")
    def process(pid: int) -> Process:
        for item in processes():
            if item.pid == pid:
                return item
        raise HTTPException(404, "PID absent from sampled threads")

    @app.get("/api/processes/{pid}/threads")
    def threads(pid: int) -> list[Thread]:
        return process(pid).threads

    @app.get("/api/system")
    def system() -> System:
        return current().system

    @app.get("/api/channels")
    def channels() -> list[Channel]:
        return current().channels

    @app.get("/api/graph")
    def graph() -> dict[str, list[Process] | list[Wait]]:
        snap = current()
        return {"nodes": snap.processes, "edges": snap.waits}

    @app.get("/api/deadlocks")
    def deadlocks() -> list[Cycle]:
        return current().cycles

    def demo(action):
        if not operation.acquire(blocking=False):
            raise HTTPException(409, "Another demo operation is running")
        collector = Collector(settings)
        try:
            result = collector.run(DEMO[action]).strip().split()
            if not result or result[0] not in {"undeployed", "stopped", "normal", "triggered"}:
                raise HTTPException(502, "Unexpected controller response")
            if result[0] == "undeployed" and action != "status":
                raise HTTPException(409, "Deploy the native workload first")
            return DemoState(state=result[0], pids=[int(x) for x in result[1:]])
        except TargetError as exc:
            raise HTTPException(503, str(exc)) from exc
        finally:
            collector.close()
            operation.release()

    @app.get("/api/demo/status")
    def demo_status() -> DemoState:
        return demo("status")

    @app.post("/api/demo/{action}")
    def demo_action(action: Action, request: Request) -> DemoState:
        if request.headers.get("x-ipc-lens") != "dashboard":
            raise HTTPException(403, "Missing local control header")
        return demo(action.value)

    return app


app = make_app()
