const API_BASE = ""; // 同源留空；本地调试填 "https://你的komari域名"
const COLORS = ["#22c55e", "#f59e0b", "#38bdf8", "#a855f7", "#ef4444"];

const state = {
  nodes: [],          // 静态节点列表 /api/nodes
  liveMap: {},        // 实时状态 Map { uuid: record } 来自 WS /api/clients
  pingPreview: {},    // 首页卡片三网 Ping 缓存 { uuid: { tasks: [...] } }
  region: "ALL",
  status: "all",
  search: "",
  sort: "online",
  ws: null,
  wsTimer: null,
  detail: {
    uuid: null,
    tab: "load",
    hours: 4,
    loadData: null,
    pingData: null,
  },
};

function esc(v) {
  return String(v ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

function fmtBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n <= 0) return "0 B";
  const k = 1024;
  const units = ["B", "KB", "MB", "GB", "TB", "PB"];
  const i = Math.min(units.length - 1, Math.floor(Math.log(n) / Math.log(k)));
  return (n / Math.pow(k, i)).toFixed(i >= 3 ? 2 : 1) + " " + units[i];
}

function fmtSpeed(bytesPerSec) {
  return fmtBytes(bytesPerSec) + "/s";
}

function fmtUptime(sec) {
  const s = Number(sec) || 0;
  if (s <= 0) return "--";
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}天`;
  if (h > 0) return `${h}小时`;
  return `${m}分钟`;
}

function fmtRemainDays(expiredAt) {
  if (!expiredAt) return null;
  const t = Date.parse(expiredAt);
  if (Number.isNaN(t)) return null;
  return Math.ceil((t - Date.now()) / 86400000);
}

function fmtCycle(days) {
  const d = Number(days) || 0;
  if (d === 30 || d === 31) return "月";
  if (d === 90 || d === 92) return "季";
  if (d === 180 || d === 182 || d === 183) return "半年";
  if (d === 365 || d === 366) return "年";
  return d ? `${d}天` : "周期";
}

function regionBucket(region = "") {
  const r = String(region).toUpperCase();
  if (/(JP|HK|SG|TW|KR|CN|MY|IN|TH|VN|ASIA|日本|香港|新加坡|台湾|韩国|中国)/.test(r)) return "亚洲节点";
  if (/(US|CA|BR|MX|AR|NA|SA|AMER|美国|加拿大|巴西)/.test(r)) return "美洲节点";
  if (/(DE|GB|UK|FR|NL|IT|ES|SE|FI|CH|EU|德国|英国|法国|荷兰|瑞士)/.test(r)) return "欧洲节点";
  return "其他赛区";
}

function isNodeOnline(uuid) {
  return Boolean(state.liveMap[uuid]);
}

function getCpuPct(live) {
  return Number(live?.cpu?.usage ?? 0);
}

function getMemInfo(node, live) {
  const used = Number(live?.ram?.used ?? 0);
  const total = Number(live?.ram?.total ?? node.mem_total ?? 0);
  const pct = total > 0 ? (used / total) * 100 : 0;
  return { used, total, pct };
}

function getDiskInfo(node, live) {
  const used = Number(live?.disk?.used ?? 0);
  const total = Number(live?.disk?.total ?? node.disk_total ?? 0);
  const pct = total > 0 ? (used / total) * 100 : 0;
  return { used, total, pct };
}

function getTrafficInfo(node, live) {
  const up = Number(live?.network?.totalUp ?? 0);
  const down = Number(live?.network?.totalDown ?? 0);
  const used = up + down;
  const limit = Number(node.traffic_limit ?? 0);
  const pct = limit > 0 ? Math.min(100, (used / limit) * 100) : 0;
  return { up, down, used, limit, pct };
}

/* 拉取静态节点 */
async function fetchNodes() {
  const res = await fetch(`${API_BASE}/api/nodes`, { cache: "no-store" });
  const json = await res.json();
  if (json.status !== "success") throw new Error(json.message || "获取节点列表失败");
  return Array.isArray(json.data) ? json.data : [];
}

/* WebSocket 实时状态（Komari 原生 /api/clients） */
function setWsStatus(status, text) {
  const dot = document.getElementById("ws-dot");
  const sub = document.getElementById("sync-status");
  if (dot) dot.className = `ws-dot ${status}`;
  if (sub) sub.textContent = text;
}

function connectWs() {
  if (state.ws) {
    try { state.ws.close(); } catch {}
  }
  const baseUrl = API_BASE ? new URL(API_BASE) : window.location;
  const proto = baseUrl.protocol === "https:" ? "wss:" : "ws:";
  const wsUrl = `${proto}//${baseUrl.host}/api/clients`;

  try {
    const ws = new WebSocket(wsUrl);
    state.ws = ws;

    ws.onopen = () => {
      setWsStatus("on", `实时连接中 · ${state.nodes.length} 台节点`);
      ws.send("get");
      clearInterval(state.wsTimer);
      state.wsTimer = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) ws.send("get");
      }, 2000);
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        const data = msg?.data;
        if (msg?.status === "success" && data?.data) {
          const onlineIds = Array.isArray(data.online) ? data.online : Object.keys(data.data);
          const nextMap = {};
          for (const id of onlineIds) {
            if (data.data[id]) nextMap[id] = data.data[id];
          }
          state.liveMap = nextMap;
          renderTabs();
          renderSquad();
          setWsStatus("on", `在线 ${onlineIds.length}/${state.nodes.length} · ${new Date().toLocaleTimeString()}`);
        }
      } catch {}
    };

    ws.onerror = () => setWsStatus("off", "实时连接异常，稍后重连...");
    ws.onclose = () => {
      clearInterval(state.wsTimer);
      setWsStatus("off", "实时连接已断开，5秒后重连...");
      setTimeout(connectWs, 5000);
    };
  } catch (e) {
    setWsStatus("off", `WS 不可用: ${e.message}`);
  }
}

