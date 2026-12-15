"""Decoders for the QNX SDP 8 pidin shorthands used by the collector."""
import re
from collections import Counter

from .models import Channel, Process, System, Thread

STATES = set("RUNNING READY SEND RECEIVE REPLY MUTEX CONDVAR SEM INTR NANOSLEEP SIGWAITINFO SIGSUSPEND DEAD STOPPED JOIN WAITPAGE WAITCTX WAITTHREAD BARRIER MQ_RECEIVE MQ_SEND RWLOCK_READ RWLOCK_WRITE".split())


class InvalidCapture(ValueError):
    pass


def threads(text: str) -> dict[int, Process]:
    lines = text.splitlines()
    columns = lines[0].split() if lines else []
    if columns not in (["pid", "tid", "name", "thread", "name", "STATE", "Blocked"],
                       ["pid", "tid", "name", "thread", "name", "prio", "STATE", "Blocked"]):
        raise InvalidCapture("Unexpected pidin threads header")
    header = lines[0]
    proc, thread, state, blocked = (header.index(s) for s in ("name", "thread name", "STATE", "Blocked"))
    scheduling = header.index("prio") if "prio" in columns else state
    result = {}
    seen = set()
    current = None
    for row in lines[1:]:
        if not row.strip():
            continue
        if re.fullmatch(r"\s*\d+\s+\(Zombie\)\s*", row):
            current = None
            continue
        mask = re.fullmatch(r"\s*(Runmask|Inherit Mask)\s*:\s*(0x[\da-fA-F]+)\s*", row)
        if mask:
            if current is None:
                raise InvalidCapture("Affinity mask without a thread")
            if mask[1] == "Runmask":
                bits = int(mask[2], 16)
                current.allowed_cpus = [cpu for cpu in range(bits.bit_length()) if bits & (1 << cpu)]
            continue
        identity = re.match(r"^\s*(\d+)\s+(\d+) ", row)
        if not identity:
            raise InvalidCapture("Malformed pidin thread identity")
        # Numeric fields can expand beyond the header width on long-running guests.
        offset = identity.end() - proc
        name = row[proc+offset:thread+offset].strip()
        raw = row[state+offset:blocked+offset].strip()
        if not name or not re.fullmatch(r"[A-Z_0-9?]+", raw):
            raise InvalidCapture("Malformed pidin thread row")
        pid, tid = map(int, identity.groups())
        if (pid, tid) in seen:
            raise InvalidCapture("Duplicate PID/TID in thread listing")
        seen.add((pid, tid))
        process = result.setdefault(pid, Process(pid=pid, name=name))
        priority = re.fullmatch(r"(\d+)([a-z]?)", row[scheduling+offset:state+offset].strip())
        policies = {"f": "FIFO", "r": "RR", "o": "OTHER", "s": "SPORADIC"}
        current = Thread(
            pid=pid, tid=tid, name=row[thread+offset:scheduling+offset].strip(),
            priority=int(priority[1]) if priority else None,
            policy=policies.get(priority[2]) if priority else None,
            state=raw if raw in STATES else "UNKNOWN",
            raw_state=raw, blocked=row[blocked+offset:].strip(),
        )
        process.threads.append(current)
    if not result:
        raise InvalidCapture("Empty thread inventory")
    for process in result.values():
        process.states = dict(Counter(t.state for t in process.threads))
    return result


CHANNEL = re.compile(r"\s*([\da-f]+): flags ([\da-f]+) PulseQ (\d+) SendQ (\d+) ReceiveQ (\d+) ReplyQ (\d+)(?: Type .*)?\s*", re.I)


def channels(text: str) -> list[Channel]:
    lines = text.splitlines()
    if not lines or lines[0].split() != ["pid", "tid", "name"]:
        raise InvalidCapture("Unexpected pidin channels header")
    owner = None
    result = {}
    for row in lines[1:]:
        if not row.strip():
            continue
        process = re.fullmatch(r"\s*(\d+)\s+\d+\s+.+", row)
        if process:
            owner = int(process[1])
            continue
        if re.fullmatch(r"\s*\d+\s+\(Zombie\)\s*", row):
            owner = None
            continue
        rec = CHANNEL.fullmatch(row)
        if not rec or owner is None:
            raise InvalidCapture(f"Malformed or unowned channel record: {row[:120]!r}")
        chid = int(rec[1], 16)
        result[owner, chid] = Channel(pid=owner, chid=chid, flags=rec[2], pulse=int(rec[3]),
                                      send=int(rec[4]), receive=int(rec[5]), reply=int(rec[6]))
    if owner is None and not result:
        raise InvalidCapture("Empty channel inventory")
    return list(result.values())


def system(text: str) -> System:
    machine = re.search(r"CPU:\s*(\S+)\s+Release:\s*(\S+)", text)
    counts = re.search(r"Processes:\s*(\d+),\s*Threads:\s*(\d+)", text)
    if not machine or not counts:
        raise InvalidCapture("Unexpected pidin info output")
    mem = re.search(r"FreeMem:\s*(\d+(?:\.\d+)?)([KMGT]?B?)/(\d+(?:\.\d+)?)([KMGT]?B?)", text, re.I)
    sizes = {}
    if mem:
        for key, number, unit in (("free_bytes", mem[1], mem[2]), ("total_bytes", mem[3], mem[4])):
            power = ("", "K", "M", "G", "T").index(unit.upper().rstrip("B"))
            sizes[key] = int(float(number) * 1024**power)
    return System(cpu=machine[1], release=machine[2], processes=int(counts[1]), threads=int(counts[2]),
                  processors=re.findall(r"^Processor\d+:\s*(.+?)\s*$", text, re.M), **sizes)
