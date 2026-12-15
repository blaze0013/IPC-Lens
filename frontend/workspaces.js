const el = (id) => document.getElementById(id);
const esc = (value) =>
  String(value ?? "—").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const time = (s) =>
  s ? new Date(s).toLocaleTimeString([], { hour12: false }) : "—";
const short = (p) => p?.name.split("/").pop() || "Unknown";
const tag = (value, tone = "") =>
  '<span class="tag ' + tone + '">' + esc(value) + "</span>";
const kv = (key, value) =>
  '<div class="kv"><span>' +
  esc(key) +
  "</span><b>" +
  esc(value) +
  "</b></div>";
const chip = (pid, label) =>
  '<button data-pid="' + Number(pid) + '">' + esc(label) + "</button>";
const empty = (message) => '<p class="body muted">' + esc(message) + "</p>";
const persistent = (s) => (s?.cycles || []).filter((c) => c.persistent);
const threadsOf = (s) => (s?.processes || []).flatMap((p) => p.threads);
const stateTag = (t) =>
  tag(
    t.raw_state,
    { SEND: "blue", REPLY: "green", RECEIVE: "cyan", MUTEX: "amber" }[
      t.state
    ] || "",
  );
const affinity = (t) => t.allowed_cpus?.join(", ") ?? "—";
const waitText = (w) =>
  w.source +
  "/" +
  w.tid +
  " " +
  w.state +
  " → " +
  (w.target ?? (w.blocked || "?")) +
  " · " +
  w.evidence +
  (w.inferred_tid !== null
    ? " · target TID " + w.inferred_tid + " inferred"
    : "");
function table(head, rows) {
  return (
    "<table><thead><tr>" +
    head.map((h) => "<th>" + esc(h) + "</th>").join("") +
    "</tr></thead><tbody>" +
    rows.join("") +
    "</tbody></table>"
  );
}
const tr = (cells, attrs = "") =>
  "<tr " +
  attrs +
  ">" +
  cells.map((c) => "<td>" + c + "</td>").join("") +
  "</tr>";