/* 拉取单个节点的历史 Ping（用于卡片三网预览 & 详情页） */
async function fetchPingRecords(uuid, hours = 1) {
  const res = await fetch(`${API_BASE}/api/records/ping?uuid=${encodeURIComponent(uuid)}&hours=${hours}`, { cache: "no-store" });
  const json = await res.json();
  if (json.status !== "success") return { tasks: [], records: [] };
  return {
    tasks: Array.isArray(json.data?.tasks) ? json.data.tasks : [],
    records: Array.isArray(json.data?.records) ? json.data.records : [],
  };
}

async function fetchLoadRecords(uuid, hours = 4) {
  const res = await fetch(`${API_BASE}/api/records/load?uuid=${encodeURIComponent(uuid)}&hours=${hours}`, { cache: "no-store" });
  const json = await res.json();
  if (json.status !== "success") return { records: [] };
  return { records: Array.isArray(json.data?.records) ? json.data.records : [] };
}

/* 批量刷新首页卡片三网 Ping 摘要 */
async function refreshAllCardPings() {
  for (const n of state.nodes) {
    if (!n.uuid) continue;
    try {
      const data = await fetchPingRecords(n.uuid, 1);
      state.pingPreview[n.uuid] = summarizePing(data);
    } catch {}
  }
  renderSquad();
}

function summarizePing(data) {
  const tasks = data.tasks || [];
  const records = data.records || [];
  return tasks.slice(0, 3).map((t) => {
    const list = records.filter((r) => r.task_id === t.id);
    const valid = list.filter((r) => Number(r.value) >= 0);
    const latest = valid.length ? Number(valid[valid.length - 1].value) : null;
    const avg = valid.length ? valid.reduce((s, r) => s + Number(r.value), 0) / valid.length : null;
    const loss = list.length ? (list.filter((r) => Number(r.value) < 0).length / list.length) * 100 : 0;
    const tail = list.slice(-10).map((r) => Number(r.value));
    return { id: t.id, name: t.name, latest, avg, loss, tail };
  });
}

