import { TOPOLOGY } from "./topology-data.js";
import { findServerItem, machines, routeFor, serverSearchItems } from "./server-fabric.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const { nodes, links, incidents, frames, notes, layers, cases } = TOPOLOGY;
const nodeById = new Map(nodes.map((n) => [n.id, n]));
const linkById = new Map(links.map((l) => [l.id, l]));
const incidentById = new Map(incidents.map((i) => [i.id, i]));
const layerName = new Map(layers.map((l) => [l.id, l.name]));

const STATUS_TEXT = { healthy: "健康", degraded: "降级", down: "严重" };
const KIND_STYLE = {
  请求路径: "request",
  调度: "schedule",
  PCIe: "pcie",
  NVLink: "nvlink",
  光链路: "optical",
  RDMA: "rdma",
};

const FILTERS = [
  { id: "all", name: "全部" },
  { id: "entry", name: "请求入口" },
  { id: "gateway", name: "AI 网关" },
  { id: "inference", name: "模型推理" },
  { id: "fabric", name: "高速互联" },
  { id: "abnormal", name: "仅异常" },
];

const state = {
  selectedId: null,
  query: "",
  layer: "all",
  active: 0,
  scroll: false,
  resultsOpen: false,
  serverId: null,
  serverPane: "machine",
};

const svg = document.getElementById("topo");
const detail = document.getElementById("detail");
const resultsEl = document.getElementById("results");
const search = document.getElementById("q");
const chipsEl = document.getElementById("chips");
const incidentEl = document.getElementById("incidents");
const statsEl = document.getElementById("stats");
const live = document.getElementById("live");

function el(name, attrs, parent) {
  const node = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attrs)) {
    if (value != null) node.setAttribute(key, value);
  }
  if (parent) parent.appendChild(node);
  return node;
}

function itemOf(id) {
  return nodeById.get(id) || linkById.get(id) || findServerItem(id) || null;
}

function isLink(item) {
  return Boolean(item?.from);
}

function norm(value) {
  return String(value || "").toLowerCase().replace(/\s+/g, "");
}

function haystack(item) {
  const incident = incidentById.get(item.incidentId);
  return norm([
    item.id,
    item.name,
    item.kind,
    layerName.get(item.layer),
    item.role,
    ...(item.lines || []),
    ...(item.symptoms || []),
    incident?.title,
    incident?.impact,
    incident?.detail,
    item.timing?.symptom,
    item.timing?.bottleneck === "request" ? "请求瓶颈 慢请求 请求耗时" : "",
    item.timing?.bottleneck === "ttft" ? "TTFT瓶颈 慢TTFT 首token 首 token" : "",
    ...(item.marks || []).flatMap((mark) => [mark.text, mark.cause, mark.kind]),
  ].filter(Boolean).join("\n"));
}

function itemLayers(item) {
  if (!isLink(item)) return [item.layer];
  return [item.layer, nodeById.get(item.from)?.layer, nodeById.get(item.to)?.layer].filter(Boolean);
}

function passes(item) {
  if (state.layer === "abnormal") {
    if (item.status === "healthy") return false;
  } else if (state.layer !== "all" && !itemLayers(item).includes(state.layer)) {
    return false;
  }
  if (state.query && !haystack(item).includes(norm(state.query))) return false;
  return true;
}

function filtering() {
  return state.layer !== "all" || state.query.length > 0;
}

function relatedIds(id) {
  const set = new Set([id]);
  const node = nodeById.get(id);
  const link = linkById.get(id);
  if (node) {
    for (const item of links) {
      if (item.from === id || item.to === id) {
        set.add(item.id);
        set.add(item.from);
        set.add(item.to);
      }
    }
    for (const related of node.related || []) set.add(related);
  }
  if (link) {
    set.add(link.from);
    set.add(link.to);
  }
  return set;
}

function matches() {
  const q = norm(state.query);
  if (!q && state.layer === "all") return [];
  const found = [...nodes, ...links, ...serverSearchItems()].filter(passes);
  const rank = { down: 0, degraded: 1, healthy: 2 };
  const score = (item) => {
    if (!q) return 3;
    const name = norm([item.name, ...(item.lines || [])].join(" "));
    const symptoms = norm((item.symptoms || []).join(" "));
    if (name.includes(q)) return 0;
    if (symptoms.includes(q)) return 1;
    return 2;
  };
  found.sort((a, b) => score(a) - score(b) || rank[a.status] - rank[b.status]);
  return found;
}

function anchor(id, side, port = 0.5) {
  const node = nodeById.get(id);
  const p = port ?? 0.5;
  if (side === "left") return [node.x, node.y + node.h * p];
  if (side === "right") return [node.x + node.w, node.y + node.h * p];
  if (side === "top") return [node.x + node.w * p, node.y];
  return [node.x + node.w * p, node.y + node.h];
}

