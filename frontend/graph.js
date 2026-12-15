/* Stable elements keep dragged positions, selection, pan and zoom across polls. */
class Topology {
  constructor(onSelect) {
    this.positions = new Map();
    this.scope = "";
    this.alternate = false;
    this.cy = cytoscape({
      container: document.getElementById("graph"),
      minZoom: 0.12,
      maxZoom: 3.5,
      wheelSensitivity: 0.22,
      layout: { name: "preset" },
      style: [
        {
          selector: "node",
          style: {
            label: "data(label)",
            shape: "round-rectangle",
            width: 172,
            height: 62,
            "background-color": "#ffffff",
            "border-width": 1.5,
            "border-color": "#cbd5e1",
            color: "#0f172a",
            "font-family": '"IBM Plex Mono", Consolas, monospace',
            "font-size": 11,
            "text-wrap": "wrap",
            "text-valign": "center",
            "text-max-width": 158,
            "line-height": 1.45,
          },
        },
        {
          selector: "edge",
          style: {
            width: 1.75,
            "curve-style": "bezier",
            "line-color": "#64748b",
            "target-arrow-color": "#64748b",
            "target-arrow-shape": "triangle",
            "arrow-scale": 0.95,
          },
        },
        { selector: ".inferred", style: { "line-style": "dashed" } },
        {
          selector: "node.blocked",
          style: {
            "background-color": "#fffdf7",
            "border-color": "#d97706",
          },
        },
        { selector: ".dimmed", style: { opacity: 0.36 } },
        {
          selector: "edge:selected",
          style: {
            width: 3,
            "line-color": "#2563eb",
            "target-arrow-color": "#2563eb",
          },
        },
        {
          selector: "node.unresolved",
          style: {
            shape: "diamond",
            "border-style": "dashed",
            "background-color": "#fffbeb",
            "border-color": "#d97706",
            color: "#92400e",
          },
        },
        {
          selector: "edge.unresolved",
          style: {
            "line-style": "dotted",
            "line-color": "#d97706",
            "target-arrow-color": "#d97706",
          },
        },
        {
          selector: "node.cycle",
          style: {
            shape: "round-rectangle",
            "border-color": "#dc2626",
            "background-color": "#fef2f2",
            color: "#7f1d1d",
            "border-width": 2.25,
          },
        },
        {
          selector: "edge.cycle",
          style: {
            width: 2.5,
            "line-color": "#dc2626",
            "target-arrow-color": "#dc2626",
          },
        },
        {
          selector: "node:selected",
          style: {
            "overlay-opacity": 0.09,
            "overlay-color": "#2563eb",
            "overlay-padding": 6,
            "border-width": 2.5,
            "border-color": "#2563eb",
          },
        },
      ],
    });
    this.cy.on("tap", "node", (e) => {
      const pid = e.target.data("pid");
      if (pid) onSelect(pid);
    });
  }

  arrange(toggle = false) {
    if (toggle) this.alternate = !this.alternate;
    const circle = this.scope.startsWith("demo|")
      ? !this.alternate
      : this.alternate;
    this.cy
      .layout({
        name: circle ? "circle" : "concentric",
        animate: Boolean(this.motion && toggle),
        avoidOverlap: true,
        nodeDimensionsIncludeLabels: true,
        minNodeSpacing: 32,
        concentric: (n) => n.degree(),
        levelWidth: () => 1,
        padding: 34,
      })
      .run();
    this.fit();
  }
  fit() {
    if (!this.cy.nodes().length) return;
    this.cy.fit(this.cy.elements(), 36);
    if (this.cy.zoom() > 1.55) {
      this.cy.zoom(1.55);
      this.cy.center();
    }
  }