function renderTabs() {
  const order = ["亚洲节点", "欧洲节点", "美洲节点", "其他赛区"];
  const counts = { ALL: state.nodes.length };
  for (const n of state.nodes) {
    const b = regionBucket(n.region);
    counts[b] = (counts[b] || 0) + 1;
  }
  const tabs = ["ALL", ...order.filter((k) => counts[k] > 0)];
  document.getElementById("region-tabs").innerHTML = tabs.map((t) => `
    <button class="tab ${state.region === t ? "active" : ""}" data-region="${esc(t)}">
      ${t === "ALL" ? "全部节点" : esc(t)} (${counts[t] || 0})
    </button>
  `).join("");
}

function renderKpi(list) {
  const onlineCount = list.filter((n) => isNodeOnline(n.uuid)).length;
  let totalUpSpeed = 0, totalDownSpeed = 0, totalMem = 0, usedMem = 0, totalTraffic = 0;
  for (const n of list) {
    const live = state.liveMap[n.uuid];
    const m = getMemInfo(n, live);
    const t = getTrafficInfo(n, live);
    totalMem += m.total;
    usedMem += m.used;
    totalUpSpeed += Number(live?.network?.up ?? 0);
    totalDownSpeed += Number(live?.network?.down ?? 0);
    totalTraffic += t.used;
  }

  document.getElementById("kpi-grid").innerHTML = `
    <div class="kpi"><div class="label">在线节点</div><div class="val" style="color:var(--ok)">${onlineCount} / ${list.length}</div><div class="sub">实时 WS 同步</div></div>
    <div class="kpi"><div class="label">实时总上行</div><div class="val">${fmtSpeed(totalUpSpeed)}</div><div class="sub">当前筛选节点</div></div>
    <div class="kpi"><div class="label">实时总下行</div><div class="val">${fmtSpeed(totalDownSpeed)}</div><div class="sub">当前筛选节点</div></div>
    <div class="kpi"><div class="label">内存使用</div><div class="val">${fmtBytes(usedMem)}</div><div class="sub">总量 ${fmtBytes(totalMem)}</div></div>
    <div class="kpi"><div class="label">累计已用流量</div><div class="val">${fmtBytes(totalTraffic)}</div><div class="sub">上下行合计</div></div>
  `;
}

