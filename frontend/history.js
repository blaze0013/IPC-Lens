class SampleHistory {
  constructor() {
    this.points = [];
    this.events = [];
    this.nextId = 1;
    this.limit = 120;
    this.previous = null;
    this.connection = null;
  }
  record(kind, title, at, evidence) {
    this.events.unshift({ id: this.nextId++, kind, title, at, evidence });
    this.trim();
  }
  trim() {
    this.events.length = Math.min(this.events.length, this.limit);
    if (this.points.length > this.limit)
      this.points.splice(0, this.points.length - this.limit);
  }
  accept(view) {
    const s = view.snapshot,
      state = view.status.stale ? "stale" : view.status.state;
    if (state !== this.connection) {
      this.record("Connection", state, new Date().toISOString(), {
        target: view.status.target,
        error: view.status.error,
      });
      this.connection = state;
      this.previous = null;
    }
    if (!s || state !== "connected" || this.points.at(-1)?.at === s.finished)
      return;
    let prev = this.previous;
    if (prev && (prev.sequence >= s.sequence || prev.hostname !== s.hostname)) {
      this.points = [];
      prev = null;
    }
    this.points.push({
      at: s.finished,
      duration: s.duration_ms,
      waits: s.waits.length,
    });
    this.trim();
    const add = (kind, title, data) =>
      this.record(kind, title, s.finished, { sequence: s.sequence, ...data });
    if (!prev)
      add("Snapshot", "Inventory captured", {
        processes: s.processes.length,
        channels: s.channels.length,
      });
    if (prev) {
      const old = new Map(prev.processes.map((p) => [p.pid, p]));
      for (const p of s.processes) {
        const prior = old.get(p.pid);
        old.delete(p.pid);
        if (!prior) {
          add("Process", p.name + " appeared", { pid: p.pid });
          continue;
        }
        const threads = new Map(prior.threads.map((t) => [t.tid, t]));
        for (const t of p.threads) {
          const before = threads.get(t.tid);
          if (before && before.raw_state !== t.raw_state)
            add(
              "Thread",
              p.name.split("/").pop() +
                " · " +
                before.raw_state +
                " → " +
                t.raw_state,
              {
                pid: p.pid,
                tid: t.tid,
                name: t.name,
                before: before.raw_state,
                after: t.raw_state,
                blocked: t.blocked,
              },
            );
        }
      }
      for (const p of old.values())
        add("Process", p.name + " disappeared", { pid: p.pid });
      const oldQueues = new Map(
        prev.channels.map((c) => [c.pid + "/" + c.chid, c]),
      );
      for (const c of s.channels) {
        const prior = oldQueues.get(c.pid + "/" + c.chid);
        if (
          !prior ||
          ["send", "reply", "pulse", "receive"].some((k) => prior[k] !== c[k])
        )
          add(
            "Channel",
            "Queue change · " + c.pid + " / 0x" + c.chid.toString(16),
            { pid: c.pid, channel: c, previous: prior ?? null },
          );
      }
      const key = (w) =>
        [w.source, w.tid, w.target, w.state, w.blocked].join("/");
      const priorWaits = new Set(prev.waits.map(key));
      for (const w of s.waits)
        if (!priorWaits.has(key(w)))
          add(
            "IPC wait",
            w.source + " → " + (w.target ?? "?") + " · " + w.state,
            { pid: w.source, tid: w.tid, target: w.target, wait: w },
          );
      const cycles = (list) =>
        new Map(
          list.filter((c) => c.persistent).map((c) => [c.members.join("/"), c]),
        );
      const before = cycles(prev.cycles),
        now = cycles(s.cycles);
      for (const [k, c] of now)
        if (!before.has(k))
          add("Cycle", "Persistent circular wait", {
            chain: c.chain,
            classification: c.confidence,
          });
      for (const [k, c] of before)
        if (!now.has(k))
          add("Cycle", "Circular wait cleared", { previousChain: c.chain });
    }
    this.previous = s;
  }
}
