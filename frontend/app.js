"use strict";
const pages = {
  overview: "System Overview",
  topology: "IPC Topology Studio",
  deadlocks: "Deadlock Analysis",
  processes: "Process Explorer",
  threads: "Kernel Threads",
  events: "Event Monitor",
  settings: "Settings & Configuration",
};
const captions = {
  overview: "QNX Neutrino · System telemetry",
  processes: "Master-detail process dossier",
  threads: "QNX Neutrino scheduler queues",
  events: "Chronological observation stream",
  settings: "Preferences & display controls",
};
const historyData = new SampleHistory();
const defaults = {
  grid: true,
  ambient: true,
  reduced: false,
  dense: false,
  labels: true,
  animate: false,
  limit: 120,
  cadence: 0,
};
let prefs = { ...defaults };
try {
  const saved = JSON.parse(localStorage.getItem("ipc-lens-display") || "{}");
  for (const k of Object.keys(defaults))
    if (typeof saved[k] === typeof defaults[k]) prefs[k] = saved[k];
} catch {}
let view = null,
  selected = null,
  selectedThread = null,
  selectedEvent = null,
  frozenEvents = null,
  paused = false,
  busy = false,
  refreshing = false,
  readingDemo = false,
  lastDemo = 0,
  page = "overview",
  selectedEdge = null;
let demo = { state: "unknown", pids: [] };
const sample = () => view?.snapshot;
const live = () =>
  !!sample() &&
  !paused &&
  !view.status.stale &&
  view.status.state === "connected";
const sourceLabel = () =>
  paused
    ? "View paused"
    : view?.status.stale
      ? "Stale data"
      : view?.status.state === "connected"
        ? "Live QNX"
        : (view?.status.state || "Connecting").replaceAll("_", " ");
const topology = new Topology((pid) => {
  selected = pid;
  selectedEdge = null;
  draw();
});
topology.cy.on("tap", "edge", (e) => {
  selectedEdge = e.target.data("wait");
  selected = null;
  draw();
});
function draw() {
  if (page !== "topology") return;
  const n = topology.update(
    sample(),
    demo.pids,
    el("filter").value,
    el("search").value.trim().toLowerCase(),
    selected,
  );
  el("counter").textContent = n + " visible";
  el("emptyGraph").hidden = n > 0;
  el("emptyGraph").textContent = sample()
    ? "No matching processes"
    : "Awaiting target";
  const p = sample()?.processes.find((p) => p.pid === selected);
  const currentEdge =
    selectedEdge &&
    sample()?.waits.find(
      (w) =>
        w.source === selectedEdge.source &&
        w.tid === selectedEdge.tid &&
        w.target === selectedEdge.target,
    );
  el("nodeInspector").innerHTML = currentEdge
    ? "<h2>Wait evidence</h2><p>" + esc(waitText(currentEdge)) + "</p>"
    : p
      ? '<div class="spread"><h2>' +
        esc(short(p)) +
        "</h2>" +
        chip(p.pid, "Inspect process →") +
        "</div>" +
        kv(
          "PID / threads / channels",
          [p.pid, p.threads.length, p.channels.length].join(" / "),
        )
      : "<p>Select a process card or a directed edge to inspect its evidence.</p>";
}
function applyPrefs() {
  for (const k of ["grid", "ambient", "dense", "reduced"])
    document.body.classList.toggle(k, prefs[k]);
  historyData.limit = [60, 120, 300].includes(prefs.limit) ? prefs.limit : 120;
  historyData.trim();
  el("limit").value = historyData.limit;
  el("cadence").value = [5000, 10000].includes(prefs.cadence)
    ? prefs.cadence
    : 0;
  topology.cy
    .style()
    .selector("node")
    .style("text-opacity", prefs.labels ? 1 : 0)
    .update();
  topology.motion =
    prefs.animate &&
    !prefs.reduced &&
    !matchMedia("(prefers-reduced-motion:reduce)").matches;
}
function savePrefs() {
  try {
    localStorage.setItem("ipc-lens-display", JSON.stringify(prefs));
  } catch {}
  applyPrefs();
  render();
}
const prefNames = {
  animate: "Animate graph layouts",
  grid: "Graph grid",
  ambient: "Ambient background",
  reduced: "Reduced motion",
  dense: "Compact tables",
  labels: "Graph labels",
};
el("prefs").innerHTML = Object.entries(prefNames)
  .map(
    ([k, v]) =>
      '<label class="pref">' +
      v +
      '<input type="checkbox" data-pref="' +
      k +
      '" ' +
      (prefs[k] ? "checked" : "") +
      "></label>",
  )
  .join("");
