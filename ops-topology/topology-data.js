/**
 * 推理链路样例拓扑。
 * 状态、事件和连线都是为了演示检索与点选而预置的，不是实时集群。
 */
export const TOPOLOGY = {
  viewBox: [0, 0, 1280, 780],
  layers: [
    { id: "entry", name: "请求入口" },
    { id: "gateway", name: "AI 网关" },
    { id: "inference", name: "模型推理" },
    { id: "fabric", name: "高速互联" },
  ],
  frames: [
    { x: 8, y: 8, w: 416, h: 236, tone: "entry", title: "1  请求入口 · 调用方 / 应用" },
    { x: 432, y: 8, w: 416, h: 236, tone: "gateway", title: "2  AI 网关 · 接入到选模型" },
    { x: 856, y: 8, w: 416, h: 236, tone: "inference", title: "3  模型推理 · 队列与批处理" },
    { x: 8, y: 336, w: 416, h: 432, tone: "fabric", title: "" },
    { x: 432, y: 336, w: 416, h: 432, tone: "spine", title: "4  机间高速网络 · 光模块 / RoCE" },
    { x: 856, y: 336, w: 416, h: 432, tone: "fabric", title: "" },
  ],
  notes: [
    { x: 216, y: 708, text: "机内：灰虚线 PCIe · 绿线 NVLink" },
    { x: 1064, y: 708, text: "机内：灰虚线 PCIe · 绿线 NVLink" },
    { x: 640, y: 748, text: "样例拓扑 · 不是实时集群" },
  ],
  incidents: [
    {
      id: "inc-gpu",
      status: "degraded",
      title: "服务器 A 有 PCIe 低于标称",
      time: "12-06 18:42 CST",
      focus: "srv-a",
      impact: "Socket 0 上几条 DDR 和 PCIe 只有大约 4 GB/s，标称按 32 GB/s 画。",
      detail: "整机图里满速大约 30 GB/s。4.29、4.70、4.00 和 1.00 GB/s 低于标称，所以那些线标黄。30 GB/s 左右的线不标降级。",
    },
    {
      id: "inc-opt",
      status: "degraded",
      title: "R1 上联光功率偏低",
      time: "12-06 17:15 CST",
      focus: "om-a",
      impact: "服务器 A 跨机 RoCE 抖动，机内推理仍可服务。",
      detail: "光模块 A 接收光功率约 -12 dBm，低于 -8 dBm 阈值。FEC 不可纠正计数上升，RoCE 重传增加。",
    },
    {
      id: "inc-limit",
      status: "degraded",
      title: "开放平台触发限流",
      time: "12-06 19:02 CST",
      focus: "gw-limit",
      impact: "开放平台约 12% 请求返回 429，在线队列等待变长。",
      detail: "开放平台流量突增，令牌桶耗尽。通过限流的请求仍进入在线队列，排队 P99 约 8 秒。鉴权本身没有故障。",
    },
  ],
  nodes: [
    {
      id: "app-cs",
      name: "客服工作台",
      lines: ["客服工作台", "在线对话 · 要求低延迟"],
      layer: "entry",
      kind: "调用方",
      status: "healthy",
      x: 18, y: 40, w: 390, h: 42,
      role: "坐席使用的对话应用。请求进入在线队列，期望流式首 token，超时会在坐席侧被重试。",
      symptoms: ["首 token 变慢或流式中断", "坐席侧超时后自动重试", "会话接口返回 502"],
    },
    {
      id: "app-copilot",
      name: "研发 Copilot",
      lines: ["研发 Copilot", "代码补全 · 短请求高并发"],
      layer: "entry",
      kind: "调用方",
      status: "healthy",
      x: 18, y: 92, w: 390, h: 42,
      role: "研发侧补全和对话。单次请求短、并发高，同样走在线队列，重试容易把网关流量放大。",
      symptoms: ["补全候选超时", "连接被重置", "客户端重试放大 QPS"],
    },
    {
      id: "app-openapi",
      name: "开放平台 API",
      lines: ["开放平台 API", "外部租户 · 当前 429 升高"],
      layer: "entry",
      kind: "调用方",
      status: "degraded",
      incidentId: "inc-limit",
      x: 18, y: 144, w: 390, h: 42,
      role: "外部客户用 API Key 调用模型，按租户计费和限流。当前流量突增，大量请求在网关被限流。",
      symptoms: ["HTTP 429 比例升高", "客户端超时后重试", "计费调用量高于成功量"],
    },
    {
      id: "app-batch",
      name: "夜间批处理",
      lines: ["夜间批处理", "离线评测 · 可长时间排队"],
      layer: "entry",
      kind: "调用方",
      status: "healthy",
      x: 18, y: 196, w: 390, h: 42,
      role: "夜间评测和批量嵌入。走批处理队列，优先级低于在线流量，对单次延迟不敏感。",
      symptoms: ["作业停在排队超过窗口", "结果文件长时间不更新", "失败任务重复入队"],
    },
    {
      id: "gw-router",
      name: "接入路由",
      lines: ["接入路由", "域名 / 路径转发"],
      layer: "gateway",
      kind: "网关",
      status: "healthy",
      x: 508, y: 42, w: 280, h: 36,
      role: "统一入口。按域名和路径把调用方请求送进网关，并在这里终结 TLS。后面的鉴权、限流、选模型都从这一跳开始。",
      symptoms: ["接入层 5xx 集中出现", "上游连接数耗尽", "某域名路由或证书失效"],
    },
    {
      id: "gw-auth",
      name: "身份鉴权",
      lines: ["身份鉴权", "API Key / JWT"],
      layer: "gateway",
      kind: "网关",
      status: "healthy",
      x: 508, y: 96, w: 280, h: 36,
      role: "校验 API Key 或 JWT，解析租户身份。失败直接拒绝，不进入限流和队列。当前样例里鉴权是健康的。",
      symptoms: ["401 或 403 突增", "时钟偏移导致令牌失效", "密钥吊销后旧客户端仍在重试"],
    },
    {
      id: "gw-limit",
      name: "令牌桶限流",
      lines: ["令牌桶限流", "按租户 · 桶已打满"],
      layer: "gateway",
      kind: "网关",
      status: "degraded",
      incidentId: "inc-limit",
      x: 508, y: 150, w: 280, h: 36,
      role: "按租户做令牌桶限流，挡住打满 GPU 的突发流量。当前开放平台的桶长期为空，多余请求直接返回 429。",
      symptoms: ["HTTP 429 增多", "令牌桶长期为 0", "限流曲线和开放平台 QPS 同时升高"],
    },
    {
      id: "gw-model",
      name: "模型路由",
      lines: ["模型路由", "按模型名和容量分流"],
      layer: "gateway",
      kind: "网关",
      status: "healthy",
      x: 508, y: 204, w: 280, h: 36,
      role: "按模型名、上下文长度和引擎容量，把请求分到在线队列或批处理队列。SGLang 或 vLLM 不接流量时，应把这条权重摘掉。",
      symptoms: ["模型名找不到返回 404", "流量仍打到已经不接流量的引擎", "故障引擎的权重没有摘除"],
    },
    {
      id: "q-online",
      name: "在线推理队列",
      lines: ["在线推理队列", "等待变长 · P99 约 8 秒"],
      layer: "inference",
      kind: "队列",
      status: "degraded",
      incidentId: "inc-limit",
      x: 896, y: 40, w: 360, h: 42,
      role: "在线请求的等待队列。连续批处理从这里取请求合成 batch。限流后剩下的流量，再加上样例里 vLLM 这一路没有在接，都挤到 SGLang 前面，队列因此变长。",
      symptoms: ["队列长度持续上升", "排队时延 P99 到数秒", "到达速率高于消费速率"],
    },
    {
      id: "q-batch",
      name: "批处理队列",
      lines: ["批处理队列", "离线作业 · 优先级更低"],
      layer: "inference",
      kind: "队列",
      status: "healthy",
      x: 896, y: 92, w: 360, h: 42,
      role: "离线作业队列，优先级低于在线。允许跨过夜间窗口之前一直排队，不和对话抢同一条低延迟路径。",
      symptoms: ["积压超过夜间窗口", "死信变多", "同一作业被重复入队"],
    },
    {
      id: "batcher",
      name: "连续批处理",
      lines: ["连续批处理", "把多条请求合成一个 batch", "消费上面两条队列"],
      layer: "inference",
      kind: "批处理",
      status: "healthy",
      x: 896, y: 156, w: 360, h: 82,
      role: "连续批处理。把队列里的多条请求拼成一个 GPU batch，用等待时间换吞吐。拼批线程如果卡住，队列会只进不出。",
      symptoms: ["batch 过小，GPU 利用率低", "batch 过大，首 token 变差", "拼批线程卡死，队列只进不出"],
    },
    {
      id: "mdl-a",
      name: "SGLang · Llama-70B",
      lines: ["SGLang · Llama-70B", "TP=4 · 服务器 A"],
      layer: "inference",
      kind: "推理引擎",
      status: "healthy",
      x: 18, y: 272, w: 390, h: 50,
      related: ["gpu-a0", "gpu-a1", "gpu-a2", "gpu-a3", "nvsw-a"],
      role: "在线对话跑在 SGLang 上，模型是 Llama-70B，张量并行 4，落在服务器 A。样例里 TPOT 和 KV 命中越线都标在这一跳。卡间 all-reduce 走 NVLink。",
      symptoms: ["健康检查失败", "生成超时或显存 OOM", "KV 前缀几乎未命中"],
    },
    {
      id: "mdl-b",
      name: "vLLM · Llama-70B",
      lines: ["vLLM · Llama-70B", "样例里这一路未接流量"],
      layer: "inference",
      kind: "推理引擎",
      status: "down",
      incidentId: "inc-gpu",
      x: 866, y: 272, w: 192, h: 50,
      related: ["gpu-b0", "gpu-b1", "gpu-b2", "gpu-b3", "nvsw-b"],
      role: "另一路 Llama-70B 跑在 vLLM 上，本应落在服务器 B。样例里这一路没有在接流量，在线请求都进了 SGLang，所以前面的队列变长。",
      symptoms: ["就绪探针失败，引擎无响应", "路由仍可能把流量打过来", "权重没有摘掉"],
    },
    {
      id: "mdl-e",
      name: "vLLM · BGE-M3",
      lines: ["vLLM · 嵌入", "BGE-M3 · 服务器 B"],
      layer: "inference",
      kind: "推理引擎",
      status: "healthy",
      x: 1070, y: 272, w: 192, h: 50,
      related: ["gpu-b0"],
      role: "检索用的 BGE-M3 嵌入也跑在 vLLM 上，单卡落在服务器 B。和旁边那路没在接流量的 vLLM 对话是分开的。",
      symptoms: ["向量维度异常", "嵌入请求超时", "和对话抢同一台机器"],
    },
    {
      id: "srv-a",
      name: "GPU 服务器 A",
      lines: ["服务器 A · R1-U12 · 上联降级"],
      layer: "fabric",
      kind: "服务器",
      status: "degraded",
      incidentId: "inc-opt",
      x: 18, y: 346, w: 396, h: 32,
      role: "机架 R1-U12。四张 H100 跑 Llama-70B 实例 A。机内是 PCIe 和 NVLink，上联光模块到 Spine 目前光功率偏低。",
      symptoms: ["上联抖动但机内 GPU 仍健康", "带外 BMC 正常、RDMA 重传升高", "整机掉电时四张卡一起消失"],
    },
    {
      id: "cpu-a",
      name: "CPU-A",
      lines: ["CPU-A", "主机侧"],
      layer: "fabric",
      kind: "CPU",
      status: "healthy",
      x: 20, y: 394, w: 170, h: 42,
      role: "服务器 A 的主机 CPU。负责驱动、拉起进程和 PCIe 根复合体。推理计算在 GPU 上，CPU 主要负责喂数据和主机侧控制。",
      symptoms: ["软锁定或 CPU 打满", "PCIe 根端口 AER 错误", "喂数据变慢，GPU 利用率反而下降"],
    },
    {
      id: "nic-a",
      name: "网卡 A",
      lines: ["网卡 A", "ConnectX-7"],
      layer: "fabric",
      kind: "网卡",
      status: "healthy",
      x: 210, y: 394, w: 194, h: 42,
      role: "服务器 A 的 ConnectX-7。RoCE 在这里终结。GPUDirect 时 GPU 经 PCIe 把数据直接交给网卡，不再绕一次主机内存。",
      symptoms: ["网口 down 或 GID 丢失", "PFC 暂停帧风暴", "GPUDirect 注册失败后退回拷贝"],
    },
    {
      id: "pcie-sw-a",
      name: "PCIe 交换 A",
      lines: ["PCIe 交换 A", "扩展到四张 GPU"],
      layer: "fabric",
      kind: "PCIe 交换",
      status: "healthy",
      x: 100, y: 458, w: 210, h: 32,
      role: "板载 PCIe Switch。把 CPU 根端口扩展到服务器 A 的四张 GPU。这是控制面和部分数据面，不是卡间训练网。",
      symptoms: ["下游端口掉线", "链路从 x16 掉到 x8 或更低", "AER 可纠正错误暴涨"],
    },
    {
      id: "gpu-a0",
      name: "GPU-A0",
      lines: ["GPU-A0", "H100"],
      layer: "fabric",
      kind: "GPU",
      status: "healthy",
      x: 20, y: 524, w: 88, h: 48,
      role: "服务器 A 的 H100，实例 A 张量并行组的一员。与另外三张卡经 NVSwitch 全互联。",
      symptoms: ["Xid 错误或掉卡", "ECC 双比特", "显存耗尽或功耗墙降频"],
    },
    {
      id: "gpu-a1",
      name: "GPU-A1",
      lines: ["GPU-A1", "H100"],
      layer: "fabric",
      kind: "GPU",
      status: "healthy",
      x: 114, y: 524, w: 88, h: 48,
      role: "服务器 A 的 H100，属于 Llama-70B 实例 A 的张量并行组。",
      symptoms: ["Xid 错误或掉卡", "ECC 双比特", "NVLink 重训导致通信变慢"],
    },
    {
      id: "gpu-a2",
      name: "GPU-A2",
      lines: ["GPU-A2", "H100"],
      layer: "fabric",
      kind: "GPU",
      status: "healthy",
      x: 208, y: 524, w: 88, h: 48,
      role: "服务器 A 的 H100，属于 Llama-70B 实例 A 的张量并行组。",
      symptoms: ["Xid 错误或掉卡", "ECC 双比特", "NVLink 重训导致通信变慢"],
    },
    {
      id: "gpu-a3",
      name: "GPU-A3",
      lines: ["GPU-A3", "H100"],
      layer: "fabric",
      kind: "GPU",
      status: "healthy",
      x: 302, y: 524, w: 88, h: 48,
      role: "服务器 A 的 H100，属于 Llama-70B 实例 A 的张量并行组。",
      symptoms: ["Xid 错误或掉卡", "ECC 双比特", "NVLink 重训导致通信变慢"],
    },
    {
      id: "nvsw-a",
      name: "NVSwitch A",
      lines: ["NVSwitch A", "四张 GPU 全互联"],
      layer: "fabric",
      kind: "NVSwitch",
      status: "healthy",
      x: 36, y: 620, w: 352, h: 36,
      role: "服务器 A 的 NVSwitch。四张 GPU 经 NVLink 在这里全互联，张量并行的集合通信走这条路，而不是 PCIe。",
      symptoms: ["NVLink 训练失败", "拓扑缺端口", "卡间带宽远低于预期"],
    },
    {
      id: "om-a",
      name: "光模块 A",
      lines: ["光模块 A", "400G · 光功率低"],
      layer: "fabric",
      kind: "光模块",
      status: "degraded",
      incidentId: "inc-opt",
      x: 456, y: 394, w: 90, h: 42,
      role: "服务器 A 上联的 400G 光模块，把网卡 A 接到 Spine。跨机 RoCE 和业务回程都经过这根光纤。当前接收光功率低于阈值。",
      symptoms: ["接收光功率低于阈值", "FEC 不可纠正计数上升", "CRC 错误、链路抖动或模块温度告警"],
    },
    {
      id: "spine",
      name: "Spine-01",
      lines: ["Spine-01", "RoCE 汇聚", "PFC / ECN"],
      layer: "fabric",
      kind: "交换机",
      status: "healthy",
      x: 562, y: 380, w: 130, h: 70,
      role: "机房 Spine。两侧光模块上联到这里，RoCE 流量在此转发。需要正确的 PFC 和 ECN，否则丢包会变成 RDMA 重传。交换机本身当前没有故障。",
      symptoms: ["端口 flap 或 error disabled", "ECN 标记异常", "PFC 死锁或下一跳黑洞"],
    },
    {
      id: "om-b",
      name: "光模块 B",
      lines: ["光模块 B", "400G · 正常"],
      layer: "fabric",
      kind: "光模块",
      status: "healthy",
      x: 708, y: 394, w: 90, h: 42,
      role: "服务器 B 的上联 400G 光模块，对端是 Spine-01。当前光功率正常，B 侧光纤不是这次跨机降级的原因。",
      symptoms: ["光功率跌落", "模块未被识别", "对端 Spine 端口被 error disable"],
    },
    {
      id: "srv-b",
      name: "GPU 服务器 B",
      lines: ["服务器 B · R2-U12 · GPU-B2 掉卡"],
      layer: "fabric",
      kind: "服务器",
      status: "degraded",
      incidentId: "inc-gpu",
      x: 866, y: 346, w: 396, h: 32,
      role: "机架 R2-U12。原计划用四张 H100 跑 Llama-70B 实例 B，向量实例单独占用 GPU-B0。现在 GPU-B2 掉卡，实例 B 不可用，向量实例还在。",
      symptoms: ["部分 GPU 从清单里消失", "NVLink 域不完整", "同机相邻卡带宽下降"],
    },
    {
      id: "nic-b",
      name: "网卡 B",
      lines: ["网卡 B", "ConnectX-7"],
      layer: "fabric",
      kind: "网卡",
      status: "healthy",
      x: 870, y: 394, w: 176, h: 42,
      role: "服务器 B 的 ConnectX-7，面向机柜中间的 Spine。与网卡 A 之间的 RoCE 会话经过两侧光模块。网卡本身当前是健康的。",
      symptoms: ["网口 down 或 GID 丢失", "PFC 暂停帧风暴", "GPUDirect 注册失败后退回拷贝"],
    },
    {
      id: "cpu-b",
      name: "CPU-B",
      lines: ["CPU-B", "主机侧"],
      layer: "fabric",
      kind: "CPU",
      status: "healthy",
      x: 1066, y: 394, w: 186, h: 42,
      role: "服务器 B 的主机 CPU。PCIe 根端口经交换芯片挂到各 GPU。掉卡时要区分是 GPU 自身还是这条 PCIe 路径。",
      symptoms: ["软锁定或 CPU 打满", "PCIe 根端口 AER 错误", "喂数据变慢，GPU 利用率反而下降"],
    },
    {
      id: "pcie-sw-b",
      name: "PCIe 交换 B",
      lines: ["PCIe 交换 B", "B2 下游端口消失"],
      layer: "fabric",
      kind: "PCIe 交换",
      status: "degraded",
      incidentId: "inc-gpu",
      x: 960, y: 458, w: 200, h: 32,
      role: "服务器 B 的 PCIe Switch。GPU-B2 掉卡后，对应下游端口消失；其余 GPU 的 PCIe 仍在。",
      symptoms: ["某一下游端口消失", "链路降速", "重枚举后总线号变化"],
    },
    {
      id: "gpu-b0",
      name: "GPU-B0",
      lines: ["GPU-B0", "向量实例"],
      layer: "fabric",
      kind: "GPU",
      status: "healthy",
      x: 870, y: 524, w: 88, h: 48,
      role: "服务器 B 的 H100，当前只跑 BGE-M3 向量实例。没有卷进实例 B 的张量并行失败。",
      symptoms: ["Xid 错误或掉卡", "显存被其他进程占满", "嵌入延迟突然升高"],
    },
    {
      id: "gpu-b1",
      name: "GPU-B1",
      lines: ["GPU-B1", "H100"],
      layer: "fabric",
      kind: "GPU",
      status: "healthy",
      x: 966, y: 524, w: 88, h: 48,
      role: "服务器 B 的 H100。卡还在，但实例 B 因为缺了 GPU-B2，整组张量并行已经停了。",
      symptoms: ["Xid 错误或掉卡", "NVLink 邻居掉线后重训", "实例不再占用这块卡"],
    },
    {
      id: "gpu-b2",
      name: "GPU-B2",
      lines: ["GPU-B2", "掉卡"],
      layer: "fabric",
      kind: "GPU",
      status: "down",
      incidentId: "inc-gpu",
      x: 1062, y: 524, w: 88, h: 48,
      role: "服务器 B 的 H100，当前样例故障点。设备已从 PCI 清单消失，nvidia-smi 看不到它，内核日志为 Xid 79。实例 B 的四卡组因此解散。",
      symptoms: ["nvidia-smi 丢失该设备", "Xid 79", "NVLink 对端端口 down"],
    },
    {
      id: "gpu-b3",
      name: "GPU-B3",
      lines: ["GPU-B3", "带宽下降"],
      layer: "fabric",
      kind: "GPU",
      status: "degraded",
      incidentId: "inc-gpu",
      x: 1158, y: 524, w: 88, h: 48,
      role: "服务器 B 的 H100，仍可枚举。与掉卡的 GPU-B2 相邻，NVLink 带宽下降，不能再按满速参加张量并行。",
      symptoms: ["NVLink 带宽下降", "链路反复重训", "ECC 或降频告警"],
    },
    {
      id: "nvsw-b",
      name: "NVSwitch B",
      lines: ["NVSwitch B", "到 GPU-B2 的端口 down"],
      layer: "fabric",
      kind: "NVSwitch",
      status: "degraded",
      incidentId: "inc-gpu",
      x: 888, y: 620, w: 340, h: 36,
      role: "服务器 B 的 NVSwitch。到 GPU-B2 的 NVLink 端口已经 down，四卡全互联被拆开，实例 B 无法做张量并行。",
      symptoms: ["某个 NVLink 端口 down", "拓扑不完整", "集合通信在初始化时失败"],
    },
  ],
  links: [],
};