function options(id, choices) {
  const field = el(id),
    last = field.value;
  const html = choices
    .map(
      ([value, label]) =>
        '<option value="' + esc(value) + '">' + esc(label) + "</option>",
    )
    .join("");
  if (field.dataset.options === html) return;
  field.dataset.options = html;
  field.innerHTML = html;
  if (choices.some(([v]) => String(v) === last)) field.value = last;
}
function renderOverview(s) {
  const n = s?.processes.length,
    t = s ? threadsOf(s).length : null,
    cycles = persistent(s),
    affected = new Set(cycles.flatMap((c) => c.members)).size;
  const ok = live(),
    cond = !ok
      ? sourceLabel()
      : cycles.length
        ? "Circular wait"
        : s.cycles.length
          ? "Observing cycle"
          : "Nominal";
  el("condition").textContent = cond.toUpperCase();
  el("condition").className =
    "badge " + (!ok ? "" : cycles.length ? "bad" : "ok");
  const metrics = [
    ["Active processes", n, "cpu", "Inventory", "Monitored threads", t],
    [
      "Observed channels",
      s?.channels.length,
      "graph",
      "Queues",
      "Channel owners",
      s ? new Set(s.channels.map((c) => c.pid)).size : null,
    ],
    [
      "IPC-blocked threads",
      s?.waits.length,
      "pause",
      "SEND / REPLY",
      "Waiting on IPC",
      s && t ? ((100 * s.waits.length) / t).toFixed(1) + "%" : "—",
    ],
    [
      "Detected circular waits",
      s ? cycles.length : null,
      "shield",
      s ? (cycles.length ? "Persistent" : "Clear") : "Pending",
      "Affected processes",
      s ? affected : null,
    ],
  ];
  el("metrics").innerHTML = metrics
    .map(
      ([label, value, icon, badge, detail, total], i) =>
        '<article class="metric"><label class="metriclabel">' +
        label +
        '<i class="tileicon" data-icon="' +
        icon +
        '"></i></label><div class="metricrow"><strong class="value">' +
        esc(value) +
        "</strong>" +
        tag(badge, i === 3 ? (cycles.length ? "bad" : "ok") : "blue") +
        '</div><div class="metricfoot">' +
        detail +
        "<b>" +
        esc(total) +
        "</b></div></article>",
    )
    .join("");
  paintIcons(el("metrics"));
  el("assessment").textContent = !s
    ? "Awaiting target data"
    : cycles.length
      ? affected + " processes in persistent circular waits"
      : s.cycles.length
        ? "Circular wait under observation"
        : "No circular waits in the observed graph";
  el("scopeInfo").textContent = s
    ? "Snapshot " +
      s.sequence +
      " · " +
      s.channels.length +
      " channels · " +
      (ok ? "current sample" : sourceLabel())
    : "Waiting for a successful collection.";
  renderChart();
  el("recent").innerHTML =
    historyData.events.slice(0, 5).map(eventRow).join("") ||
    empty("No changes recorded.");
  const ranked = (s?.channels || [])
    .map((c) => ({ ...c, total: c.send + c.reply + c.pulse }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 5);
  el("bars").innerHTML =
    ranked
      .map(
        (c) =>
          '<div class="barrow"><div class="spread"><span>' +
          esc(short(s.processes.find((p) => p.pid === c.pid))) +
          " · " +
          c.pid +
          " / 0x" +
          c.chid.toString(16) +
          "</span><b>" +
          c.total +
          '</b></div><div class="track"><div style="width:' +
          (100 * c.total) / (ranked[0].total || 1) +
          '%"></div></div></div>',
      )
      .join("") || empty("No channel samples.");
}
function renderChart() {
  const data = historyData.points,
    k = el("series").value,
    unit = k === "duration" ? "ms" : "waits",
    v = data.map((p) => p[k]),
    max = Math.max(1, ...v);
  const start = Date.parse(data[0]?.at),
    span = Date.parse(data.at(-1)?.at) - start;
  const pts = data.map((p, i) => [
    8 + (span ? (Date.parse(p.at) - start) / span : 0) * 384,
    137 - (v[i] / max) * 105,
  ]);
  const line = pts
    .map(([x, y], i) =>
      !i
        ? "M" + x + " " + y
        : "C" +
          (pts[i - 1][0] + x) / 2 +
          " " +
          pts[i - 1][1] +
          " " +
          (pts[i - 1][0] + x) / 2 +
          " " +
          y +
          " " +
          x +
          " " +
          y,
    )
    .join(" ");
  const last = pts.at(-1),
    svg =
      '<svg viewBox="0 0 400 156" preserveAspectRatio="none" role="img" aria-label="Sampled ' +
      esc(k) +
      ' over time"><defs><linearGradient id="fill" x2="0" y2="1"><stop stop-color="#2563eb" stop-opacity=".14"/><stop offset="1" stop-color="#2563eb" stop-opacity="0"/></linearGradient></defs><path d="M0 32h400 M0 85h400 M0 137h400" stroke="#e5e7eb" stroke-dasharray="3 4"/>' +
      (last
        ? '<path d="' +
          line +
          " L" +
          last[0] +
          ' 152 L8 152 Z" fill="url(#fill)"/><path d="' +
          line +
          '" fill="none" stroke="#2563eb" stroke-width="2" vector-effect="non-scaling-stroke"/><circle cx="' +
          last[0] +
          '" cy="' +
          last[1] +
          '" r="4" fill="#2563eb" stroke="#ffffff" stroke-width="1.5"/>'
        : "") +
      "</svg>";
  el("trend").innerHTML =
    '<div><span class="eyebrow">Sampled ' +
    (k === "duration" ? "collection duration" : "wait relationships") +
    "</span><div><strong>" +
    esc(v.at(-1)) +
    "</strong> <small>" +
    unit +
    "</small></div></div>" +
    svg +
    '<div class="metricfoot"><b>' +
    time(data[0]?.at) +
    "</b><span>" +
    data.length +
    " samples</span><b>" +
    time(data.at(-1)?.at) +
    "</b></div>";
}
function renderProcesses(s) {
  const list = s?.processes || [],
    q = el("procSearch").value.toLowerCase();
  el("procList").innerHTML =
    list
      .filter((p) => (p.name + " " + p.pid).toLowerCase().includes(q))
      .map(
        (p) =>
          '<button class="inventory ' +
          (selected === p.pid ? "active" : "") +
          '" data-pid="' +
          p.pid +
          '"><div><b>' +
          esc(short(p)) +
          "</b><small>PID " +
          p.pid +
          " · " +
          p.threads.length +
          " threads · " +
          p.channels.length +
          " ch</small></div></button>",
      )
      .join("") || empty("No matching processes.");
  const p = list.find((p) => p.pid === selected);
  el("locate").disabled = !p;
  if (!p) {
    el("detail").innerHTML = empty(
      "Select a process to inspect its threads and channels.",
    );
    return;
  }
  const waits = s.waits.filter((w) => w.source === p.pid || w.target === p.pid);
  function peers(out) {
    return (
      "<h3>" +
      (out ? "Outgoing" : "Incoming") +
      ' waits</h3><div class="chiprow">' +
      (waits
        .filter((w) => (out ? w.source === p.pid : w.target === p.pid))
        .map((w) => {
          const pid = out ? w.target : w.source;
          const peer = list.find((x) => x.pid === pid);
          return peer
            ? chip(
                pid,
                (out ? "→ " : "← ") +
                  short(peer) +
                  " · " +
                  pid +
                  " · " +
                  w.state,
              )
            : tag("Unresolved " + w.blocked);
        })
        .join("") || tag("None observed")) +
      "</div>"
    );
  }
  el("detail").innerHTML =
    '<div class="spread"><h2 class="mono">' +
    esc(short(p)) +
    "</h2>" +
    tag(
      p.in_cycle ? "Circular wait" : p.waits ? "IPC wait" : "Observed",
      p.in_cycle ? "bad" : "cyan",
    ) +
    '</div><p class="mono">PID ' +
    p.pid +
    " · " +
    esc(p.name) +
    "</p>" +
    kv(
      "Threads / channels / outgoing waits",
      [p.threads.length, p.channels.length, p.waits].join(" / "),
    ) +
    peers(true) +
    peers(false) +
    '<h3>Threads</h3><div class="tablewrap">' +
    table(
      ["TID / name", "State", "Blocked", "Priority / policy", "Allowed CPUs"],
      p.threads.map((t) =>
        tr([
          t.tid + " / " + esc(t.name),
          stateTag(t),
          esc(t.blocked || "—"),
          esc(t.priority) + " / " + esc(t.policy),
          esc(affinity(t)),
        ]),
      ),
    ) +
    '</div><h3>Owned channels</h3><div class="tablewrap">' +
    (p.channels.length
      ? table(
          ["CHID", "Flags", "Send", "Receive", "Reply", "Pulse"],
          p.channels.map((c) =>
            tr([
              "0x" + c.chid.toString(16),
              esc(c.flags),
              c.send,
              c.receive,
              c.reply,
              c.pulse,
            ]),
          ),
        )
      : tag("None observed")) +
    "</div>";
}
function renderThreads(s) {
  const list = s?.processes || [],
    rows = threadsOf(s),
    q = el("threadSearch").value.trim().toLowerCase(),
    names = new Map(list.map((p) => [p.pid, short(p)]));
  options("threadState", [
    ["", "All states"],
    ...[
      ...new Set([
        "SEND",
        "RECEIVE",
        "REPLY",
        "MUTEX",
        "RUNNING",
        "READY",
        ...rows.map((t) => t.state),
      ]),
    ].map((k) => [k, k]),
  ]);
  options("threadProc", [
    ["", "All processes"],
    ...list.map((p) => [p.pid, short(p) + " · " + p.pid]),
  ]);
  const filtered = rows.filter(
    (t) =>
      (!el("threadState").value || t.state === el("threadState").value) &&
      (!el("threadProc").value || t.pid === +el("threadProc").value) &&
      (names.get(t.pid) + " " + t.pid + " " + t.tid + " " + t.name)
        .toLowerCase()
        .includes(q),
  );
  const order = el("sort").value;
  filtered.sort(
    (a, b) =>
      (order === "priority"
        ? (b.priority ?? -1) - (a.priority ?? -1)
        : order === "state"
          ? a.state.localeCompare(b.state)
          : 0) ||
      a.pid - b.pid ||
      a.tid - b.tid,
  );
  const cycleTids = new Set(
    (s?.waits || [])
      .filter((w) => w.in_cycle)
      .map((w) => w.source + "/" + w.tid),
  );
  el("threadCount").textContent = filtered.length + " threads";
  el("threadTable").innerHTML = table(
    [
      "Process / PID",
      "TID",
      "Thread",
      "State",
      "Policy",
      "Priority",
      "CPU affinity",
      "Wait target",
    ],
    filtered.map((t) => {
      const key = t.pid + "/" + t.tid;
      return tr(
        [
          chip(t.pid, names.get(t.pid)) + " " + t.pid,
          t.tid,
          esc(t.name),
          stateTag(t) + (cycleTids.has(key) ? tag("Cycle", "bad") : ""),
          esc(t.policy),
          esc(t.priority),
          esc(affinity(t)),
          esc(["RUNNING", "READY"].includes(t.state) ? "—" : t.blocked || "—"),
        ],
        'data-thread="' +
          key +
          '" class="' +
          (key === selectedThread ? "active" : "") +
          '"',
      );
    }),
  );
  if (!filtered.length)
    el("threadTable").insertAdjacentHTML(
      "beforeend",
      empty("No matching threads."),
    );
}
function eventRow(e) {
  return (
    '<button class="eventrow ' +
    (selectedEvent === e.id ? "active" : "") +
    '" data-event="' +
    e.id +
    '"><time>' +
    esc(time(e.at)) +
    "</time>" +
    tag(e.kind, e.kind === "Cycle" ? "bad" : "blue") +
    '<span class="summary">' +
    esc(e.title) +
    "</span></button>"
  );
}
function renderEvents() {
  const list = frozenEvents ?? historyData.events,
    q = el("eventSearch").value.toLowerCase();
  options("category", [
    ["", "All categories"],
    ...[
      "Connection",
      "Snapshot",
      "Thread",
      "Process",
      "Channel",
      "IPC wait",
      "Cycle",
    ].map((k) => [k, k]),
  ]);
  const filtered = list.filter(
    (e) =>
      (!el("category").value || el("category").value === e.kind) &&
      (e.title + " " + JSON.stringify(e.evidence)).toLowerCase().includes(q),
  );
  if (!filtered.some((e) => e.id === selectedEvent))
    selectedEvent = filtered[0]?.id;
  const ev = filtered.find((e) => e.id === selectedEvent),
    timeline = el("timeline"),
    anchor = timeline.firstElementChild?.dataset.event,
    oldTop = timeline.scrollTop;
  timeline.innerHTML =
    filtered.map(eventRow).join("") || empty("No events in this view.");
  if (el("follow").checked) timeline.scrollTop = 0;
  else if (anchor) {
    const prior = timeline.querySelector('[data-event="' + anchor + '"]');
    timeline.scrollTop =
      oldTop +
      (prior ? prior.offsetTop - timeline.firstElementChild.offsetTop : 0);
  }
  el("eventDetail").innerHTML = ev
    ? '<span class="eyebrow">Snapshot-derived observation</span><h3>' +
      esc(ev.title) +
      "</h3>" +
      kv("Event", "EVT-" + ev.id) +
      kv("Category", ev.kind) +
      kv("Observed", ev.at) +
      "<h3>Capture evidence</h3><pre>" +
      esc(JSON.stringify(ev.evidence, null, 2)) +
      "</pre>"
    : empty("Select an observation.");
}
function renderAnalysis(s) {
  const cycles = s?.cycles || [],
    waits = s?.waits || [],
    w = waits.find((w) => w.evidence === "observed PID");
  el("cycleCount").textContent = s ? persistent(s).length + " persistent" : "—";
  const chain = cycles[0]?.chain || (w ? [w.source, w.target] : []);
  el("schematic").innerHTML =
    '<div class="chain">' +
    (chain
      .map(
        (pid) =>
          "<b>" +
          esc(short(s.processes.find((p) => p.pid === pid))) +
          "<small> PID " +
          pid +
          "</small></b>",
      )
      .join('<span class="cyan">→</span>') || "No resolved wait edges") +
    "</div><p>" +
    (!s
      ? "Awaiting collection"
      : cycles.length
        ? "Observed cycle witness"
        : "One sampled dependency · " + waits.length + " total waits") +
    "</p>";
  el("analysis").innerHTML = !s
    ? empty("Waiting for target data.")
    : cycles.length
      ? cycles
          .map(
            (c) =>
              '<div class="cycle"><strong>' +
              esc(
                (c.persistent ? "Persistent" : "Observing") +
                  " · " +
                  c.confidence,
              ) +
              '</strong><p class="mono">' +
              esc(c.chain.join(" → ")) +
              "</p>" +
              kv("First / last", time(c.first) + " / " + time(c.last)) +
              kv(
                "Persistence",
                c.samples +
                  " samples · " +
                  ((Date.parse(c.last) - Date.parse(c.first)) / 1000).toFixed(
                    1,
                  ) +
                  " s",
              ) +
              c.evidence
                .map((w) => '<p class="mono">' + esc(waitText(w)) + "</p>")
                .join("") +
              "</div>",
          )
          .join("")
      : tag("No cycles", "ok") +
        "<p>No circular waits detected in the observed graph.</p>" +
        kv(
          "Observation scope",
          s.processes.length + " processes · " + waits.length + " IPC waits",
        ) +
        kv("Last analysis", time(s.finished));
  if (!s) return;
  const native = cycles.some(
    (c) =>
      c.persistent &&
      c.confidence === "single-thread circular wait" &&
      demo.state === "triggered" &&
      demo.pids.length === 3 &&
      c.members.length === demo.pids.length &&
      demo.pids.every((pid) => c.members.includes(pid)),
  );
  if (native)
    el("analysis").insertAdjacentHTML(
      "afterbegin",
      "<p>" + tag("Native demo cycle verified", "bad") + "</p>",
    );
  const channels = s.channels.filter((c) => chain.includes(c.pid));
  if (channels.length)
    el("schematic").insertAdjacentHTML(
      "beforeend",
      '<h3>Owned channels in this chain</h3><div class="tablewrap">' +
        table(
          ["Owner PID", "CHID", "SendQ", "ReplyQ"],
          channels.map((c) =>
            tr([c.pid, "0x" + c.chid.toString(16), c.send, c.reply]),
          ),
        ) +
        "</div>",
    );
  if (cycles.length)
    el("schematic")
      .querySelectorAll(".chain b")
      .forEach((n) => n.classList.add("cycleMember"));
}