function route() {
  const id = location.hash.slice(1);
  page = Object.hasOwn(pages, id) ? id : "overview";
  for (const p of document.querySelectorAll(".page")) p.hidden = p.id !== page;
  for (const a of document.querySelectorAll("nav a")) {
    if (a.dataset.page === page) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
  el("crumb").textContent = captions[page] || pages[page];
  document.querySelector(".breadcrumb").hidden = !captions[page];
  if (innerWidth < 1001) document.body.classList.remove("fold");
  el("quickMenu").hidden = true;
  el("quick").setAttribute("aria-expanded", "false");
  document.title = pages[page] + " · IPC-Lens";
  window.scrollTo(0, 0);
  render();
  if (page === "topology")
    requestAnimationFrame(() => {
      topology.cy.resize();
      draw();
      if (!topology.visited) {
        topology.fit();
        topology.visited = true;
      }
    });
}
function navigate(id) {
  if (location.hash !== "#" + id) window.history.pushState(null, "", "#" + id);
  route();
}
document.addEventListener("click", (e) => {
  const link = e.target.closest('a[href^="#"]');
  if (link && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
    e.preventDefault();
    navigate(link.hash.slice(1));
  }
});
function render() {
  const s = sample(),
    st = view?.status;
  document.body.classList.toggle("loading", !st || st.state === "connecting");
  el("target").textContent = s
    ? "QNX " + s.system.release + " / " + s.hostname
    : "QNX target";
  el("link").textContent = sourceLabel();
  el("link").className =
    "badge " + (live() ? "ok" : st?.state === "offline" || st?.error ? "bad" : "");
  el("brandVersion").textContent = s?.system.release || "—";
  document.querySelector(".diag h3").dataset.status = live()
    ? "ONLINE"
    : sourceLabel().toUpperCase();
  el("refreshTime").textContent = time(s?.finished);
  el("notice").hidden = !paused && !st?.error && !st?.stale;
  el("notice").textContent = paused
    ? "View paused · Backend collection continues."
    : [st?.error, st?.stale ? "Showing the last successful sample." : ""]
        .filter(Boolean)
        .join(" ");
  el("processNav").textContent = s?.processes.length ?? "—";
  el("threadNav").textContent = s ? threadsOf(s).length : "—";
  const cycleCount = s ? persistent(s).length : null;
  el("cycleNav").textContent = cycleCount ?? "—";
  el("cycleNav").className = cycleCount ? "alert" : "";
  el("foot").textContent = s
    ? "Snapshot #" +
      s.sequence +
      " · " +
      time(s.finished) +
      " · " +
      s.duration_ms +
      " ms"
    : "Awaiting first sample";
  el("diagnostics").innerHTML =
    '<div class="diaggrid"><div><small>Collection</small><strong>' +
    esc(s ? s.duration_ms + " ms" : null) +
    "</strong></div><div><small>Snapshot age</small><strong>" +
    esc(
      s
        ? Math.max(0, (Date.now() - Date.parse(s.finished)) / 1000).toFixed(1) +
            " s"
        : null,
    ) +
    '</strong></div></div><p class="mono">' +
    esc(s ? s.system.cpu + " · SMP ×" + s.system.processors.length : null) +
    " · " +
    esc(st?.poll_ms) +
    " ms</p>";
  if (page === "overview") renderOverview(s);
  if (page === "topology") draw();
  if (page === "deadlocks") renderAnalysis(s);
  if (page === "processes") {
    if (!s?.processes.some((p) => p.pid === selected))
      selected = s?.processes[0]?.pid;
    renderProcesses(s);
  }
  if (page === "threads") renderThreads(s);
  if (page === "events") renderEvents();
  if (page === "settings") {
    const sys = s?.system;
    el("targetInfo").innerHTML = [
      ["Host", s?.hostname],
      ["Architecture", sys?.cpu],
      ["QNX release", sys?.release],
      ["Connection", sourceLabel()],
      ["Source", "SSH / pidin"],
      ["UI build", "Unversioned local build"],
      ["Collector interval", st ? st.poll_ms + " ms" : null],
      [
        "Memory used",
        sys?.total_bytes && sys.free_bytes != null
          ? ((1 - sys.free_bytes / sys.total_bytes) * 100).toFixed(1) + "%"
          : null,
      ],
      ["Last capture", s?.finished],
      ["Last error", st?.error || "None reported"],
    ]
      .map(([k, v]) => kv(k, v))
      .join("");
    if (el("raw").parentElement.open) renderRaw();
  }
  updateButtons();
}
function updateButtons() {
  el("demoState").textContent = demo.state;
  el("testLink").disabled = busy || readingDemo;
  const can = (a) =>
    live() &&
    !busy &&
    !readingDemo &&
    (a === "start"
      ? demo.state === "stopped"
      : a === "trigger"
        ? demo.state === "normal"
        : ["normal", "triggered"].includes(demo.state));
  for (const b of document.querySelectorAll("[data-action],[data-demo]")) {
    const a =
      b.dataset.action || (demo.state === "stopped" ? "start" : "trigger");
    b.disabled = !can(a);
    b.title = b.disabled
      ? "Requires a fresh sample and an available native worker operation"
      : "Execute the native controller on QNX";
  }
  el("poll").innerHTML =
    '<span class="switch ' +
    (!paused ? "on" : "") +
    '"></span> ' +
    (paused ? "Paused" : "Live");
  el("poll").setAttribute("aria-pressed", String(!paused));
  el("pauseView").textContent = paused ? "Resume view" : "Pause view";
}
function renderRaw() {
  el("raw").innerHTML =
    Object.entries(sample()?.raw || {})
      .map(([k, v]) => "<h3>" + esc(k) + "</h3><pre>" + esc(v) + "</pre>")
      .join("") || empty("No successful capture.");
}
async function request(path, options) {
  const r = await fetch(path, { cache: "no-store", ...options });
  if (!r.ok) {
    let msg = r.statusText;
    try {
      msg = (await r.json()).detail || msg;
    } catch {}
    throw Error(msg);
  }
  return r.json();
}
async function refresh(manual = false) {
  if (refreshing || (paused && !manual)) return;
  refreshing = true;
  try {
    const next = await request("/api/snapshot");
    if (paused && !manual) return;
    view = next;
    historyData.accept(view);
    if (
      view.status.state === "connected" &&
      Date.now() - lastDemo > 15000 &&
      !busy &&
      !readingDemo
    )
      void readDemo();
  } catch (e) {
    view = {
      snapshot: sample() ?? null,
      status: {
        ...view?.status,
        state: "offline",
        stale: !!sample(),
        error: "Dashboard API unavailable. " + e.message,
      },
    };
    historyData.accept(view);
  } finally {
    refreshing = false;
    render();
  }
}
async function readDemo() {
  readingDemo = true;
  updateButtons();
  lastDemo = Date.now();
  try {
    demo = await request("/api/demo/status");
    return true;
  } catch (e) {
    demo = { state: "unavailable", pids: [] };
    el("demoMsg").textContent = e.message;
    return false;
  } finally {
    readingDemo = false;
    updateButtons();
    draw();
  }
}
let toastTimer;
function toast(msg) {
  el("toast").textContent = msg;
  el("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el("toast").hidden = true), 3500);
}
async function action(name, thenTrigger = false) {
  if (busy || readingDemo || !live()) return;
  busy = true;
  updateButtons();
  try {
    for (const a of thenTrigger ? ["start", "trigger"] : [name]) {
      el("demoMsg").textContent = "Waiting for controller · " + a;
      demo = await request("/api/demo/" + a, {
        method: "POST",
        headers: { "X-IPC-Lens": "dashboard" },
      });
    }
    el("demoMsg").textContent = "Controller acknowledged · " + demo.state;
    el("filter").value = name === "reset" ? "waits" : "demo";
    toast(el("demoMsg").textContent);
    lastDemo = Date.now();
  } catch (e) {
    toast(e.message);
    el("demoMsg").textContent = e.message;
    lastDemo = 0;
  } finally {
    busy = false;
    render();
    void refresh(true);
  }
}
function dialog(title, text, button, fn) {
  const d = el("dialog");
  el("dialogTitle").textContent = title;
  el("dialogText").textContent = text;
  el("confirm").textContent = button;
  el("confirm").onclick = () => {
    d.close();
    fn();
  };
  if (!d.open) d.showModal();
}
function demoPrompt() {
  dialog(
    "Run native circular wait?",
    "The QNX controller will " +
      (demo.state === "stopped"
        ? "start three workers and trigger"
        : "trigger") +
      " a circular wait. Reset Demo clears the workload.",
    "Run demo",
    () => {
      navigate("deadlocks");
      void action(
        demo.state === "stopped" ? "start" : "trigger",
        demo.state === "stopped",
      );
    },
  );
}
const tourSteps = [
  [
    "overview",
    "#link",
    "Live target",
    "The status badge and capture timestamp identify the source and freshness of this view.",
  ],
  [
    "overview",
    "#metrics",
    "System Overview",
    "Counts share one target sample. The trend accumulates real samples in this tab.",
  ],
  [
    "topology",
    "#studio",
    "Topology Studio",
    "Follow arrows from a waiting thread’s process to its observed target. Select a node or edge for evidence.",
  ],
  [
    "processes",
    "#detail",
    "Process Explorer",
    "Choose a PID to inspect its incoming and outgoing waits and owned channels.",
  ],
  [
    "threads",
    "#threadTable",
    "Thread states",
    "Filter the thread inventory by state, scheduling priority or process.",
  ],
  [
    "deadlocks",
    "#analysis",
    "Deadlock Analysis",
    "Matching cycles across consecutive samples carry persistence and confidence evidence.",
  ],
  [
    "deadlocks",
    "#demoBox",
    "Native controls",
    "Start, trigger and reset operate the real QNX workers when you explicitly choose an action.",
  ],
];
function tour(i = 0) {
  const [id, selector, title, msg] = tourSteps[i];
  document.querySelectorAll(".spot").forEach((n) => n.classList.remove("spot"));
  navigate(id);
  document.querySelector(selector).classList.add("spot");
  document.querySelector(selector).scrollIntoView({ block: "nearest" });
  document.body.classList.add("touring");
  dialog(i + 1 + " / 7 · " + title, msg, i === 6 ? "Finish" : "Next", () => {
    if (i < 6) tour(i + 1);
  });
}
el("dialog").addEventListener("close", () => {
  setTimeout(() => {
    if (!el("dialog").open) {
      document.body.classList.remove("touring");
      document
        .querySelectorAll(".spot")
        .forEach((n) => n.classList.remove("spot"));
    }
  }, 0);
});
function pause() {
  paused = !paused;
  render();
  if (!paused) void refresh();
}
function pick(pid) {
  selected = pid;
  navigate("processes");
}
function locate() {
  el("search").value = String(selected || "");
  el("filter").value = "all";
  navigate("topology");
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.action) {
    if (b.dataset.action === "reset")
      dialog(
        "Reset native demo?",
        "The supervisor will stop its three workers.",
        "Reset Demo",
        () => action("reset"),
      );
    else void action(b.dataset.action);
  } else if (b.hasAttribute("data-demo")) demoPrompt();
  else if (b.dataset.pid) pick(+b.dataset.pid);
  else if (b.dataset.event) {
    selectedEvent = +b.dataset.event;
    navigate("events");
  }
  if (b.closest("#quickMenu")) {
    el("quickMenu").hidden = true;
    el("quick").setAttribute("aria-expanded", "false");
  }
});
el("threadTable").onclick = (e) => {
  const row = e.target.closest("tr[data-thread]");
  if (row && !e.target.closest("button")) {
    selectedThread = row.dataset.thread;
    renderThreads(sample());
  }
};
el("quickMenu").innerHTML =
  '<button data-demo>Run native demo</button><button data-action="reset">Reset demo</button><button id="qTour">Play guided tour</button><button id="qRefresh">Refresh snapshot</button><button id="qLayout">Reset graph layout</button><button id="qDiag">Open diagnostics</button>';
