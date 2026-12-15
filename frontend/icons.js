const iconPaths = {
  overview: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  graph: "M9 3h6v5H9z M2 16h6v5H2z M16 16h6v5h-6z M12 8v4M5 16v-4h14v4",
  cycle: "M12 3l8 4v6q0 5-8 9-8-4-8-9V7z M12 8v5m0 3v.1",
  shield: "M12 3l8 4v6q0 5-8 9-8-4-8-9V7z M8 12l3 3 5-6",
  cpu: "M5 5h14v14H5z M9 9h6v6H9z M8 2v3m8-3v3M8 19v3m8-3v3M2 8h3m-3 8h3m14-8h3m-3 8h3",
  layers: "M3 8l9-5 9 5-9 5z M3 12l9 5 9-5 M3 16l9 5 9-5",
  threads: "M6 3v12m0 3a2 2 0 1 0 0 .1 M18 5a2 2 0 1 0 0 .1 M18 8v2q0 6-10 7",
  activity: "M2 13h5l3-9 4 16 3-9h5",
  settings: "M3 6h7m5 0h6M3 12h2m5 0h11M3 18h11m5 0h2 M10 4v4M7 10v4m10 2v4",
  target:
    "M12 2v5m0 10v5M2 12h5m10 0h5 M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0 M14 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0",
  terminal: "M3 5l7 7-7 7m9 0h9",
  compass: "M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0 M9 15l2-6 5-2-3 6z",
  play: "M6 3l14 9-14 9z",
  pause: "M8 5v14m8-14v14",
  bell: "M4 17h16l-2-4v-3a6 6 0 0 0-12 0v3z M10 20q2 2 4 0",
  arrow: "M4 12h15m-6-6 6 6-6 6",
  bars: "M5 20v-8m7 8V4m7 16V9",
  fit: "M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6",
  expand: "M14 3h7v7m0-7-8 8M3 14v7h7m-7 0 8-8",
  menu: "M3 6h18M3 12h18M3 18h18",
  inspect: "M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0m-1 5 6 6",
  clear: "M4 6h16m-13 0 1 15h8l1-15M9 3h6",
  bolt: "m13 2-9 12h7l-1 8 10-13h-7z",
};
function paintIcons(root = document) {
  for (const i of root.querySelectorAll("i[data-icon]:empty")) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    for (const [k, v] of Object.entries({
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "1.65",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
    }))
      svg.setAttribute(k, v);
    const path = document.createElementNS(svg.namespaceURI, "path");
    path.setAttribute("d", iconPaths[i.dataset.icon]);
    svg.append(path);
    i.append(svg);
  }
}