const N = Object.fromEntries(TOPOLOGY.nodes.map((n) => [n.id, n]));

function link(partial) {
  TOPOLOGY.links.push({
    layer: partial.layer || "fabric",
    status: partial.status || "healthy",
    fromPort: partial.fromPort ?? 0.5,
    toPort: partial.toPort ?? 0.5,
    symptoms: partial.symptoms || [],
    ...partial,
  });
}

function straight(id, name, from, to, fromSide, toSide, extra = {}) {
  link({
    id, name, from, to, fromSide, toSide, route: "straight", ...extra,
  });
}

// 调用方汇入接入路由
[
  ["app-cs", "客服工作台 → 接入路由", "healthy", 0.2, 436],
  ["app-copilot", "研发 Copilot → 接入路由", "healthy", 0.4, 446],
  ["app-openapi", "开放平台 API → 接入路由", "degraded", 0.62, 456],
  ["app-batch", "夜间批处理 → 接入路由", "healthy", 0.82, 466],
].forEach(([from, name, status, toPort, midX]) => {
  link({
    id: `req-${from}`,
    name,
    layer: "entry",
    kind: "请求路径",
    status,
    incidentId: status === "degraded" ? "inc-limit" : undefined,
    from,
    to: "gw-router",
    fromSide: "right",
    toSide: "left",
    toPort,
    route: "h",
    midX,
    role: "调用方进入网关的第一跳。四条来源在接入路由汇合，再往下经过鉴权、限流和模型路由。",
    symptoms: status === "degraded"
      ? ["这一路上 429 变多", "调用方超时重试把入口打得更满"]
      : ["入口超时或连接被重置", "TLS 或路由规则把这一类调用方挡在外面"],
  });
});