el("quick").onclick = () => {
  el("quickMenu").hidden = !el("quickMenu").hidden;
  el("quick").setAttribute("aria-expanded", String(!el("quickMenu").hidden));
  updateButtons();
};
el("qLayout").onclick = () => {
  navigate("topology");
  requestAnimationFrame(() => topology.arrange());
};
el("qDiag").onclick = () => {
  navigate("settings");
  el("raw").parentElement.open = true;
};
el("tour").onclick = el("qTour").onclick = () => tour();
el("dismiss").onclick = () => el("dialog").close();
el("demoTop").onclick = () => navigate("deadlocks");
el("locate").onclick = locate;
el("menu").onclick = () => {
  document.body.classList.toggle("fold");
  requestAnimationFrame(() => topology.cy.resize());
};
el("poll").onclick = el("pauseView").onclick = pause;
el("refresh").onclick = el("qRefresh").onclick = () => refresh(true);
el("fit").onclick = () => topology.fit();
el("layout").onclick = () => topology.arrange(true);
el("full").onclick = () =>
  document.fullscreenElement
    ? document.exitFullscreen()
    : el("studio")
        .requestFullscreen()
        .catch((e) => toast(e.message));
el("search").oninput = el("filter").onchange = draw;
el("series").onchange = renderChart;
el("procSearch").oninput = () => renderProcesses(sample());
for (const id of ["threadSearch", "threadState", "threadProc", "sort"])
  el(id).oninput = () => renderThreads(sample());