function pathOf(link) {
  if (link.route === "points") {
    return link.points.map((p, i) => `${i === 0 ? "M" : "L"}${p[0]} ${p[1]}`).join(" ");
  }
  const [x1, y1] = anchor(link.from, link.fromSide, link.fromPort);
  const [x2, y2] = anchor(link.to, link.toSide, link.toPort);
  if (link.route === "h") {
    const midX = link.midX ?? (x1 + x2) / 2;
    return `M ${x1} ${y1} H ${midX} V ${y2} H ${x2}`;
  }
  if (link.route === "v") {
    const midY = link.midY ?? (y1 + y2) / 2;
    return `M ${x1} ${y1} V ${midY} H ${x2} V ${y2}`;
  }
  return `M ${x1} ${y1} L ${x2} ${y2}`;
}

function visualClass(item, base) {
  const classes = [base, `status-${item.status}`];
  if (item.layer) classes.push(`layer-${item.layer}`);
  if (item.kind) classes.push(`kind-${KIND_STYLE[item.kind] || "other"}`);
  if (item.timing?.bottleneck) classes.push(`bn-${item.timing.bottleneck}`);
  if (state.selectedId) {
    const related = relatedIds(state.selectedId);
    if (item.id === state.selectedId) classes.push("is-selected");
    else if (related.has(item.id)) classes.push("is-neighbor");
    else if (filtering() && !passes(item)) classes.push("is-dim");
    else classes.push("is-quiet");
  } else if (filtering() && !passes(item)) {
    classes.push("is-dim");
  }
  return classes.join(" ");
}

function lineCenters(height, count) {
  if (count === 1) return [height / 2];
  if (count === 2) return [height * 0.36, height * 0.72];
  return [height * 0.28, height * 0.52, height * 0.76];
}

function formatMs(ms) {
  if (ms == null) return "—";
  if (ms >= 1000) {
    const seconds = ms / 1000;
    const text = seconds >= 10 ? seconds.toFixed(0) : seconds.toFixed(1);
    return `${text.replace(/\.0$/, "")}s`;
  }
  return `${Math.round(ms)}ms`;
}

function textWidth(value) {
  return [...value].reduce((sum, ch) => sum + (ch.charCodeAt(0) > 255 ? 12 : 6.6), 0);
}

function inlineMarks(item) {
  return (item.marks || []).filter((mark) => mark.draw !== false && !mark.at);
}

function drawPill(parent, text, kind, x, y, anchor = "start") {
  const width = textWidth(text) + 14;
  const left = anchor === "middle" ? x - width / 2 : x - 4;
  el("rect", {
    x: left,
    y: y - 9,
    width,
    height: 18,
    rx: 4,
    class: `metric-bg bn-${kind}`,
  }, parent);
  const label = el("text", {
    x,
    y,
    "text-anchor": anchor,
    "dominant-baseline": "middle",
    "font-size": 11,
    "font-weight": 700,
    class: `metric bn-${kind}`,
  }, parent);
  label.textContent = text;
  return width;
}

