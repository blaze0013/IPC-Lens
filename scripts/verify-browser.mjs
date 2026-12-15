// Optional Windows end-to-end check. Uses the installed Edge and Node 22+.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const base = process.env.IPC_LENS_URL || "http://127.0.0.1:8000";
const edge =
  process.env.EDGE_PATH ||
  path.join(
    process.env["ProgramFiles(x86)"],
    "Microsoft/Edge/Application/msedge.exe",
  );
await mkdir("build", { recursive: true });
const profile = await mkdtemp(path.resolve("build/edge-"));
const proc = spawn(
  edge,
  [
    "--headless=new",
    "--disable-gpu",
    "--no-first-run",
    "--disable-extensions",
    "--remote-debugging-port=0",
    "--user-data-dir=" + profile,
    "about:blank",
  ],
  { windowsHide: true, stdio: "ignore" },
);
let ws,
  id = 0,
  started = false;
const pending = new Map(),
  exceptions = [];
async function until(read, description, timeout = 35000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const value = await read();
    if (value) return value;
    await delay(180);
  }
  throw Error("Timed out waiting for " + description);
}
function send(method, params = {}) {
  const seq = ++id;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(seq);
      reject(Error("No response to " + method));
    }, 10000);
    pending.set(seq, (result) => {
      clearTimeout(timer);
      result.error
        ? reject(Error(result.error.message))
        : resolve(result.result);
    });
    ws.send(JSON.stringify({ id: seq, method, params }));
  });
}
async function evaluate(expression) {
  const result = await send("Runtime.evaluate", {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (result.exceptionDetails)
    throw Error(
      result.exceptionDetails.exception?.description ||
        result.exceptionDetails.text,
    );
  return result.result.value;
}
const check = (expr, label) => until(() => evaluate(expr), label);
const status = async () => {
  const r = await fetch(base + "/api/demo/status");
  if (r.status === 409) return null;
  if (!r.ok)
    throw Error(
      "Demo status HTTP " + r.status + ": " + (await r.json()).detail,
    );
  return (await r.json()).state;
};
async function click(action) {
  const selector = '#demoBox button[data-action="' + action + '"]';
  await check(
    "document.querySelector(" +
      JSON.stringify(selector) +
      ")?.disabled === false",
    action + " available",
  );
  await evaluate(
    "document.querySelector(" + JSON.stringify(selector) + ").click()",
  );
}
async function workspace(name) {
  await evaluate(
    `document.querySelector('nav a[data-page="${name}"]').click()`,
  );
  await check(`page === "${name}" && !el("${name}").hidden`, name);
}
async function screenshot(name) {
  await delay(250);
  const shot = await send("Page.captureScreenshot", { format: "png" });
  await writeFile(
    "build/redesign/" + name + ".png",
    Buffer.from(shot.data, "base64"),
  );
}
try {
  await mkdir("build/redesign", { recursive: true });
  assert.equal(
    await until(status, "demo controller status"),
    "stopped",
    "Browser verification requires a deployed, stopped workload",
  );
  const port = await until(async () => {
    try {
      return (
        await readFile(path.join(profile, "DevToolsActivePort"), "utf8")
      ).split(/\r?\n/)[0];
    } catch {
      return false;
    }
  }, "Edge debugging endpoint");
  const tabs = await (
    await fetch("http://127.0.0.1:" + port + "/json/list")
  ).json();
  ws = new WebSocket(tabs.find((t) => t.type === "page").webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) {
      pending.get(m.id)(m);
      pending.delete(m.id);
    }
    if (m.method === "Runtime.exceptionThrown")
      exceptions.push(m.params.exceptionDetails.text);
  };
  await send("Runtime.enable");
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await send("Page.navigate", { url: base });
  await check(
    "document.querySelector('#link')?.textContent==='Live QNX' && document.querySelectorAll('.metric').length===4",
    "live dashboard",
  );
  await workspace("threads");
  await evaluate(
    "el('threadState').value='RECEIVE';el('threadState').dispatchEvent(new Event('input'));void 0",
  );
  assert(
    await evaluate(
      "el('threadTable').querySelectorAll('tbody tr').length>0 && [...el('threadTable').querySelectorAll('tbody tr')].every(r=>r.cells[3].textContent==='RECEIVE')",
    ),
  );
  await screenshot("threads");
  await workspace("settings");
  await evaluate("document.querySelector('[data-pref=dense]').click()");
  assert(
    await evaluate(
      "document.body.classList.contains('dense') && JSON.parse(localStorage.getItem('ipc-lens-display')).dense",
    ),
  );
  await evaluate("document.querySelector('[data-pref=dense]').click()");
  await check("!el('testLink').disabled", "available SSH probe");
  await evaluate("el('testLink').click()");
  await check(
    "el('testResult').textContent.includes('connected')",
    "target diagnostics",
  );
  await screenshot("settings");
  await workspace("events");
  await evaluate("el('pauseEvents').click()");
  assert(await evaluate("Array.isArray(frozenEvents)"));
  await evaluate("el('pauseEvents').click()");
  await check("historyData.events.length>4", "observed event history");
  await screenshot("events");
  await workspace("overview");
  await check("historyData.points.length>=3", "measured chart history");
  await screenshot("overview");
  await evaluate("el('tour').click()");
  for (let step = 1; step <= 7; step++) {
    await check(
      `el('dialog').open && el('dialogTitle').textContent.startsWith('${step} / 7')`,
      "guided tour step " + step,
    );
    await evaluate("el('confirm').click()");
  }
  assert.equal(
    await until(status, "idle demo status"),
    "stopped",
    "Tour must leave the demo stopped",
  );
  await workspace("deadlocks");
  started = true;
  await click("start");
  await check("demo.state==='normal'", "normal native workload");
  await workspace("topology");
  await check(
    "typeof topology!=='undefined' && topology.cy.nodes().length===3 && demo.state==='normal'",
    "three native workers",
  );
  const point = await evaluate(
    "(()=>{const rect=document.getElementById('graph').getBoundingClientRect();const pos=topology.cy.nodes()[0].renderedPosition();return {x:rect.left+pos.x,y:rect.top+pos.y};})()",
  );
  for (const type of ["mousePressed", "mouseReleased"])
    await send("Input.dispatchMouseEvent", {
      type,
      ...point,
      button: "left",
      clickCount: 1,
    });
  await check(
    "!!el('nodeInspector').querySelector('[data-pid]')",
    "node selected",
  );
  await evaluate("el('nodeInspector').querySelector('[data-pid]').click()");
  await check(
    "document.querySelector('#detail').textContent.includes('Owned channels')",
    "inspector",
  );
  await check(
    "sample().processes.find(p => p.pid === selected)?.threads.some(t => t.allowed_cpus?.length && document.querySelector('#detail').innerText.includes(t.allowed_cpus.join(', ')))",
    "thread affinity in the inspector",
  );
  await screenshot("processes");
  await workspace("deadlocks");
  await click("trigger");
  await check(
    "el('analysis').textContent.includes('Persistent')",
    "persistent cycle evidence",
  );
  await screenshot("deadlocks");
  await workspace("topology");
  await check(
    "topology.cy.nodes('.cycle').length===3 && topology.cy.edges('.cycle').length===3 && document.querySelector('#analysis').textContent.includes('Persistent')",
    "highlighted native cycle",
  );
  console.log(
    "Browser evidence:",
    await evaluate("document.querySelector('#analysis').innerText"),
  );
  await screenshot("topology");
  for (const [name, width, height] of [
    ["wide", 1920, 1080],
    ["laptop", 1366, 768],
    ["desktop", 1440, 1000],
    ["mobile", 390, 844],
  ]) {
    await send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await delay(300);
    for (const section of [
      "overview",
      "topology",
      "deadlocks",
      "processes",
      "threads",
      "events",
      "settings",
    ]) {
      await workspace(section);
      assert(
        await evaluate("document.documentElement.scrollWidth<=innerWidth"),
        name + " overflow in " + section,
      );
    }
    assert(
      await evaluate("document.documentElement.scrollWidth<=innerWidth"),
      name + " horizontal overflow",
    );
    const shot = await send("Page.captureScreenshot", { format: "png" });
    await writeFile(
      "build/dashboard-" + name + ".png",
      Buffer.from(shot.data, "base64"),
    );
  }
  await workspace("deadlocks");
  await click("reset");
  await evaluate("el('confirm').click()");
  await check(
    "demo.state==='stopped' && !sample().cycles.length",
    "reset acknowledged",
  );
  await workspace("topology");
  await check(
    "demo.state==='stopped' && !sample().cycles.length && !topology.cy.nodes('.cycle').length",
    "observed recovery",
  );
  started = false;
  await workspace("overview");
  await send("Network.enable");
  await send("Network.emulateNetworkConditions", {
    offline: true,
    latency: 0,
    downloadThroughput: 0,
    uploadThroughput: 0,
  });
  await check(
    "view.status.stale && !!sample() && !el('notice').hidden",
    "stale capture while API unreachable",
  );
  await send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput: -1,
  });
  await check("live()", "connection recovery");
  // Exercise the empty offline UI in this test tab without changing QNX or the collector.
  const fault = await send("Page.addScriptToEvaluateOnNewDocument", {
    source:
      "const originalFetch=window.fetch;window.fetch=(url,...args)=>url==='/api/snapshot'?Promise.reject(Error('Browser test: snapshot unavailable')):originalFetch(url,...args);",
  });
  await send("Page.reload", { ignoreCache: true });
  await check(
    "typeof view!=='undefined' && view?.status.state==='offline' && !sample() && !el('notice').hidden",
    "offline first load",
  );
  await send("Page.removeScriptToEvaluateOnNewDocument", {
    identifier: fault.identifier,
  });
  await send("Page.reload", { ignoreCache: true });
  await check(
    "typeof view!=='undefined' && live()",
    "restored live first load",
  );
  assert.deepEqual(exceptions, []);
  console.log(
    "Live graph, inspector, trigger, recovery and responsive widths passed.",
  );
} finally {
  if (started)
    await fetch(base + "/api/demo/reset", {
      method: "POST",
      headers: { "X-IPC-Lens": "dashboard" },
    }).catch(() => {});
  if (ws?.readyState === 1) {
    ws.send(JSON.stringify({ id: ++id, method: "Browser.close" }));
    ws.close();
  } else proc.kill();
}
