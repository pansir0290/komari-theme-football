const API_BASE = "";
const THEME_KEY = "komari_football_theme_v1";
const COLORS = ["#22c55e", "#f59e0b", "#38bdf8", "#a855f7", "#ef4444"];

const REGION_NAMES = {
  HK: "香港", JP: "日本", SG: "新加坡", TW: "台湾", KR: "韩国", CN: "中国",
  US: "美国", CA: "加拿大", BR: "巴西", DE: "德国", GB: "英国", UK: "英国",
  FR: "法国", NL: "荷兰", CH: "瑞士", SE: "瑞典", FI: "芬兰", AU: "澳大利亚",
};

const state = {
  nodes: [],
  liveMap: {},
  pingPreview: {},
  region: "ALL",
  status: "all",
  search: "",
  sort: "due",
  theme: localStorage.getItem(THEME_KEY) || "dark",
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

function applyTheme() {
  const isLight = state.theme === "light";
  document.body.classList.toggle("light", isLight);
  const btn = document.getElementById("btn-theme");
  if (btn) btn.textContent = isLight ? "🌙 Dark" : "☀️ Lighting";
  localStorage.setItem(THEME_KEY, state.theme);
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

function getRemainDays(expiredAt) {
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

/* 兼容国旗 Emoji / 国家名 / 二字区号 */
function extractRegionCode(region = "") {
  const raw = String(region).trim();
  const upper = raw.toUpperCase();
  const flagMap = {
    "🇭🇰": "HK", "🇯🇵": "JP", "🇸🇬": "SG", "🇹🇼": "TW", "🇰🇷": "KR", "🇨🇳": "CN",
    "🇺🇸": "US", "🇨🇦": "CA", "🇧🇷": "BR", "🇩🇪": "DE", "🇬🇧": "GB", "🇫🇷": "FR",
    "🇳🇱": "NL", "🇨🇭": "CH", "🇸🇪": "SE", "🇫🇮": "FI", "🇦🇺": "AU",
  };
  for (const [emoji, code] of Object.entries(flagMap)) {
    if (raw.includes(emoji)) return code;
  }
  const m = upper.match(/\b(HK|JP|SG|TW|KR|CN|US|CA|BR|DE|GB|UK|FR|NL|CH|SE|FI|AU)\b/);
  if (m) return m[1] === "UK" ? "GB" : m[1];
  for (const [code, zh] of Object.entries(REGION_NAMES)) {
    if (raw.includes(zh)) return code;
  }
  return upper || "OTHER";
}

function fmtRegionLabel(region = "") {
  const code = extractRegionCode(region);
  const zh = REGION_NAMES[code];
  return zh ? `${code} · ${zh}` : code;
}

function calcOvr(node, live) {
  const cores = Number(node.cpu_cores) || 1;
  const memGb = (Number(node.mem_total) || 0) / 1e9;
  const onlineBonus = live ? 6 : -10;
  return Math.max(45, Math.min(99, Math.round(64 + Math.min(18, cores * 2.2) + Math.min(13, memGb * 1.1) + onlineBonus)));
}

function positionTag(node) {
  const cores = Number(node.cpu_cores) || 1;
  const memGb = (Number(node.mem_total) || 0) / 1e9;
  if (memGb >= 8 || cores >= 8) return "ST 前锋";
  if (memGb >= 2 || cores >= 2) return "CM 中场";
  return "CB 后卫";
}

function miniJerseySvg() {
  return `
    <svg class="jersey-mini" viewBox="0 0 120 120" fill="none">
      <path d="M36 18 L48 12 L60 20 L72 12 L84 18 L106 34 L94 54 L84 46 L84 106 L36 106 L36 46 L26 54 L14 34 Z"
            fill="rgba(245,158,11,0.22)" stroke="#f59e0b" stroke-width="6" stroke-linejoin="round"/>
    </svg>
  `;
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
  return { used, total, pct: total > 0 ? (used / total) * 100 : 0 };
}

function getDiskInfo(node, live) {
  const used = Number(live?.disk?.used ?? 0);
  const total = Number(live?.disk?.total ?? node.disk_total ?? 0);
  return { used, total, pct: total > 0 ? (used / total) * 100 : 0 };
}

function getTrafficInfo(node, live) {
  const up = Number(live?.network?.totalUp ?? 0);
  const down = Number(live?.network?.totalDown ?? 0);
  const used = up + down;
  const limit = Number(node.traffic_limit ?? 0);
  return { up, down, used, limit, pct: limit > 0 ? Math.min(100, (used / limit) * 100) : 0 };
}

async function fetchNodes() {
  const res = await fetch(`${API_BASE}/api/nodes`, { cache: "no-store" });
  const json = await res.json();
  if (json.status !== "success") throw new Error(json.message || "获取节点列表失败");
  return Array.isArray(json.data) ? json.data : [];
}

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
  try {
    const ws = new WebSocket(`${proto}//${baseUrl.host}/api/clients`);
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
          renderExpiryBanner();
          renderKpi(filteredNodes());
          renderSquad();
          if (state.detail.uuid) updateDetailHeader();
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

function summarizePing(data) {
  const tasks = data.tasks || [];
  const records = data.records || [];
  return tasks.slice(0, 3).map((t) => {
    const list = records.filter((r) => r.task_id === t.id);
    const valid = list.filter((r) => Number(r.value) >= 0);
    const latest = valid.length ? Number(valid[valid.length - 1].value) : null;
    const loss = list.length ? (list.filter((r) => Number(r.value) < 0).length / list.length) * 100 : 0;
    const tail = list.slice(-10).map((r) => Number(r.value));
    return { id: t.id, name: t.name, latest, loss, tail };
  });
}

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

function renderExpiryBanner() {
  const banner = document.getElementById("expiry-banner");
  const urgentList = state.nodes
    .map((n) => ({ n, days: getRemainDays(n.expired_at) }))
    .filter((x) => x.days !== null && x.days <= 10)
    .sort((a, b) => a.days - b.days);

  if (!urgentList.length) {
    banner.classList.remove("show");
    return;
  }
  banner.classList.add("show");
  document.getElementById("expiry-count").textContent = `⚠️ ${urgentList.length} 台 10 天内到期`;
  document.getElementById("expiry-names").textContent = urgentList
    .map((x) => `${x.n.name}（${x.days <= 0 ? "已过期" : `剩 ${x.days} 天`}）`)
    .join(" · ");
}

function renderTabs() {
  const counts = { ALL: state.nodes.length };
  for (const n of state.nodes) {
    const code = extractRegionCode(n.region);
    counts[code] = (counts[code] || 0) + 1;
  }
  const codes = Object.keys(counts).filter((k) => k !== "ALL").sort((a, b) => counts[b] - counts[a]);
  const tabs = ["ALL", ...codes];
  document.getElementById("region-tabs").innerHTML = tabs.map((t) => `
    <button class="tab ${state.region === t ? "active" : ""}" data-region="${esc(t)}">
      ${t === "ALL" ? "全部赛区" : esc(fmtRegionLabel(t))} (${counts[t] || 0})
    </button>
  `).join("");
}

function renderKpi(list) {
  const onlineCount = list.filter((n) => isNodeOnline(n.uuid)).length;
  let totalUp = 0, totalDown = 0, totalMem = 0, usedMem = 0, totalTraffic = 0;
  for (const n of list) {
    const live = state.liveMap[n.uuid];
    const m = getMemInfo(n, live);
    const t = getTrafficInfo(n, live);
    totalMem += m.total;
    usedMem += m.used;
    totalUp += Number(live?.network?.up ?? 0);
    totalDown += Number(live?.network?.down ?? 0);
    totalTraffic += t.used;
  }
  document.getElementById("kpi-grid").innerHTML = `
    <div class="kpi"><div class="label">首发在线</div><div class="val" style="color:var(--ok)">${onlineCount} / ${list.length}</div><div class="sub">实时 WS 同步</div></div>
    <div class="kpi"><div class="label">实时总上行</div><div class="val">${fmtSpeed(totalUp)}</div><div class="sub">当前赛区</div></div>
    <div class="kpi"><div class="label">实时总下行</div><div class="val">${fmtSpeed(totalDown)}</div><div class="sub">当前赛区</div></div>
    <div class="kpi"><div class="label">内存使用</div><div class="val">${fmtBytes(usedMem)}</div><div class="sub">总量 ${fmtBytes(totalMem)}</div></div>
    <div class="kpi"><div class="label">累计已用流量</div><div class="val">${fmtBytes(totalTraffic)}</div><div class="sub">上下行合计</div></div>
  `;
}

function filteredNodes() {
  const q = state.search.trim().toLowerCase();
  const list = state.nodes.filter((n) => {
    if (state.region !== "ALL" && extractRegionCode(n.region) !== state.region) return false;
    const online = isNodeOnline(n.uuid);
    const days = getRemainDays(n.expired_at);
    if (state.status === "online" && !online) return false;
    if (state.status === "offline" && online) return false;
    if (state.status === "expiring" && !(days !== null && days <= 10)) return false;
    if (q) {
      const hay = `${n.name || ""} ${n.region || ""} ${n.cpu_name || ""} ${n.os || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  list.sort((a, b) => {
    if (state.sort === "name") return String(a.name || "").localeCompare(String(b.name || ""));
    if (state.sort === "cpu") return getCpuPct(state.liveMap[b.uuid]) - getCpuPct(state.liveMap[a.uuid]);
    if (state.sort === "online") return Number(isNodeOnline(b.uuid)) - Number(isNodeOnline(a.uuid));
    const da = getRemainDays(a.expired_at);
    const db = getRemainDays(b.expired_at);
    return (da === null ? 999999 : da) - (db === null ? 999999 : db);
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
    const days = getRemainDays(n.expired_at);
    const ovr = calcOvr(n, live);

    let dueClass = "";
    let dueText = "长期";
    if (days !== null) {
      if (days <= 0) { dueClass = "urgent"; dueText = `已过期 ${Math.abs(days)}天`; }
      else if (days <= 10) { dueClass = "urgent"; dueText = `剩 ${days}天`; }
      else if (days <= 30) { dueClass = "soon"; dueText = `剩 ${days}天`; }
      else { dueText = `剩 ${days}天`; }
    }

    const priceText = n.price ? `${esc(n.currency || "¥")}${n.price}/${fmtCycle(n.billing_cycle)}` : "未设价格";
    const pings = state.pingPreview[n.uuid] || [];
    const pingHtml = pings.length
      ? pings.map((p) => {
          const ms = p.latest !== null ? `${p.latest.toFixed(0)} ms` : "--";
          const lossColor = p.loss >= 5 ? "var(--bad)" : p.loss > 0 ? "var(--warn)" : "var(--ok)";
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
              <div class="ping-loss" style="color:${lossColor}">${p.loss.toFixed(1)}%</div>
              <div class="blocks">${blocks}</div>
            </div>
          `;
        }).join("")
      : `<div class="ping-row"><div class="ping-name" style="color:var(--muted)">暂无Ping任务</div><div class="ping-ms">--</div><div class="ping-loss">--</div><div class="blocks"></div></div>`;

    const trafBlocksOn = Math.round((traf.pct / 100) * 20);
    const trafBlocks = Array.from({ length: 20 }, (_, i) => `<i class="${i < trafBlocksOn ? "on" : ""}"></i>`).join("");

    return `
      <article class="node-card ${online ? "online" : "offline"} ${dueClass === "urgent" ? "expiring" : ""}" data-uuid="${esc(n.uuid)}">
        <div class="nc-head">
          <div class="nc-title-wrap">
            <span class="ovr-badge">${ovr}</span>
            <span class="nc-region">${esc(extractRegionCode(n.region))}</span>
            <span class="nc-name">${esc(n.name || "未命名")}</span>
          </div>
          <div class="nc-badges">
            <span class="due-tag ${dueClass}">${esc(dueText)}</span>
            <span class="nc-status ${online ? "" : "off"}">${online ? `在线 ${fmtUptime(live.uptime)}` : "离线"}</span>
          </div>
        </div>

        <div class="pitch-strip">
          <div class="pitch-left">
            ${miniJerseySvg()}
            <span class="pitch-pos">${positionTag(n)}</span>
            <span class="pitch-cpu">${esc(n.cpu_name || "未知引擎")}</span>
          </div>
          <span style="color:var(--muted);flex-shrink:0;">${n.cpu_cores || 0}C</span>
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
          <span>${fmtBytes(n.mem_total)} · ${fmtBytes(n.disk_total)}</span>
          <span><b>${esc(dueText)}</b> · ${priceText}</span>
        </div>
      </article>
    `;
  }).join("");
}

/* 路由切换：全屏详情页 <-> 首页 */
function navigateToDetail(uuid, push = true) {
  state.detail.uuid = uuid;
  if (push) location.hash = `#/node/${encodeURIComponent(uuid)}`;
  document.getElementById("home-view").classList.add("hidden");
  document.getElementById("detail-view").classList.add("active");
  window.scrollTo({ top: 0, behavior: "instant" });
  updateDetailHeader();
  loadAndRenderDetail();
}

function navigateHome(push = true) {
  state.detail.uuid = null;
  if (push && location.hash) history.pushState(null, "", location.pathname + location.search);
  document.getElementById("detail-view").classList.remove("active");
  document.getElementById("home-view").classList.remove("hidden");
}

function updateDetailHeader() {
  const node = state.nodes.find((n) => n.uuid === state.detail.uuid);
  if (!node) return;
  const online = isNodeOnline(node.uuid);
  const days = getRemainDays(node.expired_at);
  document.getElementById("detail-title").textContent = `${node.name || "节点"} (${online ? "在线" : "离线"})`;
  document.getElementById("detail-meta").textContent =
    `${fmtRegionLabel(node.region)} · ${node.cpu_cores || 0} vCPU · ${fmtBytes(node.mem_total)} 内存 · ${days !== null ? `剩 ${days} 天` : "长期"} · ${node.os || "-"}`;
}

function buildLineChartSvg(seriesList, unit = "", minZero = true) {
  const W = 900, H = 205, padL = 54, padR = 16, padT = 16, padB = 26;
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
      <line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="rgba(148,163,184,0.18)" />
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
    return pts ? `<polyline fill="none" stroke="${s.color}" stroke-width="2.2" points="${pts}" />` : "";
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

async function loadAndRenderDetail() {
  const { uuid, hours } = state.detail;
  const node = state.nodes.find((n) => n.uuid === uuid);
  if (!node) return;
  const body = document.getElementById("detail-body");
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
  if (!node) return;
  const live = state.liveMap[uuid];
  const body = document.getElementById("detail-body");

  if (tab === "load") {
    const recs = loadData?.records || [];
    const cpu = getCpuPct(live);
    const mem = getMemInfo(node, live);
    const disk = getDiskInfo(node, live);
    const traf = getTrafficInfo(node, live);
    const days = getRemainDays(node.expired_at);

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
        <div class="d-kpi"><small>到期剩余</small><strong style="color:${days !== null && days <= 10 ? "var(--bad)" : "var(--accent)"}">${days === null ? "长期" : `${days} 天`}</strong></div>
      </div>
      <div class="chart-box">
        <div class="chart-title"><span>CPU & 内存趋势（近 ${hours} 小时）</span></div>
        ${buildLineChartSvg([
          { name: "CPU", color: "#38bdf8", points: cpuPts },
          { name: "内存", color: "#a855f7", points: memPts },
        ], "%")}
        <div class="legend"><span><i style="background:#38bdf8"></i>CPU (%)</span><span><i style="background:#a855f7"></i>内存 (%)</span></div>
      </div>
      <div class="chart-box">
        <div class="chart-title"><span>网速趋势（KB/s）</span></div>
        ${buildLineChartSvg([
          { name: "上行", color: "#22c55e", points: netUpPts },
          { name: "下行", color: "#f59e0b", points: netDownPts },
        ], "K")}
        <div class="legend"><span><i style="background:#22c55e"></i>上行</span><span><i style="background:#f59e0b"></i>下行</span></div>
      </div>
      <div class="d-grid-2">
        <div class="chart-box" style="margin:0;">
          <div class="chart-title"><span>流量与续费</span></div>
          <table class="info-table">
            <tr><td>已用流量</td><td>${fmtBytes(traf.used)}</td></tr>
            <tr><td>流量限额</td><td>${traf.limit > 0 ? fmtBytes(traf.limit) : "不限"}</td></tr>
            <tr><td>到期天数</td><td>${days === null ? "未设置" : `${days} 天`}</td></tr>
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
        name: t.name, color: COLORS[idx % COLORS.length], avg, loss,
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
      <div class="legend"><span><i style="background:#22c55e"></i>累计上行</span><span><i style="background:#38bdf8"></i>累计下行</span></div>
    </div>
  `;
}

/* 手机左边缘向右滑动返回首页 */
function bindSwipeBack() {
  const indicator = document.getElementById("swipe-indicator");
  let startX = 0, startY = 0, tracking = false;

  window.addEventListener("touchstart", (e) => {
    if (!state.detail.uuid || e.touches.length !== 1) return;
    const t = e.touches[0];
    if (t.clientX <= 28) {
      startX = t.clientX;
      startY = t.clientY;
      tracking = true;
    }
  }, { passive: true });

  window.addEventListener("touchmove", (e) => {
    if (!tracking) return;
    const t = e.touches[0];
    const dx = t.clientX - startX;
    const dy = Math.abs(t.clientY - startY);
    if (dy > 60) { tracking = false; indicator.style.transform = "translate(-100%, -50%)"; return; }
    if (dx > 0) {
      const clamped = Math.min(dx, 90);
      indicator.style.transform = `translate(${clamped - 42}px, -50%)`;
    }
  }, { passive: true });

  window.addEventListener("touchend", (e) => {
    if (!tracking) return;
    tracking = false;
    const dx = (e.changedTouches[0]?.clientX || 0) - startX;
    indicator.style.transform = "translate(-100%, -50%)";
    if (dx >= 75) navigateHome(true);
  });
}

function setStatusFilter(nextStatus) {
  state.status = nextStatus;
  document.querySelectorAll("#status-filters .chip").forEach((c) => {
    c.classList.toggle("active", c.dataset.status === nextStatus);
  });
  renderSquad();
}

function bindEvents() {
  document.getElementById("btn-theme").onclick = () => {
    state.theme = state.theme === "dark" ? "light" : "dark";
    applyTheme();
  };

  document.getElementById("expiry-banner").onclick = () => {
    state.region = "ALL";
    state.sort = "due";
    document.getElementById("sort-select").value = "due";
    renderTabs();
    setStatusFilter("expiring");
  };

  document.getElementById("region-tabs").onclick = (e) => {
    const btn = e.target.closest("[data-region]");
    if (!btn) return;
    state.region = btn.dataset.region;
    renderTabs();
    renderSquad();
  };

  document.getElementById("status-filters").onclick = (e) => {
    const btn = e.target.closest("[data-status]");
    if (btn) setStatusFilter(btn.dataset.status);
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
    if (card) navigateToDetail(card.dataset.uuid, true);
  };

  document.getElementById("btn-back").onclick = () => navigateHome(true);

  window.addEventListener("popstate", () => {
    const m = location.hash.match(/^#\/node\/(.+)$/);
    if (m) navigateToDetail(decodeURIComponent(m[1]), false);
    else navigateHome(false);
  });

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

  document.getElementById("btn-refresh").onclick = () => boot();
  bindSwipeBack();
}

async function boot() {
  applyTheme();
  try {
    state.nodes = await fetchNodes();
    renderExpiryBanner();
    renderTabs();
    renderSquad();
    connectWs();
    refreshAllCardPings();

    const m = location.hash.match(/^#\/node\/(.+)$/);
    if (m) {
      const uuid = decodeURIComponent(m[1]);
      if (state.nodes.some((n) => n.uuid === uuid)) navigateToDetail(uuid, false);
    }
  } catch (err) {
    setWsStatus("off", `加载失败：${err.message || err}`);
    document.getElementById("squad-grid").innerHTML = `<div class="empty">加载失败：${esc(err.message || err)}</div>`;
  }
}

bindEvents();
boot();
setInterval(refreshAllCardPings, 60000);