function renderSvg() {
  if (state.serverId) {
    renderMachine();
    return;
  }
  svg.setAttribute("viewBox", "0 0 1280 430");
  svg.replaceChildren();

  const defs = el("defs", {}, svg);
  const marker = el("marker", {
    id: "arrow",
    viewBox: "0 0 10 10",
    refX: "8",
    refY: "5",
    markerWidth: "7",
    markerHeight: "7",
    orient: "auto-start-reverse",
  }, defs);
  el("path", { d: "M 0 1.2 L 9 5 L 0 8.8 Z", fill: "context-stroke" }, marker);

  el("rect", { x: 0, y: 0, width: 1280, height: 780, class: "board" }, svg);

  for (const frame of frames) {
    if (frame.tone === "fabric" || frame.tone === "spine") continue;
    const g = el("g", { class: `frame tone-${frame.tone}` }, svg);
    el("rect", { x: frame.x, y: frame.y, width: frame.w, height: frame.h, rx: 14 }, g);
    if (frame.title) {
      el("text", {
        x: frame.x + 14,
        y: frame.y + 20,
        "font-size": 13,
        "font-weight": 700,
      }, g).textContent = frame.title;
    }
  }

  const ranked = [...links].sort((a, b) => {
    const rank = { healthy: 0, degraded: 1, down: 2 };
    return rank[a.status] - rank[b.status];
  });

  for (const link of ranked) {
    const fromNode = nodeById.get(link.from);
    const toNode = nodeById.get(link.to);
    if (!fromNode || !toNode || fromNode.layer === "fabric" || toNode.layer === "fabric") continue;
    const g = el("g", {
      id: `item-${link.id}`,
      class: visualClass(link, "link"),
      tabindex: "0",
      role: "button",
      "data-id": link.id,
      "data-type": "link",
      "aria-label": `${link.name}，${STATUS_TEXT[link.status]}，${timingLabel(link)}`,
    }, svg);
    const d = pathOf(link);
    el("path", { d, class: "hit" }, g);
    const wire = el("path", { d, class: "wire" }, g);
    el("path", { d, class: "wire flow" }, g);
    const showArrow = link.arrow !== false && (link.kind === "请求路径" || link.kind === "调度");
    if (showArrow) wire.setAttribute("marker-end", "url(#arrow)");
    for (const mark of link.marks || []) {
      if (!mark.at) continue;
      drawPill(g, mark.text, mark.kind, mark.at[0], mark.at[1], "middle");
    }
    el("title", {}, g).textContent = `${link.name} · ${STATUS_TEXT[link.status]} · ${timingLabel(link)}`;
  }

  for (const node of nodes) {
    if (node.layer === "fabric") continue;
    const g = el("g", {
      id: `item-${node.id}`,
      class: visualClass(node, "node"),
      tabindex: "0",
      role: "button",
      "data-id": node.id,
      "data-type": "node",
      "aria-label": `${node.name}，${layerName.get(node.layer)}，${STATUS_TEXT[node.status]}，${timingLabel(node)}`,
    }, svg);
    const clipId = `clip-${node.id}`;
    const clip = el("clipPath", { id: clipId }, defs);
    el("rect", { x: node.x, y: node.y, width: node.w, height: node.h, rx: 8 }, clip);
    el("rect", {
      x: node.x,
      y: node.y,
      width: node.w,
      height: node.h,
      rx: 8,
      class: "shape",
    }, g);
    const pills = inlineMarks(node);
    const ringKind = node.timing?.bottleneck || pills[0]?.kind;
    if (ringKind) {
      el("rect", {
        x: node.x - 4,
        y: node.y - 4,
        width: node.w + 8,
        height: node.h + 8,
        rx: 11,
        class: `bn-ring bn-${ringKind}`,
      }, g);
    }
    el("rect", {
      x: node.x + 1.5,
      y: node.y + 7,
      width: 3,
      height: Math.max(8, node.h - 14),
      rx: 1.5,
      class: "accent",
    }, g);
    const lines = node.lines || [node.name];
    const rowCount = pills.length ? Math.max(...pills.map((mark) => mark.row || 0)) + 1 : 0;
    const centers = lineCenters(node.h, pills.length ? rowCount + 1 : lines.length);
    const title = el("text", {
      x: node.x + (node.w < 120 ? 8 : 12),
      y: node.y + centers[0],
      "font-size": node.w < 120 ? 11 : 13,
      "font-weight": 700,
      class: "label",
      "dominant-baseline": "middle",
      "clip-path": `url(#${clipId})`,
    }, g);
    title.textContent = lines[0];
    if (pills.length) {
      const rows = new Map();
      for (const mark of pills) {
        const row = mark.row || 0;
        if (!rows.has(row)) rows.set(row, []);
        rows.get(row).push(mark);
      }
      for (const [row, marks] of rows) {
        let x = node.x + (node.w < 120 ? 8 : 12);
        const maxRight = node.x + node.w - 16;
        for (const mark of marks) {
          const width = textWidth(mark.text) + 14;
          if (x + width > maxRight + 8) break;
          drawPill(g, mark.text, mark.kind, x, node.y + centers[row + 1]);
          x += width + 6;
        }
      }
    } else {
      lines.slice(1).forEach((text, index) => {
        const t = el("text", {
          x: node.x + (node.w < 120 ? 8 : 12),
          y: node.y + centers[index + 1],
          "font-size": 11,
          class: "sub",
          "dominant-baseline": "middle",
          "clip-path": `url(#${clipId})`,
        }, g);
        t.textContent = text;
      });
    }
    el("circle", {
      cx: node.x + node.w - 11,
      cy: node.y + 12,
      r: 3.4,
      class: "dot",
    }, g);
    el("title", {}, g).textContent = `${node.name} · ${STATUS_TEXT[node.status]} · ${timingLabel(node)}`;
  }

  const labelLayer = el("g", { class: "labels" }, svg);
  for (const link of links) {
    if (!link.label || !link.labelAt) continue;
    const [x, y] = link.labelAt;
    const width = [...link.label].reduce((sum, ch) => sum + (ch.charCodeAt(0) > 255 ? 12 : 6.6), 16);
    el("rect", {
      x: x - width / 2,
      y: y - 11,
      width,
      height: 18,
      rx: 9,
      class: "pill",
    }, labelLayer);
    const text = el("text", {
      x,
      y: y + 1,
      "text-anchor": "middle",
      "dominant-baseline": "middle",
      "font-size": 11,
      "font-weight": 700,
    }, labelLayer);
    text.textContent = link.label;
  }

  drawServerCards();

  const noteLayer = el("g", { class: "notes" }, svg);
  for (const note of notes) {
    const text = el("text", {
      x: note.x,
      y: note.y,
      "text-anchor": "middle",
      "font-size": 12,
    }, noteLayer);
    text.textContent = note.text;
  }
}