function filteredNodes() {
  const q = state.search.trim().toLowerCase();
  const list = state.nodes.filter((n) => {
    if (state.region !== "ALL" && regionBucket(n.region) !== state.region) return false;
    const online = isNodeOnline(n.uuid);
    if (state.status === "online" && !online) return false;
    if (state.status === "offline" && online) return false;
    if (q) {
      const hay = `${n.name || ""} ${n.region || ""} ${n.cpu_name || ""} ${n.os || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  list.sort((a, b) => {
    if (state.sort === "name") return String(a.name || "").localeCompare(String(b.name || ""));
    if (state.sort === "mem") return (Number(b.mem_total) || 0) - (Number(a.mem_total) || 0);
    if (state.sort === "cpu") return getCpuPct(state.liveMap[b.uuid]) - getCpuPct(state.liveMap[a.uuid]);
    return Number(isNodeOnline(b.uuid)) - Number(isNodeOnline(a.uuid));
  });
  return list;
}

function barColor(pct) {
  if (pct >= 85) return "var(--bad)";
  if (pct >= 65) return "var(--warn)";
  return "var(--ok)";
}

function renderSquad() {
  const list = filteredNodes();
  renderKpi(list);
  const grid = document.getElementById("squad-grid");
  if (!list.length) {
    grid.innerHTML = `<div class="empty">没有匹配的节点</div>`;
    return;
  }

  grid.innerHTML = list.map((n) => {
    const live = state.liveMap[n.uuid];
    const online = Boolean(live);
    const cpu = getCpuPct(live);
    const mem = getMemInfo(n, live);
    const disk = getDiskInfo(n, live);
    const load1 = Number(live?.load?.load1 ?? 0);
    const traf = getTrafficInfo(n, live);
    const tcp = Number(live?.connections?.tcp ?? 0);
    const udp = Number(live?.connections?.udp ?? 0);
    const remainDays = fmtRemainDays(n.expired_at);
    const priceText = n.price ? `${esc(n.currency || "¥")}${n.price}/${fmtCycle(n.billing_cycle)}` : "未设价格";
    const expireText = remainDays === null ? "长期/未填" : (remainDays >= 0 ? `剩 ${remainDays} 天` : `已过期 ${Math.abs(remainDays)} 天`);

    const pings = state.pingPreview[n.uuid] || [];
    const pingHtml = pings.length
      ? pings.map((p) => {
          const ms = p.latest !== null ? `${p.latest.toFixed(0)} ms` : "--";
          const lossCls = p.loss >= 5 ? "var(--bad)" : p.loss > 0 ? "var(--warn)" : "var(--ok)";
          const blocks = Array.from({ length: 10 }, (_, idx) => {
            const v = p.tail[idx];
            if (v === undefined) return `<i></i>`;
            if (v < 0) return `<i class="r"></i>`;
            if (v >= 200) return `<i class="y"></i>`;
            return `<i class="g"></i>`;
          }).join("");
          return `
            <div class="ping-row">
              <div class="ping-name">${esc(p.name)}</div>
              <div class="ping-ms">${ms}</div>
              <div class="ping-loss" style="color:${lossCls}">${p.loss.toFixed(1)}%</div>
              <div class="blocks">${blocks}</div>
            </div>
          `;
        }).join("")
      : `<div class="ping-row"><div class="ping-name" style="color:var(--muted)">暂无Ping任务</div><div class="ping-ms">--</div><div class="ping-loss">--</div><div class="blocks"></div></div>`;

    const trafBlocksOn = Math.round((traf.pct / 100) * 20);
    const trafBlocks = Array.from({ length: 20 }, (_, i) => `<i class="${i < trafBlocksOn ? "on" : ""}"></i>`).join("");

    return `
      <article class="node-card ${online ? "online" : "offline"}" data-uuid="${esc(n.uuid)}">
        <div class="nc-head">
          <div class="nc-title-wrap">
            <span class="nc-region">${esc(n.region || "NA")}</span>
            <span class="nc-name">${esc(n.name || "未命名")}</span>
          </div>
          <span class="nc-status ${online ? "" : "off"}">${online ? `在线 ${fmtUptime(live.uptime)}` : "离线"}</span>
        </div>

        <div class="res-grid">
          <div class="res-item">
            <div class="r-top"><span>CPU</span><b>${cpu.toFixed(1)}%</b></div>
            <div class="r-bar"><i style="width:${Math.min(100, cpu)}%;background:${barColor(cpu)}"></i></div>
          </div>
          <div class="res-item">
            <div class="r-top"><span>内存</span><b>${mem.pct.toFixed(1)}%</b></div>
            <div class="r-bar"><i style="width:${Math.min(100, mem.pct)}%;background:${barColor(mem.pct)}"></i></div>
          </div>
          <div class="res-item">
            <div class="r-top"><span>存储</span><b>${disk.pct.toFixed(1)}%</b></div>
            <div class="r-bar"><i style="width:${Math.min(100, disk.pct)}%;background:${barColor(disk.pct)}"></i></div>
          </div>
          <div class="res-item">
            <div class="r-top"><span>负载</span><b>${load1.toFixed(2)}</b></div>
            <div class="r-bar"><i style="width:${Math.min(100, load1 * 25)}%;background:var(--info)"></i></div>
          </div>
        </div>

        <div class="net-row">
          <div class="net-speeds">
            <span class="up">↑ ${fmtSpeed(live?.network?.up ?? 0)}</span>
            <span class="down">↓ ${fmtSpeed(live?.network?.down ?? 0)}</span>
          </div>
          <div class="conn">TCP <b>${tcp}</b> / UDP <b>${udp}</b></div>
        </div>

        <div class="traf-box">
          <div class="traf-top">
            <span>流量消耗 <b>${traf.limit > 0 ? traf.pct.toFixed(1) + "%" : "不限"}</b></span>
            <span>已用 ${fmtBytes(traf.used)}${traf.limit > 0 ? " / " + fmtBytes(traf.limit) : ""}</span>
          </div>
          <div class="traf-blocks">${trafBlocks}</div>
        </div>

        <div class="ping-list">${pingHtml}</div>

        <div class="nc-foot">
          <span>${n.cpu_cores || 0}C · ${fmtBytes(n.mem_total)} · ${fmtBytes(n.disk_total)}</span>
          <span><b>${expireText}</b> · ${priceText}</span>
        </div>
      </article>
    `;
  }).join("");
}

/* 原生 SVG 折线图生成器 */
function buildLineChartSvg(seriesList, unit = "", minZero = true) {
  const W = 900, H = 200, padL = 52, padR = 16, padT = 16, padB = 26;
  const allVals = seriesList.flatMap((s) => s.points.map((p) => p.y)).filter((v) => v !== null && !Number.isNaN(v));
  if (!allVals.length) {
    return `<svg class="chart-svg" viewBox="0 0 ${W} ${H}"><text x="50%" y="50%" text-anchor="middle" fill="#8e99ab" font-size="13">暂无该时段数据</text></svg>`;
  }
  const minY = minZero ? 0 : Math.min(...allVals);
  const maxY = Math.max(...allVals, minY + 1);
  const rangeY = maxY - minY || 1;
  const maxLen = Math.max(...seriesList.map((s) => s.points.length), 2);

  const yGrid = [0, 0.25, 0.5, 0.75, 1].map((t) => {
    const val = minY + rangeY * t;
    const y = padT + (H - padT - padB) * (1 - t);
    return `
      <line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="rgba(255,255,255,0.06)" />
      <text x="${padL - 8}" y="${y + 4}" text-anchor="end" fill="#8e99ab" font-size="10">${val.toFixed(val >= 100 ? 0 : 1)}${unit}</text>
    `;
  }).join("");

  const lines = seriesList.map((s) => {
    const pts = s.points
      .map((p, i) => {
        if (p.y === null || Number.isNaN(p.y)) return null;
        const x = padL + (i / Math.max(1, maxLen - 1)) * (W - padL - padR);
        const y = padT + (H - padT - padB) * (1 - (p.y - minY) / rangeY);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .filter(Boolean)
      .join(" ");
    if (!pts) return "";
    return `<polyline fill="none" stroke="${s.color}" stroke-width="2" points="${pts}" />`;
  }).join("");

  const firstTime = seriesList[0]?.points?.[0]?.t || "";
  const lastTime = seriesList[0]?.points?.[seriesList[0].points.length - 1]?.t || "";

  return `
    <svg class="chart-svg" viewBox="0 0 ${W} ${H}">
      ${yGrid}
      ${lines}
      <text x="${padL}" y="${H - 6}" fill="#8e99ab" font-size="10">${esc(firstTime)}</text>
      <text x="${W - padR}" y="${H - 6}" text-anchor="end" fill="#8e99ab" font-size="10">${esc(lastTime)}</text>
    </svg>
  `;
}

function fmtShortTime(ts) {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

async function openDetail(uuid) {
  state.detail.uuid = uuid;
  document.getElementById("detail-modal").classList.add("open");
  await loadAndRenderDetail();
}

async function loadAndRenderDetail() {
  const { uuid, hours } = state.detail;
  const node = state.nodes.find((n) => n.uuid === uuid);
  if (!node) return;
  const live = state.liveMap[uuid];

  document.getElementById("modal-title").textContent = `${node.name || "节点"} (${isNodeOnline(uuid) ? "在线" : "离线"})`;
  document.getElementById("modal-meta").textContent =
    `${node.region || "-"} · ${node.cpu_cores || 0} vCPU · ${fmtBytes(node.mem_total)} 内存 · ${node.os || "-"} · ${node.virtualization || "-"}`;

  const body = document.getElementById("modal-body");
  body.innerHTML = `<div class="empty">正在拉取最近 ${hours} 小时历史数据...</div>`;

  const [loadData, pingData] = await Promise.all([
    fetchLoadRecords(uuid, hours),
    fetchPingRecords(uuid, hours),
  ]);
  state.detail.loadData = loadData;
  state.detail.pingData = pingData;
  renderDetailTab();
}

function renderDetailTab() {
  const { uuid, tab, hours, loadData, pingData } = state.detail;
  const node = state.nodes.find((n) => n.uuid === uuid);
  const live = state.liveMap[uuid];
  const body = document.getElementById("modal-body");
  if (!node) return;

  if (tab === "load") {
    const recs = loadData?.records || [];
    const cpu = getCpuPct(live);
    const mem = getMemInfo(node, live);
    const disk = getDiskInfo(node, live);
    const traf = getTrafficInfo(node, live);
    const remainDays = fmtRemainDays(node.expired_at);

    const cpuPts = recs.map((r) => ({ t: fmtShortTime(r.time), y: Number(r.cpu ?? 0) }));
    const memPts = recs.map((r) => ({
      t: fmtShortTime(r.time),
      y: r.ram_total ? (Number(r.ram) / Number(r.ram_total)) * 100 : (node.mem_total ? (Number(r.ram) / node.mem_total) * 100 : 0),
    }));
    const netUpPts = recs.map((r) => ({ t: fmtShortTime(r.time), y: Number(r.net_out ?? 0) / 1024 }));
    const netDownPts = recs.map((r) => ({ t: fmtShortTime(r.time), y: Number(r.net_in ?? 0) / 1024 }));

    body.innerHTML = `
      <div class="d-kpis">
        <div class="d-kpi"><small>CPU 使用率</small><strong>${cpu.toFixed(2)}%</strong></div>
        <div class="d-kpi"><small>内存使用</small><strong>${fmtBytes(mem.used)} / ${fmtBytes(mem.total)}</strong></div>
        <div class="d-kpi"><small>磁盘使用</small><strong>${fmtBytes(disk.used)} / ${fmtBytes(disk.total)}</strong></div>
        <div class="d-kpi"><small>运行时长</small><strong>${fmtUptime(live?.uptime)}</strong></div>
      </div>

      <div class="chart-box">
        <div class="chart-title"><span>CPU & 内存趋势（近 ${hours} 小时）</span></div>
        ${buildLineChartSvg([
          { name: "CPU", color: "#38bdf8", points: cpuPts },
          { name: "内存", color: "#a855f7", points: memPts },
        ], "%")}
        <div class="legend">
          <span><i style="background:#38bdf8"></i>CPU (%)</span>
          <span><i style="background:#a855f7"></i>内存 (%)</span>
        </div>
      </div>

      <div class="chart-box">
        <div class="chart-title"><span>实时网速趋势（KB/s）</span></div>
        ${buildLineChartSvg([
          { name: "上行", color: "#22c55e", points: netUpPts },
          { name: "下行", color: "#f59e0b", points: netDownPts },
        ], "K")}
        <div class="legend">
          <span><i style="background:#22c55e"></i>上行</span>
          <span><i style="background:#f59e0b"></i>下行</span>
        </div>
      </div>

      <div class="d-grid-2">
        <div class="chart-box" style="margin:0;">
          <div class="chart-title"><span>流量与续费</span></div>
          <table class="info-table">
            <tr><td>已用流量</td><td>${fmtBytes(traf.used)}</td></tr>
            <tr><td>流量限额</td><td>${traf.limit > 0 ? fmtBytes(traf.limit) : "不限"}</td></tr>
            <tr><td>到期剩余</td><td>${remainDays === null ? "未设置" : remainDays + " 天"}</td></tr>
            <tr><td>续费价格</td><td>${node.price ? `${esc(node.currency || "¥")}${node.price} / ${fmtCycle(node.billing_cycle)}` : "未设置"}</td></tr>
          </table>
        </div>
        <div class="chart-box" style="margin:0;">
          <div class="chart-title"><span>系统与硬件</span></div>
          <table class="info-table">
            <tr><td>操作系统</td><td>${esc(node.os || "-")}</td></tr>
            <tr><td>架构 / 虚拟化</td><td>${esc(node.arch || "-")} / ${esc(node.virtualization || "-")}</td></tr>
            <tr><td>内核版本</td><td>${esc(node.kernel_version || "-")}</td></tr>
            <tr><td>CPU 型号</td><td>${esc(node.cpu_name || "-")}</td></tr>
          </table>
        </div>
      </div>
    `;
    return;
  }

  if (tab === "ping") {
    const tasks = pingData?.tasks || [];
    const records = pingData?.records || [];
    const stats = tasks.map((t, idx) => {
      const list = records.filter((r) => r.task_id === t.id);
      const valid = list.filter((r) => Number(r.value) >= 0);
      const avg = valid.length ? valid.reduce((s, r) => s + Number(r.value), 0) / valid.length : 0;
      const loss = list.length ? (list.filter((r) => Number(r.value) < 0).length / list.length) * 100 : 0;
      return {
        name: t.name,
        color: COLORS[idx % COLORS.length],
        avg,
        loss,
        points: list.map((r) => ({ t: fmtShortTime(r.time), y: Number(r.value) >= 0 ? Number(r.value) : null })),
      };
    });

    const overallAvg = stats.length ? stats.reduce((s, x) => s + x.avg, 0) / stats.length : 0;
    const overallLoss = stats.length ? stats.reduce((s, x) => s + x.loss, 0) / stats.length : 0;
    const maxLoss = stats.length ? Math.max(...stats.map((x) => x.loss)) : 0;

    body.innerHTML = `
      <div class="d-kpis">
        <div class="d-kpi"><small>监控任务</small><strong>${tasks.length}</strong></div>
        <div class="d-kpi"><small>平均 RTT</small><strong>${overallAvg.toFixed(2)} ms</strong></div>
        <div class="d-kpi"><small>平均丢包</small><strong style="color:${overallLoss > 0 ? "var(--warn)" : "var(--ok)"}">${overallLoss.toFixed(2)}%</strong></div>
        <div class="d-kpi"><small>最高单线丢包</small><strong style="color:${maxLoss >= 5 ? "var(--bad)" : "var(--ok)"}">${maxLoss.toFixed(2)}%</strong></div>
      </div>

      <div class="chart-box">
        <div class="chart-title"><span>三网 RTT 延迟趋势（近 ${hours} 小时）</span></div>
        ${buildLineChartSvg(stats.map((s) => ({ name: s.name, color: s.color, points: s.points })), "ms")}
        <div class="legend">
          ${stats.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.name)}（均 ${s.avg.toFixed(1)}ms / 丢 ${s.loss.toFixed(2)}%）</span>`).join("")}
        </div>
      </div>

      <div class="chart-box" style="margin:0;">
        <div class="chart-title"><span>线路明细（RTT & 丢包率）</span></div>
        <table class="info-table">
          ${stats.map((s) => `
            <tr>
              <td style="color:${s.color};font-weight:700">${esc(s.name)}</td>
              <td>平均 <b>${s.avg.toFixed(2)} ms</b> · 丢包 <b style="color:${s.loss >= 5 ? "var(--bad)" : s.loss > 0 ? "var(--warn)" : "var(--ok)"}">${s.loss.toFixed(2)}%</b></td>
            </tr>
          `).join("") || `<tr><td colspan="2" style="text-align:center">暂无 Ping 任务</td></tr>`}
        </table>
      </div>
    `;
    return;
  }

  if (tab === "traffic") {
    const recs = loadData?.records || [];
    const traf = getTrafficInfo(node, live);
    const upPts = recs.map((r) => ({ t: fmtShortTime(r.time), y: Number(r.net_total_up ?? 0) / 1e9 }));
    const downPts = recs.map((r) => ({ t: fmtShortTime(r.time), y: Number(r.net_total_down ?? 0) / 1e9 }));

    body.innerHTML = `
      <div class="d-kpis">
        <div class="d-kpi"><small>累计上行</small><strong>${fmtBytes(traf.up)}</strong></div>
        <div class="d-kpi"><small>累计下行</small><strong>${fmtBytes(traf.down)}</strong></div>
        <div class="d-kpi"><small>合计已用</small><strong>${fmtBytes(traf.used)}</strong></div>
        <div class="d-kpi"><small>限额占比</small><strong>${traf.limit > 0 ? traf.pct.toFixed(2) + "%" : "不限"}</strong></div>
      </div>

      <div class="chart-box" style="margin:0;">
        <div class="chart-title"><span>累计流量趋势（GB，近 ${hours} 小时）</span></div>
        ${buildLineChartSvg([
          { name: "上行", color: "#22c55e", points: upPts },
          { name: "下行", color: "#38bdf8", points: downPts },
        ], "G")}
        <div class="legend">
          <span><i style="background:#22c55e"></i>累计上行</span>
          <span><i style="background:#38bdf8"></i>累计下行</span>
        </div>
      </div>
    `;
  }
}

function bindEvents() {
  document.getElementById("region-tabs").onclick = (e) => {
    const btn = e.target.closest("[data-region]");
    if (!btn) return;
    state.region = btn.dataset.region;
    renderTabs();
    renderSquad();
  };

  document.getElementById("status-filters").onclick = (e) => {
    const btn = e.target.closest("[data-status]");
    if (!btn) return;
    state.status = btn.dataset.status;
    document.querySelectorAll("#status-filters .chip").forEach((c) => c.classList.toggle("active", c === btn));
    renderSquad();
  };

  document.getElementById("search-input").oninput = (e) => {
    state.search = e.target.value;
    renderSquad();
  };

  document.getElementById("sort-select").onchange = (e) => {
    state.sort = e.target.value;
    renderSquad();
  };

  document.getElementById("squad-grid").onclick = (e) => {
    const card = e.target.closest("[data-uuid]");
    if (card) openDetail(card.dataset.uuid);
  };

  document.getElementById("detail-tabs").onclick = (e) => {
    const btn = e.target.closest("[data-tab]");
    if (!btn) return;
    state.detail.tab = btn.dataset.tab;
    document.querySelectorAll("#detail-tabs .d-tab").forEach((b) => b.classList.toggle("active", b === btn));
    renderDetailTab();
  };

  document.getElementById("detail-hours").onclick = async (e) => {
    const btn = e.target.closest("[data-hours]");
    if (!btn) return;
    state.detail.hours = Number(btn.dataset.hours);
    document.querySelectorAll("#detail-hours .h-btn").forEach((b) => b.classList.toggle("active", b === btn));
    await loadAndRenderDetail();
  };

  document.getElementById("btn-refresh").onclick = async () => {
    await boot();
  };

  document.getElementById("modal-close").onclick = () => document.getElementById("detail-modal").classList.remove("open");
  document.getElementById("detail-modal").onclick = (e) => {
    if (e.target.id === "detail-modal") e.currentTarget.classList.remove("open");
  };
}

async function boot() {
  try {
    state.nodes = await fetchNodes();
    renderTabs();
    renderSquad();
    connectWs();
    refreshAllCardPings();
  } catch (err) {
    setWsStatus("off", `加载失败：${err.message || err}`);
    document.getElementById("squad-grid").innerHTML = `<div class="empty">加载失败：${esc(err.message || err)}</div>`;
  }
}

bindEvents();
boot();
setInterval(refreshAllCardPings, 60000);