link({
  id: "req-auth",
  name: "接入路由 → 身份鉴权",
  layer: "gateway",
  kind: "请求路径",
  from: "gw-router",
  to: "gw-auth",
  fromSide: "bottom",
  toSide: "top",
  route: "straight",
  role: "接入之后立刻鉴权。未通过的请求不会占用限流额度和队列。",
  symptoms: ["这一跳突然大量 401", "鉴权服务超时，接入层表现为 5xx"],
});

link({
  id: "req-limit",
  name: "身份鉴权 → 令牌桶限流",
  layer: "gateway",
  kind: "请求路径",
  status: "degraded",
  incidentId: "inc-limit",
  from: "gw-auth",
  to: "gw-limit",
  fromSide: "bottom",
  toSide: "top",
  route: "straight",
  role: "鉴权通过后进入限流。当前开放平台的令牌桶是空的，多余请求在这一跳被丢掉。",
  symptoms: ["通过鉴权的请求在这里变成 429", "限流耗时变长，接入层连接堆积"],
});

link({
  id: "req-model",
  name: "令牌桶限流 → 模型路由",
  layer: "gateway",
  kind: "请求路径",
  status: "degraded",
  incidentId: "inc-limit",
  from: "gw-limit",
  to: "gw-model",
  fromSide: "bottom",
  toSide: "top",
  route: "straight",
  role: "没被限流丢掉的请求才到模型路由。能走到这里，说明身份是有效的，只是后面的队列和实例可能已经忙不过来。",
  symptoms: ["放行流量仍超过实例容量", "路由把请求分到已经故障的实例"],
});