function drawServerCards() {
  const cards = [
    {
      id: "srv-a",
      x: 18,
      y: 340,
      w: 610,
      h: 72,
      title: "GPU 服务器 A",
      sub: "显存 94% · 上联带宽低于标称",
      hint: "点进整机：Socket、PCIe、PPU",
    },
    {
      id: "srv-b",
      x: 652,
      y: 340,
      w: 610,
      h: 72,
      title: "GPU 服务器 B",
      sub: "同一套机器，带宽都在标称上",
      hint: "点进整机看 Socket 0 / Socket 1",
    },
  ];
  for (const card of cards) {
    const g = el("g", {
      id: `item-${card.id}`,
      class: "node server-card",
      tabindex: "0",
      role: "button",
      "data-id": card.id,
      "aria-label": `${card.title}，${card.sub}`,
    }, svg);
    el("rect", { x: card.x, y: card.y, width: card.w, height: card.h, rx: 10, class: "shape" }, g);
    el("text", {
      x: card.x + 16,
      y: card.y + 24,
      "font-size": 15,
      "font-weight": 700,
      class: "label",
    }, g).textContent = card.title;
    el("text", {
      x: card.x + 16,
      y: card.y + 44,
      "font-size": 12,
      class: "sub",
    }, g).textContent = card.sub;
    el("text", {
      x: card.x + 16,
      y: card.y + 62,
      "font-size": 11,
      class: "sub",
    }, g).textContent = card.hint;
  }
}

function machineAnchor(node, toward) {
  const cx = node.x + node.w / 2;
  const cy = node.y + node.h / 2;
  if (!toward) return [cx, cy];
  const tx = toward.x + toward.w / 2;
  const ty = toward.y + toward.h / 2;
  if (Math.abs(tx - cx) > Math.abs(ty - cy)) {
    return tx > cx ? [node.x + node.w, cy] : [node.x, cy];
  }
  return ty > cy ? [cx, node.y + node.h] : [cx, node.y];
}

function renderMachine() {
  const machine = machines[state.serverId];
  const pane = state.serverPane;
  svg.setAttribute("viewBox", pane === "machine" ? "0 0 1400 680" : "0 0 1400 520");
  svg.replaceChildren();
  el("rect", { x: 0, y: 0, width: 1400, height: 640, class: "board" }, svg);

  const panes = [
    ["machine", "整机"],
    ["nvlink", "NVLink"],
    ["uplink", "光模块与 RoCE"],
  ];
  panes.forEach(([id, label], index) => {
    const g = el("g", {
      class: `pane-chip ${pane === id ? "is-on" : ""}`,
      "data-pane": id,
      tabindex: "0",
      role: "button",
    }, svg);
    el("rect", { x: 150 + index * 150, y: 8, width: 140, height: 26, rx: 13 }, g);
    el("text", {
      x: 220 + index * 150,
      y: 25,
      "text-anchor": "middle",
      "font-size": 12,
      "font-weight": 700,
    }, g).textContent = label;
  });
  const back = el("g", { class: "pane-chip", "data-back": "1", tabindex: "0", role: "button" }, svg);
  el("rect", { x: 12, y: 8, width: 120, height: 26, rx: 13 }, back);
  el("text", { x: 72, y: 25, "text-anchor": "middle", "font-size": 12, "font-weight": 700 }, back).textContent = "返回总览";

  if (pane === "machine") {
    for (const frame of [
      [12, 44, 700, 450, "Socket 0"],
      [720, 44, 668, 450, "Socket 1"],
    ]) {
      const g = el("g", { class: "frame tone-fabric" }, svg);
      el("rect", { x: frame[0], y: frame[1], width: frame[2], height: frame[3], rx: 14 }, g);
      el("text", { x: frame[0] + 16, y: frame[1] + 20, "font-size": 14, "font-weight": 700 }, g).textContent = frame[4];
    }
  }

  const visibleNodes = machine.nodes.filter((node) => shownInPane(node, pane)).map((node) => ({ ...node }));
  const visibleLinks = machine.links.filter((link) => shownInPane(link, pane));
  const byId = new Map(visibleNodes.map((node) => [node.id, node]));
  if (pane === "nvlink") layoutNvlink(visibleNodes);
  if (pane === "uplink") layoutUplink(visibleNodes);

  for (const link of visibleLinks) {
    const from = byId.get(link.from);
    const to = byId.get(link.to);
    if (!from || !to) continue;
    const [x1, y1] = machineAnchor(from, to);
    const [x2, y2] = machineAnchor(to, from);
    const g = el("g", {
      id: `item-${link.id}`,
      class: `link status-${link.status} kind-${link.kind === "NVLink" ? "nvlink" : link.kind === "RDMA" ? "rdma" : link.kind === "光链路" ? "optical" : "pcie"} ${link.low ? "is-low" : ""}`,
      tabindex: "0",
      role: "button",
      "data-id": link.id,
    }, svg);
    const d = link.lane === "bond"
      ? `M ${x1} ${y1} C ${x1} ${(y1 + y2) / 2}, ${x2} ${(y1 + y2) / 2}, ${x2} ${y2}`
      : `M ${x1} ${y1} L ${x2} ${y2}`;
    el("path", { d, class: "hit" }, g);
    el("path", { d, class: "wire" }, g);
    el("path", { d, class: "wire flow" }, g);
    if (link.shownGb != null) {
      const label = `${link.shownGb} GB/s`;
      const host = from.kind === "DDR" ? from : to.kind === "DDR" ? to : null;
      el("text", {
        x: host ? host.x + host.w / 2 : (x1 + x2) / 2 + 8,
        y: host ? host.y - 7 : (y1 + y2) / 2,
        "text-anchor": host ? "middle" : "start",
        "font-size": 10,
        "font-weight": 700,
        class: link.low ? "bw-low" : "bw-ok",
      }, g).textContent = label;
    }
  }

  for (const node of visibleNodes) {
    const g = el("g", {
      id: `item-${node.id}`,
      class: `node machine-node layer-fabric ${node.emphasize ? "is-hot" : ""} ${state.selectedId === node.id ? "is-selected" : ""}`,
      tabindex: "0",
      role: "button",
      "data-id": node.id,
      "aria-label": node.name,
    }, svg);
    el("rect", {
      x: node.x, y: node.y, width: node.w, height: node.h, rx: 6, class: "shape",
    }, g);
    const lines = node.lines || [node.name];
    lines.forEach((text, index) => {
      el("text", {
        x: node.x + node.w / 2,
        y: node.y + (lines.length === 1 ? node.h / 2 : 16 + index * 14),
        "text-anchor": "middle",
        "dominant-baseline": "middle",
        "font-size": node.h < 30 ? 10 : 12,
        "font-weight": index === 0 ? 700 : 500,
        class: index === 0 ? "label" : "sub",
      }, g).textContent = text;
    });
    if (node.ports) {
      node.ports.forEach((port, index) => {
        const hot = node.hotPorts.includes(port);
        el("text", {
          x: node.x + 18 + index * 50,
          y: node.y + node.h - 14,
          "font-size": 10,
          "font-weight": hot ? 700 : 500,
          class: hot ? "port-hot" : "sub",
        }, g).textContent = port;
      });
    }
  }

  el("text", {
    x: 700,
    y: pane === "machine" ? 660 : 500,
    "text-anchor": "middle",
    "font-size": 12,
    class: "sub",
  }, svg).textContent = `${machine.title} · 样例 · 线旁是当前带宽，只有低于这条线画出的标称才标黄`;
}

