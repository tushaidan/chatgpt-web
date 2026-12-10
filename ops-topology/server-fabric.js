/**
 * 一台机器的样例拓扑，结构对齐现有的整机图：
 * 两个 Socket，各自 NUMA / DDR / IOD / Root Port / PCIe Switch / PPU / NVMe，
 * 以及 RAID、CX6、BOND 和 BF3。
 * 线旁数字是当前带宽。只有低于这条线画出的标称带宽时才标成降级。
 */

const CARRIES = 32;

function belowCarries(shownGb, carriesGb) {
  if (shownGb == null || carriesGb == null) return false;
  return shownGb < carriesGb * 0.9;
}

const FULL = {
  ddr: [30, 30, 30, 30, 30, 30, 30, 30],
  toSwitch: [30, 30, 30, 30],
  devices: {
    ppu7: 30, ppu6: 30, nvme0: 30, ppu5: 30, ppu4: 30, nvme1: 30,
    ppu2: 30, ppu3: 30, nvme2: 30, ppu0: 30, ppu1: 30, nvme3: 30,
  },
  uplink: 48,
  uplinkCarries: 50,
};

/** 服务器 A 的数字按整机参考图：满速约 30 GB/s，掉下去的是 4 GB/s 和 1 GB/s。 */
const SAMPLE_A = {
  ddr: [29.75, 29.66, 4.7, 4.91, 30, 30, 30, 30],
  toSwitch: [4.29, 30, 4, 30],
  devices: {
    ppu7: 30, ppu6: 4, nvme0: 1, ppu5: 30, ppu4: 4, nvme1: 30,
    ppu2: 30, ppu3: 30, nvme2: 30, ppu0: 30, ppu1: 30, nvme3: 30,
  },
  uplink: 12,
  uplinkCarries: 50,
  memoryPpu: "ppu6",
};

function box(nodes, spec) {
  nodes.push({
    id: spec.id,
    name: spec.name,
    lines: spec.lines || [spec.name],
    x: spec.x,
    y: spec.y,
    w: spec.w,
    h: spec.h,
    layer: "fabric",
    kind: spec.kind,
    status: "healthy",
    role: spec.role,
    symptoms: spec.symptoms || [],
    ports: spec.ports || null,
    hotPorts: spec.hotPorts || [],
    emphasize: Boolean(spec.emphasize),
    pane: spec.pane || "machine",
  });
}

function wire(links, spec) {
  const carriesGb = spec.carriesGb ?? null;
  const shownGb = spec.shownGb ?? null;
  const low = belowCarries(shownGb, carriesGb);
  links.push({
    id: spec.id,
    name: spec.name,
    from: spec.from,
    to: spec.to,
    kind: spec.kind || "PCIe",
    layer: "fabric",
    shownGb,
    carriesGb,
    status: low ? "degraded" : "healthy",
    low,
    role: spec.role,
    symptoms: spec.symptoms || (low
      ? [`当前 ${shownGb} GB/s，低于这条线画出的 ${carriesGb} GB/s`]
      : shownGb == null
        ? []
        : [`当前 ${shownGb} GB/s，没有低于标称 ${carriesGb} GB/s`]),
    pane: spec.pane || "machine",
    lane: spec.lane || "down",
  });
}