link({
  id: "req-q-online",
  name: "模型路由 → 在线推理队列",
  layer: "inference",
  kind: "请求路径",
  status: "degraded",
  incidentId: "inc-limit",
  from: "gw-model",
  to: "q-online",
  fromSide: "right",
  toSide: "left",
  toPort: 0.45,
  route: "h",
  midX: 812,
  role: "对话和补全被分到在线队列。样例里 vLLM 这一路没有在接，同样的到达量挤到 SGLang 上，队列因此变长。",
  symptoms: ["在线流量被错误分到批处理队列", "队列等待已经高于网关超时"],
});

link({
  id: "req-q-batch",
  name: "模型路由 → 批处理队列",
  layer: "inference",
  kind: "请求路径",
  from: "gw-model",
  to: "q-batch",
  fromSide: "right",
  toSide: "left",
  toPort: 0.55,
  route: "h",
  midX: 836,
  role: "离线作业被分到批处理队列，不占用在线低延迟额度。",
  symptoms: ["在线请求误入这条队列", "批处理作业迟迟不被取走"],
});

link({
  id: "req-batch-online",
  name: "在线推理队列 → 连续批处理",
  layer: "inference",
  kind: "请求路径",
  status: "degraded",
  incidentId: "inc-limit",
  from: "q-online",
  to: "batcher",
  route: "points",
  points: [[896, 61], [876, 61], [876, 214], [896, 214]],
  role: "批处理器从在线队列取请求。消费速度跟不上时，等待时间会直接体现在首 token 上。这条线从队列左侧绕过批处理队列，避免和离线队列画在一起。",
  symptoms: ["队列只增不减", "取请求的线程卡住"],
});