function shownInPane(item, pane) {
  if (pane === "nvlink") return item.pane === "nvlink" || item.kind === "PPU";
  if (pane === "uplink") return item.pane === "uplink" || item.kind === "CX6";
  return (item.pane || "machine") === "machine";
}

function layoutNvlink(list) {
  list.filter((node) => node.kind === "PPU").forEach((node, index) => {
    const col = index % 4;
    const row = Math.floor(index / 4);
    node.x = 180 + col * 260;
    node.y = 120 + row * 160;
    node.w = 140;
    node.h = 48;
  });
}

function layoutUplink(list) {
  const order = ["CX6", "光模块", "交换机"];
  list.forEach((node) => {
    const index = order.indexOf(node.kind);
    if (index < 0) return;
    node.x = 280 + index * 320;
    node.y = 180;
    node.w = 180;
    node.h = 64;
  });
}

function statusPill(status) {
  return `<span class="pill status-${status}">${STATUS_TEXT[status]}</span>`;
}

function timingLabel(item) {
  const timing = item.timing;
  const extra = (item.marks || []).map((mark) => mark.text).join("，");
  const base = timing
    ? `请求耗时 ${formatMs(timing.requestMs)}，TTFT ${formatMs(timing.ttftMs)}`
    : "请求耗时 —，TTFT —";
  return extra ? `${base}，${extra}` : base;
}

function timingBlock(item) {
  const timing = item.timing;
  const symptom = timing?.symptom
    || ((item.marks || []).length
      ? "这一跳的请求耗时和 TTFT 没有单列，性能标签在下面。"
      : "这一跳没有单独的耗时采样。慢请求看在线推理队列，慢 TTFT 看连续批处理。");
  const tag = timing?.bottleneck === "request"
    ? `<p class="timing-tag bn-request">请求瓶颈 · 慢请求样例</p>`
    : timing?.bottleneck === "ttft"
      ? `<p class="timing-tag bn-ttft">TTFT 瓶颈 · 慢首 token 样例</p>`
      : "";
  return `
    <section class="timing">
      <h3>耗时（样例）</h3>
      ${tag}
      <p class="timing-nums">请求耗时 <b>${formatMs(timing?.requestMs)}</b> · TTFT <b>${formatMs(timing?.ttftMs)}</b></p>
      <p>${escapeHtml(symptom)}</p>
    </section>
  `;
}

function bandwidthBlock(item) {
  if (item.shownGb == null) {
    if (item.from) {
      return `<section class="timing"><h3>带宽（样例）</h3><p>这条线没有单列当前带宽，所以不会因为带宽被标成降级。</p></section>`;
    }
    return "";
  }
  const low = item.low;
  return `
    <section class="timing">
      <h3>带宽（样例）</h3>
      <p class="timing-tag ${low ? "severity-degraded" : ""}">${low ? "低于标称" : "未低于标称"}</p>
      <p class="timing-nums">当前 <b>${item.shownGb} GB/s</b> · 这条线按 <b>${item.carriesGb} GB/s</b> 画出</p>
      <p>${low ? "当前带宽低于这条线画出的标称，所以标成降级。" : "当前带宽没有低于标称，所以这条线不标降级。"}</p>
    </section>
  `;
}