el("category").onchange = el("eventSearch").oninput = renderEvents;
el("pauseEvents").onclick = () => {
  frozenEvents = frozenEvents ? null : [...historyData.events];
  el("pauseEvents").textContent = frozenEvents ? "Resume feed" : "Pause feed";
  renderEvents();
};
el("clearEvents").onclick = () =>
  dialog(
    "Clear event history?",
    "Clear this tab’s observed event history.",
    "Clear history",
    () => {
      historyData.events = [];
      if (frozenEvents) frozenEvents = [];
      renderEvents();
    },
  );
el("prefs").onchange = (e) => {
  prefs[e.target.dataset.pref] = e.target.checked;
  savePrefs();
};
el("limit").onchange = () => {
  prefs.limit = +el("limit").value;
  savePrefs();
};
el("cadence").onchange = () => {
  prefs.cadence = Number(el("cadence").value);
  savePrefs();
};
el("testLink").onclick = async () => {
  el("testResult").textContent = "Opening a fresh read-only SSH session…";
  const success = await readDemo();
  el("testResult").textContent = success
    ? "SSH connected · Controller status " + demo.state
    : el("demoMsg").textContent;
};
el("raw").parentElement.ontoggle = renderRaw;
window.addEventListener("hashchange", route);
paintIcons();
applyPrefs();
route();
async function loop() {
  await refresh();
  setTimeout(loop, Number(el("cadence").value) || view?.status.poll_ms || 1500);
}
void loop();
