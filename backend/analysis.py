"""Keep observed process dependencies separate from inferred thread dependencies."""
from datetime import datetime

import networkx as nx

from .models import Cycle, Process, Wait


def wait_graph(processes: dict[int, Process]) -> list[Wait]:
    waits = []
    for p in processes.values():
        p.waits = 0
        for t in p.threads:
            if t.state not in {"SEND", "REPLY"}:
                continue
            target = int(t.blocked) if t.blocked.isascii() and t.blocked.isdecimal() else None
            peer = processes.get(target)
            only = peer.threads[0].tid if peer and len(peer.threads) == 1 else None
            waits.append(Wait(source=p.pid, tid=t.tid, state=t.state, blocked=t.blocked,
                              target=target, inferred_tid=only, evidence="observed PID" if peer else "unresolved"))
            p.waits += 1
    return waits


class Detector:
    def __init__(self, threshold: int):
        self.threshold = threshold
        self.previous = {}

    def analyze(self, waits: list[Wait], now: datetime) -> list[Cycle]:
        graph = nx.DiGraph()
        thread_graph = nx.DiGraph()
        for wait in waits:
            if wait.evidence == "observed PID":
                graph.add_edge(wait.source, wait.target)
                if wait.inferred_tid is not None:
                    thread_graph.add_edge((wait.source, wait.tid), (wait.target, wait.inferred_tid))
        thread_cycles = {
            frozenset(pid for pid, _ in component)
            for component in nx.strongly_connected_components(thread_graph)
            if len(component) > 1 or thread_graph.has_edge(min(component), min(component))
        }
        cycles = []
        current = {}
        for group in nx.strongly_connected_components(graph):
            if len(group) == 1 and not graph.has_edge(min(group), min(group)):
                continue
            internal = [w for w in waits if w.source in group and w.target in group]
            key = tuple(sorted((w.source, w.tid, w.state, w.target, w.inferred_tid or 0) for w in internal))
            first, previous_count = self.previous.get(key, (now, 0))
            count = previous_count + 1
            current[key] = first, count
            for w in internal:
                w.in_cycle = count >= self.threshold
            # Each SCC needs just one concrete witness, even in a dense component.
            path = nx.find_cycle(graph.subgraph(group), source=min(group))
            chain = [a for a, _ in path] + [path[-1][1]]
            cycles.append(Cycle(members=sorted(group), chain=chain, evidence=internal,
                                confidence="single-thread circular wait" if frozenset(group) in thread_cycles
                                else "potential process cycle",
                                first=first, last=now, samples=count, persistent=count >= self.threshold))
        self.previous = current
        return cycles