link({
  id: "req-batch-offline",
  name: "批处理队列 → 连续批处理",
  layer: "inference",
  kind: "请求路径",
  from: "q-batch",
  to: "batcher",
  fromSide: "bottom",
  toSide: "top",
  fromPort: 0.65,
  toPort: 0.65,
  route: "straight",
  role: "离线队列以更低优先级进入同一个批处理器，避免和对话抢 batch。",
  symptoms: ["离线作业饿死", "离线 batch 把在线延迟拖高"],
});

link({
  id: "sch-a",
  name: "连续批处理 → SGLang",
  layer: "inference",
  kind: "调度",
  from: "batcher",
  to: "mdl-a",
  fromSide: "bottom",
  toSide: "top",
  route: "v",
  midY: 258,
  role: "在线 batch 调度到 SGLang，模型是 Llama-70B，落在服务器 A。",
  symptoms: ["SGLang 过载，排队继续变长", "调度没有感知到服务器 A 的上联抖动"],
  label: "调度到 SGLang",
  labelAt: [620, 252],
});

link({
  id: "sch-b",
  name: "连续批处理 → vLLM",
  layer: "inference",
  kind: "调度",
  status: "down",
  incidentId: "inc-gpu",
  from: "batcher",
  to: "mdl-b",
  fromSide: "bottom",
  toSide: "top",
  fromPort: 0.32,
  toPort: 0.5,
  route: "v",
  midY: 258,
  role: "调度仍记着这路 vLLM，但样例里它没有在接流量，请求不会在这里执行，会挤回 SGLang。",
  symptoms: ["调度目标无响应", "请求在超时后才失败", "权重没有从 vLLM 摘掉"],
});

link({
  id: "sch-e",
  name: "连续批处理 → vLLM 嵌入",
  layer: "inference",
  kind: "调度",
  from: "batcher",
  to: "mdl-e",
  fromSide: "bottom",
  toSide: "top",
  fromPort: 0.78,
  toPort: 0.5,
  route: "straight",
  role: "嵌入请求调度到 vLLM 上的 BGE-M3，和对话用的那路 vLLM 分开。",
  symptoms: ["嵌入请求超时", "嵌入被对话流量挤占"],
});

link({
  id: "land-a",
  name: "SGLang 落地到服务器 A",
  layer: "inference",
  kind: "调度",
  from: "mdl-a",
  to: "srv-a",
  fromSide: "bottom",
  toSide: "top",
  route: "straight",
  arrow: false,
  role: "SGLang 这路 Llama-70B 绑在服务器 A。点服务器进入整机，看 PPU 和 PCIe。",
  symptoms: ["实例还在，服务器已不可达", "绑卡与实际 NVLink 域不一致"],
});