function socketNodes(prefix, originX, socketName, iodName, numaStart, profile, side) {
  const nodes = [];
  const links = [];
  const x = originX;
  const ddrShown = profile.ddr.slice(numaStart, numaStart + 4);
  const numaName = (index) => `NUMA${numaStart + index}`;
  const ddrSlots = [
    { x: x + 24, y: 96, numa: 0 },
    { x: x + 470, y: 96, numa: 1 },
    { x: x + 24, y: 146, numa: 2 },
    { x: x + 470, y: 146, numa: 3 },
  ];
  const numas = [
    { x: x + 150, y: 88, index: 0 },
    { x: x + 300, y: 88, index: 1 },
    { x: x + 150, y: 138, index: 2 },
    { x: x + 300, y: 138, index: 3 },
  ];
  ddrSlots.forEach((slot, i) => {
    const id = `${prefix}-ddr${numaStart + slot.numa}`;
    box(nodes, {
      id,
      name: "DDR",
      x: slot.x,
      y: slot.y,
      w: 72,
      h: 26,
      kind: "DDR",
      role: `${socketName} 上 ${numaName(slot.numa)} 的内存通道。这条线按 ${CARRIES} GB/s 画出。`,
    });
    const shown = ddrShown[slot.numa];
    wire(links, {
      id: `${prefix}-ddr-link-${numaStart + slot.numa}`,
      name: `DDR · ${numaName(slot.numa)}`,
      from: id,
      to: `${prefix}-numa${numaStart + slot.numa}`,
      shownGb: shown,
      carriesGb: CARRIES,
      kind: "DDR",
      lane: "side",
      role: `${numaName(slot.numa)} 到 DDR 的当前带宽是 ${shown} GB/s，这条线按 ${CARRIES} GB/s 画出。`,
    });
  });
  numas.forEach((slot) => {
    const index = numaStart + slot.index;
    const hot = prefix === "a" && index === 2;
    box(nodes, {
      id: `${prefix}-numa${index}`,
      name: `NUMA${index}`,
      x: slot.x,
      y: slot.y,
      w: 118,
      h: 34,
      kind: "NUMA",
      emphasize: hot,
      role: hot
        ? "样例里这条 NUMA 通向内存的带宽掉到 4.70 GB/s，所以节点高亮。降级标在线上，不标在盒子上。"
        : `${socketName} 的 NUMA${index}。和旁边的 DDR、IOD 相连。`,
    });
  });
  wire(links, {
    id: `${prefix}-numa-h-${numaStart}`,
    name: `${numaName(0)} — ${numaName(1)}`,
    from: `${prefix}-numa${numaStart}`,
    to: `${prefix}-numa${numaStart + 1}`,
    kind: "NUMA",
    lane: "side",
    role: "同一排 NUMA 之间的连线，不单列带宽。",
  });
  wire(links, {
    id: `${prefix}-numa-h-${numaStart + 2}`,
    name: `${numaName(2)} — ${numaName(3)}`,
    from: `${prefix}-numa${numaStart + 2}`,
    to: `${prefix}-numa${numaStart + 3}`,
    kind: "NUMA",
    lane: "side",
    role: "同一排 NUMA 之间的连线，不单列带宽。",
  });

  box(nodes, {
    id: `${prefix}-iod${side}`,
    name: iodName,
      x: x + 24,
      y: 196,
      w: 640,
    h: 36,
    kind: "IOD",
    role: `${socketName} 的 IO Die。Root Port 从这里接出去，再到 PCIe Switch、RAID 和 CX6。`,
  });
  wire(links, {
    id: `${prefix}-numa-iod-${numaStart + 2}`,
    name: `${numaName(2)} — ${iodName}`,
    from: `${prefix}-numa${numaStart + 2}`,
    to: `${prefix}-iod${side}`,
    shownGb: 30,
    carriesGb: CARRIES,
    kind: "IOD",
    role: `${numaName(2)} 到 ${iodName} 当前 30 GB/s，没有低于标称 ${CARRIES} GB/s。图上把这条活动路径画粗，不是因为降级。`,
  });

  const roots = [70, 250, 430, 590].map((dx, i) => {
    const id = `${prefix}-rp${side}-${i}`;
    box(nodes, {
      id,
      name: "Root Port",
      x: x + dx,
      y: 246,
      w: 96,
      h: 22,
      kind: "Root Port",
      role: `${iodName} 引出的 Root Port。下面接到 PCIe Switch，或直接接到 RAID / CX6。`,
    });
    wire(links, {
      id: `${prefix}-iod-rp-${side}-${i}`,
      name: `${iodName} — Root Port`,
      from: `${prefix}-iod${side}`,
      to: id,
      kind: "PCIe",
      role: "IOD 到 Root Port，带宽算在下游那一跳。",
    });
    return id;
  });
  return { nodes, links, roots };
}

