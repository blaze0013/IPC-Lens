from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class Thread(BaseModel):
    pid: int
    tid: int
    name: str
    state: str
    raw_state: str
    blocked: str
    priority: int | None = None
    policy: str | None = None
    allowed_cpus: list[int] | None = None


class Channel(BaseModel):
    pid: int
    chid: int
    flags: str
    pulse: int
    send: int
    receive: int
    reply: int


class Process(BaseModel):
    pid: int
    name: str
    threads: list[Thread] = Field(default_factory=list)
    channels: list[Channel] = Field(default_factory=list)
    states: dict[str, int] = Field(default_factory=dict)
    waits: int = 0
    in_cycle: bool = False


class System(BaseModel):
    cpu: str
    release: str
    processors: list[str]
    processes: int
    threads: int
    free_bytes: int | None = None
    total_bytes: int | None = None


class Wait(BaseModel):
    source: int
    tid: int
    state: str
    blocked: str
    target: int | None
    inferred_tid: int | None
    evidence: Literal["observed PID", "unresolved"]
    in_cycle: bool = False


class Cycle(BaseModel):
    members: list[int]
    chain: list[int]
    evidence: list[Wait]
    confidence: Literal["potential process cycle", "single-thread circular wait"]
    first: datetime
    last: datetime
    samples: int
    persistent: bool


class Snapshot(BaseModel):
    sequence: int
    started: datetime
    finished: datetime
    duration_ms: int
    hostname: str
    system: System
    processes: list[Process]
    channels: list[Channel]
    waits: list[Wait]
    cycles: list[Cycle]
    raw: dict[str, str]


class Status(BaseModel):
    state: str
    target: str
    error: str | None
    age_s: float | None
    stale: bool
    poll_ms: int
    last_success: datetime | None
    sequence: int
    duration_ms: int | None


class View(BaseModel):
    status: Status
    snapshot: Snapshot | None