link({
  id: "land-b",
  name: "vLLM 落地到服务器 B",
  layer: "inference",
  kind: "调度",
  status: "down",
  incidentId: "inc-gpu",
  from: "mdl-b",
  to: "srv-b",
  fromSide: "bottom",
  toSide: "top",
  fromPort: 0.5,
  toPort: 0.28,
  route: "straight",
  arrow: false,
  role: "这路 vLLM 本应落地在服务器 B。样例里它没有在接流量。",
  symptoms: ["落地目标没有在接流量", "引擎状态为不可用"],
});

link({
  id: "land-e",
  name: "vLLM 嵌入落地到服务器 B",
  layer: "inference",
  kind: "调度",
  from: "mdl-e",
  to: "srv-b",
  fromSide: "bottom",
  toSide: "top",
  fromPort: 0.5,
  toPort: 0.78,
  route: "straight",
  arrow: false,
  role: "vLLM 上的 BGE-M3 也落在服务器 B，和没在接流量的那路对话分开。",
  symptoms: ["服务器 B 故障会打掉嵌入", "和对话抢同一台机器的 PCIe 带宽"],
});

// 服务器 A 机内
straight("pcie-a-cpu-nic", "PCIe · CPU-A — 网卡 A", "cpu-a", "nic-a", "right", "left", {
  kind: "PCIe",
  role: "CPU 与网卡之间的 PCIe。GPUDirect 的控制面和没有直通时的数据面都经过这里。",
  symptoms: ["网卡链路宽度下降", "根端口 AER"],
});
straight("pcie-a-cpu-sw", "PCIe · CPU-A — PCIe 交换 A", "cpu-a", "pcie-sw-a", "bottom", "top", {
  kind: "PCIe",
  fromPort: 0.62,
  role: "CPU 根端口进入板载 PCIe Switch，再分到各 GPU。",
  symptoms: ["交换芯片上游链路降速", "下游全部 GPU 一起消失"],
});
["gpu-a0", "gpu-a1", "gpu-a2", "gpu-a3"].forEach((gpu, i) => {
  straight(`pcie-a-${gpu}`, `PCIe · 交换 A — ${gpu.toUpperCase().replace("GPU-", "GPU-")}`, "pcie-sw-a", gpu, "bottom", "top", {
    kind: "PCIe",
    fromPort: 0.2 + i * 0.2,
    role: `PCIe Switch 到 ${N[gpu].name} 的下游链路。推理计算不走这条线做卡间通信，但设备枚举和部分拷贝走这里。`,
    symptoms: ["该 GPU 从 PCI 树消失", "链路宽度低于 x16"],
  });
  straight(`nv-a-${gpu}`, `NVLink · NVSwitch A — ${N[gpu].name}`, "nvsw-a", gpu, "top", "bottom", {
    kind: "NVLink",
    toPort: 0.15 + i * 0.23,
    role: `NVSwitch A 与 ${N[gpu].name} 之间的 NVLink。实例 A 的张量并行 all-reduce 走这里。`,
    symptoms: ["这条 NVLink 重训", "带宽远低于同组其他卡"],
  });
});

// 服务器 B 机内
straight("pcie-b-cpu-nic", "PCIe · CPU-B — 网卡 B", "cpu-b", "nic-b", "left", "right", {
  kind: "PCIe",
  role: "服务器 B 上 CPU 与网卡的 PCIe。方向对着机柜中间，方便上联到 Spine。",
  symptoms: ["网卡链路宽度下降", "根端口 AER"],
});
straight("pcie-b-cpu-sw", "PCIe · CPU-B — PCIe 交换 B", "cpu-b", "pcie-sw-b", "bottom", "top", {
  kind: "PCIe",
  fromPort: 0.35,
  role: "CPU-B 进入 PCIe Switch。GPU-B2 掉卡后，交换芯片的这一路下游是断的，上游本身还在。",
  symptoms: ["某一下游消失但上游仍 up", "重枚举后拓扑变化"],
});

[
  ["gpu-b0", "healthy", null],
  ["gpu-b1", "healthy", null],
  ["gpu-b2", "down", "inc-gpu"],
  ["gpu-b3", "degraded", "inc-gpu"],
].forEach(([gpu, nvStatus, incidentId], i) => {
  const pcieStatus = gpu === "gpu-b2" ? "down" : "healthy";
  straight(`pcie-b-${gpu}`, `PCIe · 交换 B — ${N[gpu].name}`, "pcie-sw-b", gpu, "bottom", "top", {
    kind: "PCIe",
    status: pcieStatus,
    incidentId: pcieStatus === "down" ? "inc-gpu" : undefined,
    fromPort: 0.18 + i * 0.2,
    role: gpu === "gpu-b2"
      ? "到 GPU-B2 的 PCIe 下游已经消失，操作系统看不到这块卡。"
      : `PCIe Switch 到 ${N[gpu].name} 的下游链路，当前仍可枚举。`,
    symptoms: gpu === "gpu-b2"
      ? ["PCI 配置空间读失败", "对端设备掉卡"]
      : ["链路降速", "AER 可纠正错误增多"],
  });
  straight(`nv-b-${gpu}`, `NVLink · NVSwitch B — ${N[gpu].name}`, "nvsw-b", gpu, "top", "bottom", {
    kind: "NVLink",
    status: nvStatus,
    incidentId: incidentId || undefined,
    toPort: 0.16 + i * 0.22,
    role: gpu === "gpu-b2"
      ? "NVSwitch B 到 GPU-B2 的 NVLink 端口 down。四卡全互联缺了一条，张量并行无法建立。"
      : gpu === "gpu-b3"
        ? "GPU-B3 仍连着 NVSwitch，但相邻卡掉线后这条 NVLink 带宽下降。"
        : `NVSwitch B 与 ${N[gpu].name} 的 NVLink，端口还在。`,
    symptoms: nvStatus === "down"
      ? ["NVLink 端口 down", "对端 GPU 丢失"]
      : nvStatus === "degraded"
        ? ["NVLink 带宽下降", "链路反复重训"]
        : ["NVLink 重训", "带宽低于同组基线"],
  });
});