function buildMachine(serverId) {
  const prefix = serverId === "srv-b" ? "b" : "a";
  const profile = prefix === "a" ? SAMPLE_A : FULL;
  const title = prefix === "a" ? "GPU 服务器 A" : "GPU 服务器 B";
  const nodes = [];
  const links = [];

  const left = socketNodes(prefix, 16, "Socket 0", "IOD0", 0, profile, 0);
  const right = socketNodes(prefix, 724, "Socket 1", "IOD1", 4, profile, 1);
  nodes.push(...left.nodes, ...right.nodes);
  links.push(...left.links, ...right.links);

  const switches = [
    { id: `${prefix}-sw0`, name: "PCIe Switch 0", x: 36, ports: ["P0", "P16", "P80", "P96", "P128"], hot: prefix === "a" ? ["P128"] : [], root: left.roots[0], shown: profile.toSwitch[0] },
    { id: `${prefix}-sw1`, name: "PCIe Switch 1", x: 300, ports: ["P0", "P16", "P80", "P96", "P128"], hot: prefix === "a" ? ["P0"] : [], root: left.roots[1], shown: profile.toSwitch[1], extraRoot: left.roots[2], extraShown: profile.toSwitch[2] },
    { id: `${prefix}-sw2`, name: "PCIe Switch 2", x: 748, ports: ["P0", "P16", "P80", "P96", "P128"], hot: [], root: right.roots[0], shown: profile.toSwitch[3] },
    { id: `${prefix}-sw3`, name: "PCIe Switch 3", x: 1020, ports: ["P0", "P16", "P80", "P96", "P128"], hot: [], root: right.roots[1], shown: 30 },
  ];
  switches.forEach((sw) => {
    box(nodes, {
      id: sw.id,
      name: sw.name,
      lines: [sw.name, "Port 32"],
      x: sw.x,
      y: 308,
      w: 250,
      h: 78,
      kind: "PCIe Switch",
      ports: sw.ports,
      hotPorts: sw.hot,
      role: `${sw.name}。下面挂 PPU 和 NVMe。端口按参考图标成 P0 / P16 / P80 / P96 / P128。`,
    });
    wire(links, {
      id: `${sw.id}-up`,
      name: `Root Port — ${sw.name}`,
      from: sw.root,
      to: sw.id,
      shownGb: sw.shown,
      carriesGb: CARRIES,
      role: `Root Port 到 ${sw.name} 当前 ${sw.shown} GB/s，这条 PCIe 按 ${CARRIES} GB/s 画出。`,
    });
    if (sw.extraRoot) {
      wire(links, {
        id: `${sw.id}-up-b`,
        name: `Root Port — ${sw.name} 第二条`,
        from: sw.extraRoot,
        to: sw.id,
        shownGb: sw.extraShown,
        carriesGb: CARRIES,
        role: `进 ${sw.name} 的另一条 Root Port 当前 ${sw.extraShown} GB/s，标称同样是 ${CARRIES} GB/s。`,
      });
    }
  });

  box(nodes, {
    id: `${prefix}-raid`,
    name: "RAID",
    x: 600,
    y: 308,
    w: 84,
    h: 36,
    kind: "RAID",
    role: "从 Socket 0 的 Root Port 直接挂出的 RAID，不经过 PCIe Switch。",
  });
  box(nodes, {
    id: `${prefix}-cx6`,
    name: "CX6",
    x: 600,
    y: 356,
    w: 84,
    h: 36,
    kind: "CX6",
    role: "ConnectX-6。机器上联和 RoCE 从这张网卡出去，光模块在「光模块与 RoCE」里。",
  });
  wire(links, {
    id: `${prefix}-rp-raid`,
    name: "Root Port — RAID",
    from: left.roots[3],
    to: `${prefix}-raid`,
    shownGb: 30,
    carriesGb: CARRIES,
    role: `RAID 这条 PCIe 当前 30 GB/s，没有低于标称 ${CARRIES} GB/s。`,
  });
  wire(links, {
    id: `${prefix}-rp-cx6`,
    name: "Root Port — CX6",
    from: left.roots[3],
    to: `${prefix}-cx6`,
    shownGb: 30,
    carriesGb: CARRIES,
    role: `CX6 这条 PCIe 当前 30 GB/s，没有低于标称 ${CARRIES} GB/s。上联光模块是另一跳。`,
  });

  const devices = [
    ["ppu7", "PPU7", 36, `${prefix}-sw0`],
    ["ppu6", "PPU6", 124, `${prefix}-sw0`],
    ["nvme0", "NVMe", 212, `${prefix}-sw0`],
    ["ppu5", "PPU5", 300, `${prefix}-sw1`],
    ["ppu4", "PPU4", 388, `${prefix}-sw1`],
    ["nvme1", "NVMe", 476, `${prefix}-sw1`],
    ["ppu2", "PPU2", 748, `${prefix}-sw2`],
    ["ppu3", "PPU3", 836, `${prefix}-sw2`],
    ["nvme2", "NVMe", 924, `${prefix}-sw2`],
    ["ppu0", "PPU0", 1020, `${prefix}-sw3`],
    ["ppu1", "PPU1", 1108, `${prefix}-sw3`],
    ["nvme3", "NVMe", 1196, `${prefix}-sw3`],
  ];
  devices.forEach(([key, name, dx, sw]) => {
    const id = `${prefix}-${key}`;
    const shown = profile.devices[key];
    const isPpu = name.startsWith("PPU");
    const memory = prefix === "a" && key === profile.memoryPpu;
    box(nodes, {
      id,
      name,
      lines: memory ? [name, "显存 94%"] : [name],
      x: dx,
      y: 430,
      w: 78,
      h: 40,
      kind: isPpu ? "PPU" : "NVMe",
      emphasize: prefix === "a" && key === "nvme0",
      role: memory
        ? "这张 PPU 的显存样例占用 94%，新请求会开始换出。显存是节点上的标签；旁边 PCIe 降不降级只看带宽有没有低于标称。"
        : isPpu
          ? `${name} 接到上面的 PCIe Switch。PPU 之间的 NVLink 从本页右上角进入。`
          : "NVMe 从 PCIe Switch 的端口挂下。参考图里 Socket 0 左侧这块盘当前只有 1 GB/s。",
      symptoms: memory ? ["显存占用 94%", "新请求开始换出"] : [],
    });
    wire(links, {
      id: `${prefix}-dev-${key}`,
      name: `${sw.replace(`${prefix}-`, "")} — ${name}`,
      from: sw,
      to: id,
      shownGb: shown,
      carriesGb: CARRIES,
      role: `${name} 这条 PCIe 当前 ${shown} GB/s，按 ${CARRIES} GB/s 画出。`,
    });
  });

  const bonds = [];
  for (let i = 0; i < 8; i += 1) {
    const id = `${prefix}-bond${i}`;
    bonds.push(id);
    const shifted = i >= 4 ? 1 : 0;
    box(nodes, {
      id,
      name: `BOND${i}`,
      lines: [`BOND${i}`, `eth${i * 2}  eth${i * 2 + 1}`],
      x: 24 + (i + shifted) * 148,
      y: 548,
      w: 136,
      h: 48,
      kind: "BOND",
      role: `BOND${i}，成员口 eth${i * 2} 和 eth${i * 2 + 1}。汇聚线本身不另标一条低于标称的带宽。`,
    });
  }
  box(nodes, {
    id: `${prefix}-bf3`,
    name: "BF3",
    lines: ["BF3", "dp0"],
    x: 24 + 4 * 148,
    y: 548,
    w: 136,
    h: 48,
    kind: "BF3",
    role: "BlueField-3，口是 dp0，画在 BOND3 和 BOND4 之间，和参考图一致。",
  });

  ["ppu7", "ppu6", "ppu5", "ppu4", "ppu2", "ppu3", "ppu0", "ppu1"].forEach((key, index) => {
    wire(links, {
      id: `${prefix}-bond-lane-${key}`,
      name: `${key.toUpperCase()} — BOND`,
      from: `${prefix}-${key}`,
      to: bonds[index],
      kind: "汇聚",
      lane: "bond",
      role: "PPU 到 BOND 的汇聚线，按参考图接到对应的 BOND。这条线没有单独标出低于标称的带宽。",
    });
  });

  const ppus = [7, 6, 5, 4, 2, 3, 0, 1].map((n) => `${prefix}-ppu${n}`);
  for (let i = 0; i < ppus.length; i += 1) {
    const a = ppus[i];
    const b = ppus[(i + 1) % ppus.length];
    wire(links, {
      id: `${prefix}-nv-${i}`,
      name: `NVLink · ${a.slice(-4).toUpperCase()} — ${b.slice(-4).toUpperCase()}`,
      from: a,
      to: b,
      shownGb: 50,
      carriesGb: 50,
      kind: "NVLink",
      pane: "nvlink",
      lane: "nv",
      role: "PPU 之间的 NVLink，按 50 GB/s 画出，当前也是 50 GB/s，所以不标降级。",
    });
  }

  box(nodes, {
    id: `${prefix}-optic`,
    name: "光模块",
    x: 480,
    y: 250,
    w: 160,
    h: 48,
    kind: "光模块",
    pane: "uplink",
    role: prefix === "a"
      ? "服务器 A 上联光模块。样例里接收光功率约 -12 dBm，这条 400G 链路按 50 GB/s 画出，当前只有 12 GB/s。"
      : "服务器 B 的上联光模块，当前带宽没有低于标称。",
    symptoms: prefix === "a" ? ["接收光功率约 -12 dBm", "FEC 不可纠正"] : ["光功率正常"],
  });
  box(nodes, {
    id: `${prefix}-spine`,
    name: "Spine",
    x: 760,
    y: 250,
    w: 160,
    h: 48,
    kind: "交换机",
    pane: "uplink",
    role: "机房 Spine。RoCE 从 CX6 经光模块到这里。",
  });
  wire(links, {
    id: `${prefix}-cx6-optic`,
    name: "CX6 — 光模块",
    from: `${prefix}-cx6`,
    to: `${prefix}-optic`,
    shownGb: profile.uplink,
    carriesGb: profile.uplinkCarries,
    kind: "光链路",
    pane: "uplink",
    lane: "up",
    role: `上联当前 ${profile.uplink} GB/s，这条光链路按 ${profile.uplinkCarries} GB/s 画出。`,
  });
  wire(links, {
    id: `${prefix}-roce`,
    name: "RoCE",
    from: `${prefix}-optic`,
    to: `${prefix}-spine`,
    shownGb: profile.uplink,
    carriesGb: profile.uplinkCarries,
    kind: "RDMA",
    pane: "uplink",
    lane: "up",
    role: prefix === "a"
      ? "RoCE 重传样例在这条上联上。当前 12 GB/s，低于画出的 50 GB/s，所以这条线降级。重传升高是因为光功率低。"
      : "这条 RoCE 当前带宽没有低于标称。",
    symptoms: prefix === "a" ? ["RoCE 重传升高", "当前带宽 12 GB/s"] : [],
  });

  for (const item of [...nodes, ...links]) item.serverId = serverId;
  return {
    id: serverId,
    title,
    carriesGb: CARRIES,
    nodes,
    links,
  };
}