function marksBlock(item) {
  const marks = (item.marks || []).filter((mark) => mark.kind !== "request" && mark.kind !== "ttft");
  if (!marks.length) return "";
  return `
    <section class="timing">
      <h3>性能标签（样例）</h3>
      ${marks.map((mark) => `
        <p class="timing-tag bn-${mark.kind}">${escapeHtml(mark.text)}</p>
        <p>${escapeHtml(mark.cause)}</p>
      `).join("")}
    </section>
  `;
}

function renderDetail() {
  const item = itemOf(state.selectedId);
  if (!item) {
    const down = nodes.filter((n) => n.status === "down").length;
    const degraded = nodes.filter((n) => n.status === "degraded").length;
    detail.innerHTML = `
      <div class="detail-kicker">先看全图，再往下查</div>
      <h2>这条链路怎么读</h2>
      <p class="lead">总览从左到右是请求路径，只放已经越线的 SLI。整机、PCIe、NVLink、光模块和 RoCE 在点进 GPU 服务器之后。这是样例，不是实时集群。</p>
      <ol class="steps">
        <li><b>请求入口</b>谁在调用：客服、Copilot、开放平台、夜间作业。</li>
        <li><b>AI 网关</b>接入、鉴权、令牌桶限流，再按模型把流量分开。</li>
        <li><b>模型推理</b>在线队列和批处理队列汇入连续批处理，再落到 SGLang 或 vLLM。</li>
        <li><b>越线 SLI</b>字标在对应的那一跳上：慢请求、慢 TTFT、TPOT、P99、KV、prefill 挤占和 429 重试放大。这些字不靠颜色分级。</li>
        <li><b>机器</b>点下方的 GPU 服务器。里面是 Socket、NUMA、DDR、IOD、Root Port、PCIe Switch、PPU、NVMe、RAID、CX6 和 BOND。NVLink、光模块和 RoCE 从机器页进入。</li>
      </ol>
      <p class="lead">当前样例里有 <b>${degraded}</b> 个降级组件、<b>${down}</b> 个严重组件。黄是降级，红是故障，深红是严重。点图上的节点或连线，或搜「429」「光功率」「慢请求」「TTFT」。</p>
    `;
    return;
  }

  const incident = incidentById.get(item.incidentId);
  const layer = layerName.get(item.layer) || "跨层";
  const neighbors = neighborEntries(item);
  detail.innerHTML = `
    <div class="detail-top">
      ${statusPill(item.status)}
      <span class="meta">${layer} · ${item.kind}</span>
      <button type="button" class="text-btn" id="clear">清除</button>
    </div>
    <h2>${escapeHtml(item.name)}</h2>
    ${item.serverId ? bandwidthBlock(item) : timingBlock(item)}
    ${item.serverId ? "" : marksBlock(item)}
    ${incident ? incidentBlock(incident) : ""}
    <section>
      <h3>职责</h3>
      <p>${escapeHtml(item.role)}</p>
    </section>
    <section>
      <h3>典型故障现象</h3>
      <ul class="symptoms">
        ${item.symptoms.map((s) => `<li>${escapeHtml(s)}</li>`).join("")}
      </ul>
    </section>
    <section>
      <h3>${isLink(item) ? "两端" : "相邻组件"}</h3>
      <div class="neighbors">
        ${neighbors.map(neighborButton).join("") || "<p class=\"muted\">没有相邻组件</p>"}
      </div>
    </section>
  `;
  detail.querySelector("#clear").addEventListener("click", () => select(null));
  detail.querySelectorAll("[data-jump]").forEach((button) => {
    button.addEventListener("click", () => select(button.dataset.jump, true));
  });
}

function incidentBlock(incident) {
  return `
    <section class="incident status-${incident.status}">
      <h3>样例事件 · 不是实时告警</h3>
      <p class="incident-title">${escapeHtml(incident.title)}</p>
      <p class="meta">${escapeHtml(incident.time)}</p>
      <p>${escapeHtml(incident.detail)}</p>
      <p class="impact">影响：${escapeHtml(incident.impact)}</p>
    </section>
  `;
}