// 机间光链路与 RDMA
straight("opt-a-nic", "光链路 · 网卡 A — 光模块 A", "nic-a", "om-a", "right", "left", {
  kind: "光链路",
  status: "degraded",
  incidentId: "inc-opt",
  role: "网卡 A 到本机上联光模块。光功率问题从这一段开始就能在模块诊断里看到。",
  symptoms: ["模块收光告警", "网卡口计数 CRC 上升"],
});
straight("opt-a-spine", "光链路 · 光模块 A — Spine-01", "om-a", "spine", "right", "left", {
  kind: "光链路",
  status: "degraded",
  incidentId: "inc-opt",
  role: "服务器 A 上联到 Spine 的光纤。当前光模块接收光功率低，这段链路上有 FEC 不可纠正和 CRC。",
  symptoms: ["接收光功率约 -12 dBm", "FEC 不可纠正", "Spine 这一侧端口错误计数上涨"],
});
straight("opt-b-spine", "光链路 · Spine-01 — 光模块 B", "spine", "om-b", "right", "left", {
  kind: "光链路",
  role: "Spine 到服务器 B 光模块的光纤，当前光功率正常。",
  symptoms: ["对端光功率跌落", "端口被 error disable"],
});
straight("opt-b-nic", "光链路 · 光模块 B — 网卡 B", "om-b", "nic-b", "right", "left", {
  kind: "光链路",
  role: "光模块 B 回到网卡 B。B 侧光路是通的。",
  symptoms: ["模块未识别", "网卡口 down"],
});

link({
  id: "rdma-ab",
  name: "RoCE GPUDirect · 服务器 A ↔ B",
  layer: "fabric",
  kind: "RDMA",
  status: "degraded",
  incidentId: "inc-opt",
  from: "nic-a",
  to: "nic-b",
  route: "points",
  points: [[404, 430], [444, 430], [444, 700], [824, 700], [824, 430], [870, 430]],
  role: "两台 GPU 服务器之间的 RoCE v2 会话，供跨机集合通信和 GPUDirect。物理路径是网卡 A、光模块 A、Spine、光模块 B、网卡 B。A 侧光模块降级后，这条会话重传升高，但机内 NVLink 不受影响。",
  symptoms: ["RoCE 重传计数上升", "GPUDirect 吞吐下降", "QP 错误或退回主机内存拷贝", "PFC 暂停帧变多"],
  label: "RoCE v2 · GPUDirect",
  labelAt: [634, 684],
});

void N;

/**
 * 每一跳的样例耗时。请求耗时是请求在这一跳多待的时间，TTFT 是这一跳让首 token 多晚的时间。
 * 两个瓶颈来自不同路径，方便对照：开放平台的慢请求堆在队列，客服的慢 TTFT 堆在凑 batch。
 */
const HOP_TIMING = {
  "app-cs": {
    requestMs: 20,
    ttftMs: 20,
    lines: ["客服工作台", "请求 20ms · TTFT 20ms"],
    symptom: "客服这条样例的客户端自身只有约 20ms。首 token 慢不在这里，而在后面的连续批处理。",
  },
  "app-copilot": {
    requestMs: 18,
    ttftMs: 18,
    lines: ["研发 Copilot", "请求 18ms · TTFT 18ms"],
    symptom: "补全客户端自身很快。它走在线队列，但不在开放平台那条 8.2s 排队里。",
  },
  "app-openapi": {
    requestMs: 35,
    ttftMs: 35,
    lines: ["开放平台 API", "请求 35ms · TTFT 35ms"],
    symptom: "调用方看到整次请求约 8.6s，但这一跳只有 35ms。慢请求的时间在下游在线队列。",
  },
  "app-batch": {
    requestMs: 60,
    ttftMs: null,
    lines: ["夜间批处理", "请求 60ms · TTFT —"],
    symptom: "离线作业不看首 token。这一跳不是慢请求样例的瓶颈。",
  },
  "gw-router": {
    requestMs: 8,
    ttftMs: 8,
    lines: ["接入路由", "请求 8ms · TTFT 8ms"],
    symptom: "接入转发很快，不是慢请求或慢 TTFT 的瓶颈。",
  },
  "gw-auth": {
    requestMs: 14,
    ttftMs: 14,
    lines: ["身份鉴权", "请求 14ms · TTFT 14ms"],
    symptom: "鉴权通过之后请求才继续。这一跳只有十几毫秒，慢不在鉴权。",
  },
  "gw-limit": {
    requestMs: 5,
    ttftMs: 5,
    lines: ["令牌桶限流"],
    symptom: "被丢掉的请求很快返回 429。放行的请求在这一跳只有几毫秒，变慢来自客户端重试把流量又打了回来。",
    marks: [
      {
        kind: "retry",
        text: "重试放大 3.4×",
        cause: "429 后客户端重试，打进链路的请求变成 3.4 倍，在线队列被再次打满",
      },
    ],
  },
  "gw-model": {
    requestMs: 6,
    ttftMs: 6,
    lines: ["模型路由", "请求 6ms · TTFT 6ms"],
    symptom: "选队列本身很快。开放平台被分到在线队列之后才开始长时间等待。",
  },
  "q-online": {
    requestMs: 8200,
    ttftMs: 8200,
    bottleneck: "request",
    lines: ["在线推理队列"],
    symptom: "慢请求样例：开放平台整次请求约 8.6s，其中 8.2s 耗在这一跳排队。模型首 token 本身约 0.3s，不是这次变慢的原因。客服路径的队列只有约 40ms。",
    marks: [
      {
        kind: "request",
        text: "请求瓶颈 8.2s",
        cause: "开放平台整次约 8.6s，时间耗在这一跳排队",
      },
      {
        kind: "p99",
        text: "P99 9.4s",
        cause: "尾部请求在这一跳排到 9.4s，模型本身没有变慢",
      },
    ],
  },
  "q-batch": {
    requestMs: 240,
    ttftMs: null,
    lines: ["批处理队列", "请求 240ms · TTFT —"],
    symptom: "离线队列可以等。它不是开放平台慢请求，也不是客服慢 TTFT 的瓶颈。",
  },
  batcher: {
    requestMs: 1600,
    ttftMs: 1600,
    bottleneck: "ttft",
    lines: ["连续批处理"],
    symptom: "慢 TTFT 样例：客服首 token 约 1.9s，其中 1.6s 耗在这一跳凑 batch。队列只有几十毫秒，生成开始后也不慢。开放平台的时间主要不在这里。",
    marks: [
      {
        kind: "ttft",
        text: "TTFT 瓶颈 1.6s",
        cause: "客服首 token 约 1.9s，时间耗在凑 batch",
        row: 0,
      },
      {
        kind: "prefill",
        text: "prefill 挤占 73%",
        cause: "长 prefill 占满 batch，decode 被挤到每批只剩 27%",
        row: 1,
      },
    ],
  },
  "mdl-a": {
    requestMs: 320,
    ttftMs: 280,
    lines: ["SGLang · Llama-70B"],
    symptom: "首 token 约 0.3s，所以慢请求和慢 TTFT 都不在 SGLang 这一跳。变慢的是后面的逐 token 解码，以及 KV 几乎没有命中。",
    marks: [
      {
        kind: "tpot",
        text: "TPOT 48ms/token",
        cause: "解码每 token 48ms，首 token 仍约 0.3s",
      },
      {
        kind: "kv",
        text: "KV 命中 12%",
        cause: "前缀几乎未命中，prefill 变长并挤占 decode",
      },
    ],
  },
  "mdl-b": {
    requestMs: null,
    ttftMs: null,
    symptom: "这路 vLLM 样例里没有在接流量，没有有效的请求耗时和 TTFT。慢请求走的是仍在服务的 SGLang，时间耗在队列。",
  },
  "mdl-e": {
    requestMs: 45,
    ttftMs: null,
    lines: ["vLLM · 嵌入", "BGE-M3 · 45ms"],
    symptom: "向量没有首 token。这一跳几十毫秒，不是两条耗时样例的瓶颈。",
  },
};