const machines = {
  "srv-a": buildMachine("srv-a"),
  "srv-b": buildMachine("srv-b"),
};

function findServerItem(id) {
  for (const machine of Object.values(machines)) {
    const node = machine.nodes.find((item) => item.id === id);
    if (node) return node;
    const link = machine.links.find((item) => item.id === id);
    if (link) return link;
  }
  return null;
}

function routeFor(id) {
  if (!id) return null;
  if (id === "srv-a" || id === "srv-b") return { enter: true, server: id, pane: "machine", focus: null };
  const item = findServerItem(id);
  if (item) return { enter: true, server: item.serverId, pane: item.pane || "machine", focus: id };
  const toA = new Set(["cpu-a", "nic-a", "pcie-sw-a", "gpu-a0", "gpu-a1", "gpu-a2", "srv-a"]);
  const toB = new Set(["cpu-b", "nic-b", "pcie-sw-b", "gpu-b0", "gpu-b1", "gpu-b2", "gpu-b3", "srv-b"]);
  if (id === "gpu-a3") return { enter: true, server: "srv-a", pane: "machine", focus: "a-ppu6" };
  if (toA.has(id)) return { enter: true, server: "srv-a", pane: "machine", focus: null };
  if (toB.has(id)) return { enter: true, server: "srv-b", pane: "machine", focus: null };
  if (id === "nvsw-a" || id === "nvsw-b") {
    return { enter: true, server: id.endsWith("b") ? "srv-b" : "srv-a", pane: "nvlink", focus: null };
  }
  if (id === "om-a" || id === "om-b" || id === "spine" || id === "rdma-ab") {
    return { enter: true, server: id === "om-b" ? "srv-b" : "srv-a", pane: "uplink", focus: id === "om-b" ? "b-optic" : "a-roce" };
  }
  return null;
}

function serverSearchItems() {
  return Object.values(machines).flatMap((machine) => [...machine.nodes, ...machine.links]);
}

export { CARRIES, belowCarries, machines, findServerItem, routeFor, serverSearchItems };