function neighborEntries(item) {
  if (item.serverId) {
    const machine = machines[item.serverId];
    if (isLink(item)) {
      return [item.from, item.to].map((id) => {
        const node = machine.nodes.find((entry) => entry.id === id);
        return { id, name: node.name, status: node.status, kind: node.kind, via: "端点" };
      });
    }
    const entries = [];
    for (const link of machine.links) {
      if (link.from !== item.id && link.to !== item.id) continue;
      const otherId = link.from === item.id ? link.to : link.from;
      const other = machine.nodes.find((entry) => entry.id === otherId);
      entries.push({ id: link.id, name: link.name, status: link.status, kind: "连线", via: link.kind });
      if (other) entries.push({ id: other.id, name: other.name, status: other.status, kind: other.kind, via: "相连" });
    }
    return entries;
  }
  if (isLink(item)) {
    return [item.from, item.to].map((id) => {
      const node = nodeById.get(id);
      return { id, name: node.name, status: node.status, kind: node.kind, via: "端点" };
    });
  }
  const entries = [];
  const seen = new Set();
  for (const link of links) {
    if (link.from !== item.id && link.to !== item.id) continue;
    const otherId = link.from === item.id ? link.to : link.from;
    entries.push({
      id: link.id,
      name: link.name,
      status: link.status,
      kind: "连线",
      via: link.kind,
    });
    if (!seen.has(otherId)) {
      seen.add(otherId);
      const other = nodeById.get(otherId);
      entries.push({ id: otherId, name: other.name, status: other.status, kind: other.kind, via: "相连" });
    }
  }
  for (const id of item.related || []) {
    if (seen.has(id)) continue;
    seen.add(id);
    const other = nodeById.get(id);
    entries.push({ id, name: other.name, status: other.status, kind: other.kind, via: "落地占用" });
  }
  const rank = { down: 0, degraded: 1, healthy: 2 };
  entries.sort((a, b) => rank[a.status] - rank[b.status] || a.via.localeCompare(b.via, "zh"));
  return entries;
}

function neighborButton(entry) {
  return `<button type="button" class="neighbor status-${entry.status}" data-jump="${escapeHtml(entry.id)}">
    <span class="dot"></span>
    <span>
      <strong>${escapeHtml(entry.name)}</strong>
      <small>${escapeHtml(entry.via)} · ${escapeHtml(entry.kind)} · ${STATUS_TEXT[entry.status]}</small>
    </span>
  </button>`;
}

function snippet(item) {
  const q = norm(state.query);
  if (!q) return `${item.kind} · ${layerName.get(item.layer) || "跨层"}`;
  const symptom = (item.symptoms || []).find((s) => norm(s).includes(q));
  if (symptom) return symptom;
  const mark = (item.marks || []).find((itemMark) => norm(`${itemMark.text}${itemMark.cause}`).includes(q));
  if (mark) return mark.cause;
  const incident = incidentById.get(item.incidentId);
  if (incident && norm(`${incident.title}${incident.detail}`).includes(q)) return incident.title;
  if (norm(item.role).includes(q)) return item.role.slice(0, 36);
  return `${item.kind} · ${layerName.get(item.layer) || "跨层"}`;
}

function renderResults() {
  const found = matches();
  const show = state.resultsOpen && state.query.length > 0;
  if (!show) {
    resultsEl.hidden = true;
    resultsEl.innerHTML = "";
    return;
  }
  resultsEl.hidden = false;
  if (!found.length) {
    resultsEl.innerHTML = `<li class="empty">没有匹配。可以试「掉卡」「429」「光功率」「NVLink」。</li>`;
    return;
  }
  if (state.active >= found.length) state.active = 0;
  const visible = found.slice(0, 12);
  resultsEl.innerHTML = visible.map((item, index) => `
    <li>
      <button type="button" class="hit ${index === state.active ? "is-active" : ""}" data-pick="${escapeHtml(item.id)}">
        <span class="dot status-${item.status}"></span>
        <span>
          <strong>${escapeHtml(item.name)}</strong>
          <small>${escapeHtml(snippet(item))}</small>
        </span>
        <em>${isLink(item) ? "连线" : "节点"}</em>
      </button>
    </li>
  `).join("") + (found.length > 12 ? `<li class="more">还有 ${found.length - 12} 条，缩小关键词再看</li>` : "");
  resultsEl.querySelectorAll("[data-pick]").forEach((button) => {
    button.addEventListener("click", () => {
      state.resultsOpen = false;
      select(button.dataset.pick, true);
    });
  });
}

function renderChrome() {
  chipsEl.querySelectorAll("button").forEach((button) => {
    const on = button.dataset.layer === state.layer;
    button.classList.toggle("is-on", on);
    button.setAttribute("aria-pressed", String(on));
  });
  incidentEl.querySelectorAll("button").forEach((button) => {
    button.classList.toggle("is-on", button.dataset.focus === state.selectedId);
  });
  document.getElementById("cases").querySelectorAll("button").forEach((button) => {
    button.classList.toggle("is-on", button.dataset.focus === state.selectedId);
  });
  const visibleNodes = nodes.filter((node) => !filtering() || passes(node)).length;
  const bad = nodes.filter((node) => node.status !== "healthy").length;
  statsEl.textContent = filtering()
    ? `筛选后可见 ${visibleNodes} / ${nodes.length} 个节点`
    : `${nodes.length} 个节点 · ${links.length} 条连线 · ${bad} 个异常`;
}