const LINK_TIMING = {
  "req-app-cs": HOP_TIMING["gw-router"],
  "req-app-copilot": HOP_TIMING["gw-router"],
  "req-app-openapi": HOP_TIMING["gw-router"],
  "req-app-batch": HOP_TIMING["gw-router"],
  "req-auth": HOP_TIMING["gw-auth"],
  "req-limit": HOP_TIMING["gw-limit"],
  "req-model": HOP_TIMING["gw-model"],
  "req-q-online": HOP_TIMING["q-online"],
  "req-q-batch": HOP_TIMING["q-batch"],
  "req-batch-online": HOP_TIMING.batcher,
  "req-batch-offline": HOP_TIMING["q-batch"],
  "sch-a": HOP_TIMING["mdl-a"],
  "sch-b": HOP_TIMING["mdl-b"],
  "sch-e": HOP_TIMING["mdl-e"],
};

for (const node of TOPOLOGY.nodes) {
  const spec = HOP_TIMING[node.id];
  if (!spec) continue;
  node.timing = {
    requestMs: spec.requestMs,
    ttftMs: spec.ttftMs,
    bottleneck: spec.bottleneck || null,
    symptom: spec.symptom,
  };
  if (spec.lines) node.lines = spec.lines;
  if (spec.marks) node.marks = spec.marks.map((mark) => ({ ...mark }));
}

for (const item of TOPOLOGY.links) {
  const spec = LINK_TIMING[item.id];
  if (!spec) continue;
  item.timing = {
    requestMs: spec.requestMs,
    ttftMs: spec.ttftMs,
    bottleneck: spec.bottleneck || null,
    symptom: spec.symptom,
  };
}

const cloneMarks = (id) => (HOP_TIMING[id].marks || []).map((mark) => ({ ...mark, draw: false }));

const extraMarks = {
  "gpu-a3": [
    {
      kind: "mem",
      text: "显存 94%",
      cause: "KV 占到 94%，新请求开始换出，decode 变慢",
    },
  ],
  "om-a": [
    {
      kind: "roce",
      text: "RoCE 重传 6.2%",
      cause: "光功率约 -12 dBm，RoCE 重传升到 6.2%",
      draw: false,
    },
  ],
};

for (const [id, marks] of Object.entries(extraMarks)) {
  const node = TOPOLOGY.nodes.find((item) => item.id === id);
  node.marks = marks.map((mark) => ({ ...mark }));
  if (id === "gpu-a3") node.lines = ["GPU-A3"];
}

const linkMarks = {
  "req-limit": cloneMarks("gw-limit"),
  "req-q-online": cloneMarks("q-online").filter((mark) => mark.kind === "p99"),
  "req-batch-online": cloneMarks("batcher").filter((mark) => mark.kind === "prefill"),
  "sch-a": cloneMarks("mdl-a"),
  "pcie-a-gpu-a3": extraMarks["gpu-a3"].map((mark) => ({ ...mark, draw: false })),
  "rdma-ab": [
    {
      kind: "roce",
      text: "RoCE 重传 6.2%",
      cause: "光模块 A 光功率约 -12 dBm，这条 RoCE 重传升到 6.2%",
      at: [640, 530],
    },
  ],
};

for (const item of TOPOLOGY.links) {
  if (!linkMarks[item.id]) continue;
  item.marks = linkMarks[item.id].map((mark) => ({ ...mark }));
}

TOPOLOGY.cases = [
  {
    id: "slow-request",
    kind: "request",
    title: "慢请求",
    focus: "q-online",
    summary: "开放平台整次约 8.6s，瓶颈是在线队列排队 8.2s",
  },
  {
    id: "slow-ttft",
    kind: "ttft",
    title: "慢 TTFT",
    focus: "batcher",
    summary: "客服首 token 约 1.9s，瓶颈是连续批处理凑 batch 1.6s",
  },
];