  update(snapshot, demo, filter, query, selected) {
    const processes = snapshot?.processes || [],
      waits = snapshot?.waits || [];
    const participants = new Set(waits.flatMap((w) => [w.source, w.target]));
    const search = (p) =>
      String(p.pid).includes(query) || p.name.toLowerCase().includes(query);
    const visible = processes.filter((p) => {
      if (query && !search(p)) return false;
      if (filter === "demo") return demo.includes(p.pid);
      if (filter === "cycle") return p.in_cycle;
      if (filter === "active")
        return p.threads.some((t) => ["RUNNING", "READY"].includes(t.state));
      if (filter === "blocked") return p.waits > 0;
      return filter === "all" || participants.has(p.pid) || Boolean(query);
    });
    const ids = new Set(visible.map((p) => p.pid));
    const desired = new Map();
    for (const p of visible) {
      const name = p.name.split("/").pop();
      const role = demo.indexOf(p.pid);
      desired.set("p" + p.pid, {
        group: "nodes",
        data: {
          id: "p" + p.pid,
          pid: p.pid,
          label:
            (p.in_cycle ? "⟳ " : "● ") +
            (role < 0 ? name : "Worker " + "ABC"[role]) +
            "\n" +
            p.pid +
            " · " +
            p.threads.length +
            "T · " +
            (p.in_cycle ? "CYCLE" : p.waits ? "WAIT" : "OBS"),
        },
        classes: p.in_cycle ? "cycle" : p.waits ? "blocked" : "",
      });
    }
    for (const w of waits) {
      if (!ids.has(w.source)) continue;
      const unresolved = w.evidence === "unresolved";
      if (!unresolved && !ids.has(w.target)) continue;
      const target = unresolved ? "u" + w.source + "-" + w.tid : "p" + w.target;
      if (unresolved)
        desired.set(target, {
          group: "nodes",
          data: { id: target, label: "Unresolved\n" + (w.blocked || "?") },
          classes: "unresolved",
        });
      const id = "w" + w.source + "-" + w.tid + "-" + target;
      desired.set(id, {
        group: "edges",
        data: { id, source: "p" + w.source, target, wait: w },
        classes: [
          w.in_cycle ? "cycle" : "",
          unresolved ? "unresolved" : "",
          w.inferred_tid !== null ? "inferred" : "",
        ].join(" "),
      });
    }
    const cy = this.cy,
      previous = cy.nodes().length;
    const viewportCenter = cy.extent();
    let index = 0;
    cy.batch(() => {
      cy.elements().forEach((e) => {
        if (!desired.has(e.id())) {
          if (e.isNode()) this.positions.set(e.id(), { ...e.position() });
          cy.remove(e);
        }
      });
      const items = [...desired.values()].sort(
        (a, b) => Number(a.group === "edges") - Number(b.group === "edges"),
      );
      for (const item of items) {
        let e = cy.getElementById(item.data.id);
        if (!e.length) {
          if (item.group === "nodes") {
            const angle = ++index * 2.4;
            item.position = this.positions.get(item.data.id) || {
              x:
                (viewportCenter.x1 + viewportCenter.x2) / 2 +
                110 * Math.cos(angle),
              y:
                (viewportCenter.y1 + viewportCenter.y2) / 2 +
                95 * Math.sin(angle),
            };
          }
          e = cy.add(item);
        } else if (e.isNode()) e.data("label", item.data.label);
        else e.data("wait", item.data.wait);
        e.classes(item.classes);
        if (e.isNode()) {
          if (e.data("pid") === selected) e.select();
          else e.unselect();
        }
      }
    });
    const focus = cy.getElementById("p" + selected);
    if (focus.length)
      cy.elements().difference(focus.closedNeighborhood()).addClass("dimmed");
    else if (cy.nodes(".cycle").length)
      cy.elements().not(".cycle").addClass("dimmed");
    // Forget departed processes but retain positions across scope changes.
    const live = new Set(processes.map((p) => "p" + p.pid));
    for (const k of this.positions.keys())
      if (!live.has(k)) this.positions.delete(k);
    const scope = filter + "|" + query;
    const scopeChanged = this.scope !== scope;
    this.scope = scope;
    if (desired.size && (!previous || scopeChanged)) this.arrange();
    return visible.length;
  }
}