function render() {
  renderSvg();
  renderDetail();
  renderResults();
  renderChrome();
  if (state.scroll && state.selectedId) {
    const target = document.getElementById(`item-${state.selectedId}`);
    target?.scrollIntoView({ block: "nearest", inline: "nearest" });
    if (window.matchMedia("(max-width: 1100px)").matches) {
      detail.scrollIntoView({ block: "nearest" });
    }
    state.scroll = false;
  }
}

function select(id, scroll = false) {
  const route = routeFor(id);
  if (route?.enter) {
    const current = itemOf(id);
    const stay = state.serverId === route.server && current && shownInPane(current, state.serverPane);
    state.serverId = route.server;
    state.serverPane = stay ? state.serverPane : (route.pane || "machine");
    state.selectedId = route.focus;
    state.scroll = scroll;
    state.resultsOpen = false;
    history.replaceState(null, "", `#${encodeURIComponent(id)}`);
    live.textContent = `已进入${route.server === "srv-a" ? "服务器 A" : "服务器 B"}`;
    render();
    return;
  }
  state.serverId = null;
  state.serverPane = "machine";
  state.selectedId = id;
  state.scroll = scroll;
  const next = id ? `#${encodeURIComponent(id)}` : location.pathname + location.search;
  history.replaceState(null, "", next);
  const item = itemOf(id);
  live.textContent = item ? `已定位到${item.name}，状态${STATUS_TEXT[item.status]}` : "已清除选择";
  render();
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function bind() {
  chipsEl.innerHTML = FILTERS.map((filter) => `
    <button type="button" data-layer="${filter.id}" aria-pressed="false">${filter.name}</button>
  `).join("");
  chipsEl.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    state.layer = button.dataset.layer;
    state.active = 0;
    render();
  });

  const caseEl = document.getElementById("cases");
  caseEl.innerHTML = cases.map((item) => `
    <button type="button" class="case-chip bn-${item.kind}" data-focus="${item.focus}">
      <strong>${escapeHtml(item.title)}</strong>
      <small>${escapeHtml(item.summary)}</small>
    </button>
  `).join("");
  caseEl.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    select(button.dataset.focus, true);
  });

  incidentEl.innerHTML = incidents.map((incident) => `
    <button type="button" class="incident-chip status-${incident.status}" data-focus="${incident.focus}">
      <span class="dot"></span>
      <span>
        <strong>${escapeHtml(incident.title)}</strong>
        <small>${escapeHtml(incident.time)} · ${escapeHtml(incident.impact)}</small>
      </span>
    </button>
  `).join("");
  incidentEl.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    select(button.dataset.focus, true);
  });

  document.getElementById("reset").addEventListener("click", () => {
    state.layer = "all";
    state.query = "";
    state.active = 0;
    state.resultsOpen = false;
    search.value = "";
    select(null);
  });

  search.addEventListener("input", () => {
    state.query = search.value.trim();
    state.active = 0;
    state.resultsOpen = state.query.length > 0;
    render();
  });
  search.addEventListener("keydown", (event) => {
    if (event.isComposing || event.keyCode === 229) return;
    const found = matches().slice(0, 12);
    if (event.key === "ArrowDown" && found.length) {
      event.preventDefault();
      state.active = Math.min(state.active + 1, found.length - 1);
      renderResults();
    } else if (event.key === "ArrowUp" && found.length) {
      event.preventDefault();
      state.active = Math.max(state.active - 1, 0);
      renderResults();
    } else if (event.key === "Enter" && found[state.active]) {
      event.preventDefault();
      state.resultsOpen = false;
      select(found[state.active].id, true);
    } else if (event.key === "Escape") {
      state.query = "";
      state.resultsOpen = false;
      search.value = "";
      select(null);
    }
  });

  svg.addEventListener("click", (event) => {
    const pane = event.target.closest("[data-pane]");
    if (pane && svg.contains(pane)) {
      state.serverPane = pane.dataset.pane;
      state.selectedId = null;
      render();
      return;
    }
    if (event.target.closest("[data-back]")) {
      state.serverId = null;
      state.serverPane = "machine";
      select(null);
      return;
    }
    const target = event.target.closest("[data-id]");
    if (!target || !svg.contains(target)) {
      if (!state.serverId) select(null);
      return;
    }
    select(target.dataset.id, false);
  });
  svg.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const target = event.target.closest("[data-id]");
    if (!target) return;
    event.preventDefault();
    select(target.dataset.id, false);
  });

  document.addEventListener("click", (event) => {
    if (!event.target.closest(".search-wrap")) {
      state.resultsOpen = false;
      resultsEl.hidden = true;
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "/" && document.activeElement !== search) {
      event.preventDefault();
      search.focus();
    }
  });
}

function missingEndpoints() {
  return links.filter((link) => !nodeById.get(link.from) || !nodeById.get(link.to));
}

const broken = missingEndpoints();
if (broken.length) console.error("拓扑连线缺少端点", broken);

bind();
const initial = decodeURIComponent(location.hash.replace(/^#/, ""));
if (routeFor(initial) || itemOf(initial)) select(initial, true);
else render();
