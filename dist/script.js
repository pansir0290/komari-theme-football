const API_BASE = "";
const THEME_KEY = "komari_nba_theme_v1";
const PREF_KEY = "komari_nba_card_prefs_v1";
const COLORS = ["#22c55e", "#f59e0b", "#38bdf8", "#a855f7", "#ef4444"];

const PLAYER_AVATARS = {};

const REGION_NAMES = {
  HK: "香港", JP: "日本", SG: "新加坡", TW: "台湾", KR: "韩国", CN: "中国",
  US: "美国", CA: "加拿大", BR: "巴西", DE: "德国", GB: "英国", UK: "英国",
  FR: "法国", NL: "荷兰", CH: "瑞士", SE: "瑞典", FI: "芬兰", AU: "澳大利亚",
};

const SHIELD_D = "M140,8 C115,25,90,26,62,19 L14,48 L24,254 C50,312,94,340,140,353 C186,340,230,312,256,254 L266,48 L218,19 C190,26,165,25,140,8 Z";
const SHIELD_INNER_D = "M140,18 C119,33,97,34,72,28 L25,55 L34,249 C58,301,98,327,140,340 C182,327,222,301,246,249 L255,55 L208,28 C183,34,161,33,140,18 Z";

const NBA_SKINS = [
  {
    name: "mvp-gold",
    label: "MVP金",
    c1: "#fef08a", c2: "#eab308", c3: "#854d0e", c4: "#291504",
    stroke: "#fef9c3", accent: "#fde047", glow: "rgba(234,179,8,0.32)",
  },
  {
    name: "hof-silver",
    label: "名人堂银",
    c1: "#f8fafc", c2: "#cbd5e1", c3: "#475569", c4: "#0f172a",
    stroke: "#ffffff", accent: "#e2e8f0", glow: "rgba(148,163,184,0.28)",
  },
  {
    name: "lakers-purple",
    label: "紫金战袍",
    c1: "#c084fc", c2: "#7e22ce", c3: "#facc15", c4: "#1e1b4b",
    stroke: "#fde047", accent: "#e9d5ff", glow: "rgba(126,34,206,0.34)",
  },
  {
    name: "black-mamba",
    label: "黑曼巴",
    c1: "#475569", c2: "#1e293b", c3: "#0f172a", c4: "#020617",
    stroke: "#fbbf24", accent: "#f59e0b", glow: "rgba(15,23,42,0.42)",
  },
];

const chartRegistry = {};

function loadCardPrefs() {
  try { return JSON.parse(localStorage.getItem(PREF_KEY) || "{}"); } catch { return {}; }
}
function saveCardPrefs() {
  localStorage.setItem(PREF_KEY, JSON.stringify(state.cardPrefs));
}

const state = {
  nodes: [],
  liveMap: {},
  pingPreview: {},
  cardPrefs: loadCardPrefs(),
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

function injectCompactStyles() {
  if (document.getElementById("nba-compact-style")) return;
  const style = document.createElement("style");
  style.id = "nba-compact-style";
  style.textContent = `
    #squad-grid {
      grid-template-columns: repeat(auto-fill, minmax(238px, 1fr)) !important;
      gap: 12px !important;
    }
    .node-card {
      padding: 10px !important;
      gap: 7px !important;
      border-radius: 12px !important;
      min-width: 0 !important;
      overflow: hidden !important;
    }
    .res-grid {
      gap: 5px !important;
      grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
    }
    .res-item {
      padding: 5px 6px !important;
      min-width: 0 !important;
      overflow: hidden !important;
    }
    .r-top {
      font-size: 10px !important;
      gap: 4px !important;
      white-space: nowrap !important;
    }
    .ping-list {
      display: flex !important;
      flex-direction: column !important;
      gap: 4px !important;
      min-width: 0 !important;
      overflow: hidden !important;
    }
    .ping-row {
      display: grid !important;
      grid-template-columns: minmax(0, 1fr) auto auto 66px !important;
      align-items: center !important;
      gap: 4px !important;
      font-size: 10px !important;
      min-width: 0 !important;
      overflow: hidden !important;
    }
    .ping-name, .ping-ms, .ping-loss {
      white-space: nowrap !important;
      overflow: hidden !important;
      text-overflow: ellipsis !important;
    }
    .ping-row .blocks {
      display: grid !important;
      grid-template-columns: repeat(10, minmax(0, 1fr)) !important;
      gap: 1.5px !important;
      width: 66px !important;
      min-width: 0 !important;
      overflow: hidden !important;
    }
    .ping-row .blocks i {
      display: block !important;
      width: 100% !important;
      height: 8px !important;
      border-radius: 1.5px !important;
      background: rgba(148, 163, 184, 0.25) !important;
    }
    .ping-row .blocks i.g { background: #22c55e !important; }
    .ping-row .blocks i.y { background: #f59e0b !important; }
    .ping-row .blocks i.r { background: #ef4444 !important; }
    @media (max-width: 768px) {
      #kpi-grid {
        grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
        gap: 6px !important;
      }
      .kpi { padding: 7px 8px !important; border-radius: 10px !important; }
      .kpi .label { font-size: 10px !important; }
      .kpi .val { font-size: 13px !important; }
      .kpi .sub { display: none !important; }
      #squad-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
        gap: 8px !important;
      }
      .node-card { padding: 7px !important; gap: 5px !important; }
      .ping-row {
        grid-template-columns: minmax(0, 1fr) auto auto 54px !important;
        font-size: 9px !important;
      }
      .ping-row .blocks { width: 54px !important; }
      .nc-foot { font-size: 9.5px !important; flex-wrap: wrap; gap: 2px; }
    }
    @media (max-width: 420px) {
      #kpi-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
      }
    }
  `;
  document.head.appendChild(style);
}

function applyNbaBranding() {
  document.title = "NBA 节点球星卡监控";
  const brand = document.querySelector(".topbar .brand, .brand h1, .brand");
  if (brand) {
    const titleEl = brand.querySelector("h1, span, strong") || brand;
    if (titleEl && titleEl.childElementCount === 0) {
      titleEl.textContent = "🏀 NBA MONITOR";
    }
  }
}

function esc(v) {
  return String(v ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

function isSafeAvatarUrl(raw) {
  const s = String(raw || "").trim();
  if (!s) return true;
  if (/^https:\/\//i.test(s)) return true;
  if (/^(?:\.\/|\/)?assets\/[\w./-]+$/i.test(s)) return true;
  return false;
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

function fmtSpeed(bytesPerSec) { return fmtBytes(bytesPerSec) + "/s"; }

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

function calcRating(node, live) {
  const cores = Number(node.cpu_cores) || 1;
  const memGb = (Number(node.mem_total) || 0) / 1e9;
  const bonus = live ? 6 : -10;
  return Math.max(45, Math.min(99, Math.round(64 + Math.min(18, cores * 2.2) + Math.min(13, memGb * 1.1) + bonus)));
}

function nbaPositionTag(node) {
  const cores = Number(node.cpu_cores) || 1;
  const memGb = (Number(node.mem_total) || 0) / 1e9;
  if (cores >= 16 || memGb >= 32) return "C";
  if (cores >= 8 || memGb >= 16) return "PF";
  if (cores >= 4 || memGb >= 4) return "SF";
  if (memGb >= 2) return "SG";
  return "PG";
}

function pickNbaSkin(node, online, rating) {
  if (!online) return NBA_SKINS[3];
  const seed = String(node.uuid || node.name || "").split("").reduce((a, c) => a + c.charCodeAt(0), 0);
  if (rating >= 90) return NBA_SKINS[0];
  if (rating >= 82) return NBA_SKINS[2];
  return NBA_SKINS[seed % NBA_SKINS.length];
}

function getAvatarUrl(node) {
  const custom = state.cardPrefs[node.uuid]?.avatar;
  const candidate = (custom && custom.trim()) || PLAYER_AVATARS[node.uuid] || PLAYER_AVATARS[node.name] || "";
  return isSafeAvatarUrl(candidate) ? candidate : "";
}

function isNodeOnline(uuid) { return Boolean(state.liveMap[uuid]); }
function getCpuPct(live) { return Number(live?.cpu?.usage ?? 0); }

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
  if (state.ws) { try { state.ws.close(); } catch {} }
  const baseUrl = API_BASE ? new URL(API_BASE) : window.location;
  const proto = baseUrl.protocol === "https:" ? "wss:" : "ws:";
  try {
    const ws = new WebSocket(`${proto}//${baseUrl.host}/api/clients`);
    state.ws = ws;
    ws.onopen = () => {
      setWsStatus("on", `实时连接中 · ${state.nodes.length} 名球员`);
      ws.send("get");
      clearInterval(state.wsTimer);
      state.wsTimer = setInterval(() => { if (ws.readyState === WebSocket.OPEN) ws.send("get"); }, 2000);
    };
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        const data = msg?.data;
        if (msg?.status === "success" && data?.data) {
          const onlineIds = Array.isArray(data.online) ? data.online : Object.keys(data.data);
          const nextMap = {};
          for (const id of onlineIds) { if (data.data[id]) nextMap[id] = data.data[id]; }
          state.liveMap = nextMap;
          renderExpiryBanner();
          renderKpi(filteredNodes());
          renderSquad();
          if (state.detail.uuid) updateDetailHeader();
          setWsStatus("on", `首发 ${onlineIds.length}/${state.nodes.length} · ${new Date().toLocaleTimeString()}`);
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
  if (!urgentList.length) { banner.classList.remove("show"); return; }
  banner.classList.add("show");
  document.getElementById("expiry-count").textContent = `⚠️ ${urgentList.length} 名合同 10 天内到期`;
  document.getElementById("expiry-names").textContent = urgentList
    .map((x) => `${x.n.name}（${x.days <= 0 ? "已过期" : `剩 ${x.days} 天`}）`).join(" · ");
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
      ${t === "ALL" ? "全联盟" : esc(fmtRegionLabel(t))} (${counts[t] || 0})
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
    totalMem += m.total; usedMem += m.used;
    totalUp += Number(live?.network?.up ?? 0);
    totalDown += Number(live?.network?.down ?? 0);
    totalTraffic += t.used;
  }
  document.getElementById("kpi-grid").innerHTML = `
    <div class="kpi"><div class="label">首发阵容</div><div class="val" style="color:var(--ok)">${onlineCount}/${list.length}</div><div class="sub">WS 同步</div></div>
    <div class="kpi"><div class="label">实时上行</div><div class="val">${fmtSpeed(totalUp)}</div><div class="sub">当前分区</div></div>
    <div class="kpi"><div class="label">实时下行</div><div class="val">${fmtSpeed(totalDown)}</div><div class="sub">当前分区</div></div>
    <div class="kpi"><div class="label">内存占用</div><div class="val">${fmtBytes(usedMem)}</div><div class="sub">共 ${fmtBytes(totalMem)}</div></div>
    <div class="kpi"><div class="label">累计流量</div><div class="val">${fmtBytes(totalTraffic)}</div><div class="sub">上下行</div></div>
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
    if (state.sort === "ovr") return calcRating(b, state.liveMap[b.uuid]) - calcRating(a, state.liveMap[a.uuid]);
    if (state.sort === "online") return Number(isNodeOnline(b.uuid)) - Number(isNodeOnline(a.uuid));
    const da = getRemainDays(a.expired_at);
    const db = getRemainDays(b.expired_at);
    return (da === null ? 999999 : da) - (db === null ? 999999 : db);
  });
  return list;
}

function barColorHex(pct) {
  if (pct >= 85) return "#ef4444";
  if (pct >= 65) return "#f59e0b";
  return "#22c55e";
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
  if (!list.length) { grid.innerHTML = `<div class="empty">没有匹配的球星节点</div>`; return; }

  grid.innerHTML = list.map((n, idx) => {
    const live = state.liveMap[n.uuid];
    const online = Boolean(live);
    const rating = calcRating(n, live);
    const pos = nbaPositionTag(n);
    const regionCode = extractRegionCode(n.region);
    const avatarUrl = getAvatarUrl(n);
    const skin = pickNbaSkin(n, online, rating);
    const cpu = getCpuPct(live);
    const mem = getMemInfo(n, live);
    const disk = getDiskInfo(n, live);
    const load1 = Number(live?.load?.load1 ?? 0);
    const traf = getTrafficInfo(n, live);
    const tcp = Number(live?.connections?.tcp ?? 0);
    const udp = Number(live?.connections?.udp ?? 0);
    const days = getRemainDays(n.expired_at);
    const uid = `nba-${idx}-${String(n.uuid || idx).replace(/[^a-zA-Z0-9_-]/g, "")}`;

    let dueClass = "";
    let dueText = "长期";
    if (days !== null) {
      if (days <= 0) { dueClass = "urgent"; dueText = `过期 ${Math.abs(days)}天`; }
      else if (days <= 10) { dueClass = "urgent"; dueText = `剩 ${days}天`; }
      else if (days <= 30) { dueClass = "soon"; dueText = `剩 ${days}天`; }
      else { dueText = `剩 ${days}天`; }
    }

    const priceText = n.price ? `${esc(n.currency || "¥")}${n.price}/${fmtCycle(n.billing_cycle)}` : "未设价格";
    const pings = state.pingPreview[n.uuid] || [];
    const avgPing = pings.length
      ? (() => {
          const valid = pings.map((p) => p.latest).filter((v) => v !== null && !Number.isNaN(v));
          return valid.length ? `${Math.round(valid.reduce((a, b) => a + b, 0) / valid.length)}ms` : "--";
        })()
      : "--";

    const pingHtml = pings.length
      ? pings.map((p) => {
          const ms = p.latest !== null ? `${p.latest.toFixed(0)} ms` : "--";
          const lossColor = p.loss >= 5 ? "var(--bad)" : p.loss > 0 ? "var(--warn)" : "var(--ok)";
          const blocks = Array.from({ length: 10 }, (_, i) => {
            const v = p.tail[i];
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

    const memGb = Math.max(1, Math.round((Number(n.mem_total) || 0) / 1e9));
    const diskGb = Math.max(1, Math.round((Number(n.disk_total) || 0) / 1e9));
    const archShort = esc((n.arch || "x64").slice(0, 6));
    const osShort = esc((n.os || "Linux").split(" ")[0].slice(0, 8));
    const uptimeLabel = online ? fmtUptime(live.uptime) : "离线";
    const trafLabel = traf.limit > 0 ? `${traf.pct.toFixed(0)}%` : "∞";

    const avatarLayer = avatarUrl
      ? `<image href="${esc(avatarUrl)}" x="14" y="14" width="252" height="332" preserveAspectRatio="xMidYMin slice" clip-path="url(#${uid}-clip)" />`
      : `
        <g clip-path="url(#${uid}-clip)" opacity="0.28">
          <circle cx="140" cy="126" r="46" fill="#ffffff" />
          <path d="M56,285 C62,212,96,178,140,178 C184,178,218,212,224,285 Z" fill="#ffffff" />
        </g>
      `;

    return `
      <article class="node-card ${online ? "online" : "offline"} ${dueClass === "urgent" ? "expiring" : ""}" data-uuid="${esc(n.uuid)}">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;margin-bottom:2px;">
          <span class="due-tag ${dueClass}" style="font-size:10px;font-weight:800;padding:1.5px 6px;">${esc(dueText)}</span>
          <div style="display:flex;gap:4px;align-items:center;">
            <span style="font-size:9.5px;font-weight:800;padding:1.5px 6px;border-radius:999px;background:${online ? "#065f46" : "#334155"};color:#ecfdf5;">${online ? "首发" : "替补"}</span>
            <button class="btn" data-edit-avatar="${esc(n.uuid)}" style="padding:1.5px 6px;font-size:9.5px;background:#0f172a;color:#f8fafc;border-color:#475569;" title="仅保存在当前浏览器 localStorage，跨设备请用卡面备份">球星照</button>
          </div>
        </div>

        <div style="position:relative;padding:0 4px 1px;">
          <svg viewBox="0 0 280 360" style="width:100%;aspect-ratio:280 / 360;display:block;filter:drop-shadow(0 8px 14px ${skin.glow});">
            <defs>
              <clipPath id="${uid}-clip">
                <path d="${SHIELD_D}" />
              </clipPath>
              <linearGradient id="${uid}-bg" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stop-color="${skin.c1}" />
                <stop offset="35%" stop-color="${skin.c2}" />
                <stop offset="72%" stop-color="${skin.c3}" />
                <stop offset="100%" stop-color="${skin.c4}" />
              </linearGradient>
              <linearGradient id="${uid}-mask" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stop-color="#020617" stop-opacity="0.58" />
                <stop offset="36%" stop-color="#020617" stop-opacity="0.06" />
                <stop offset="64%" stop-color="#020617" stop-opacity="0.35" />
                <stop offset="100%" stop-color="#020617" stop-opacity="0.96" />
              </linearGradient>
            </defs>

            <path d="${SHIELD_D}" fill="url(#${uid}-bg)" />
            ${avatarLayer}
            <path d="${SHIELD_D}" fill="url(#${uid}-mask)" />
            <path d="${SHIELD_D}" fill="none" stroke="${skin.stroke}" stroke-width="5" />
            <path d="${SHIELD_INNER_D}" fill="none" stroke="${skin.accent}" stroke-width="1.6" opacity="0.75" />

            <text x="48" y="88" fill="#ffffff" font-size="36" font-weight="900" style="text-shadow:0 2px 6px rgba(0,0,0,0.9)">${rating}</text>
            <text x="48" y="106" fill="#f8fafc" font-size="13" font-weight="800" opacity="0.95">${esc(regionCode)} · ${pos}</text>

            <text x="140" y="264" text-anchor="middle" fill="#ffffff" font-size="15" font-weight="900">${esc(regionCode)} · ${esc(String(n.name || "未命名").slice(0, 16))}</text>

            <g transform="translate(36, 276)">
              <rect x="0" y="0" width="208" height="40" rx="8" fill="rgba(2,6,23,0.84)" stroke="rgba(255,255,255,0.18)" />
              <text x="17" y="14" text-anchor="middle" fill="#94a3b8" font-size="8.5" font-weight="700">CPU</text>
              <text x="17" y="30" text-anchor="middle" fill="${barColorHex(cpu)}" font-size="10.5" font-weight="900">${cpu.toFixed(0)}%</text>
              <text x="52" y="14" text-anchor="middle" fill="#94a3b8" font-size="8.5" font-weight="700">内存</text>
              <text x="52" y="30" text-anchor="middle" fill="${barColorHex(mem.pct)}" font-size="10.5" font-weight="900">${mem.pct.toFixed(0)}%</text>
              <text x="87" y="14" text-anchor="middle" fill="#94a3b8" font-size="8.5" font-weight="700">硬盘</text>
              <text x="87" y="30" text-anchor="middle" fill="${barColorHex(disk.pct)}" font-size="10.5" font-weight="900">${disk.pct.toFixed(0)}%</text>
              <text x="122" y="14" text-anchor="middle" fill="#94a3b8" font-size="8.5" font-weight="700">流量</text>
              <text x="122" y="30" text-anchor="middle" fill="#f8fafc" font-size="10.5" font-weight="900">${esc(trafLabel)}</text>
              <text x="157" y="14" text-anchor="middle" fill="#94a3b8" font-size="8.5" font-weight="700">在线</text>
              <text x="157" y="30" text-anchor="middle" fill="${online ? "#4ade80" : "#94a3b8"}" font-size="10" font-weight="900">${esc(uptimeLabel)}</text>
              <text x="191" y="14" text-anchor="middle" fill="#94a3b8" font-size="8.5" font-weight="700">延迟</text>
              <text x="191" y="30" text-anchor="middle" fill="#f8fafc" font-size="10" font-weight="900">${esc(avgPing)}</text>
            </g>
          </svg>

          <div style="position:absolute;left:-2px;top:37%;z-index:5;display:flex;flex-direction:column;gap:3px;font-size:8.5px;font-weight:800;color:#f8fafc;">
            <span style="background:rgba(9,13,22,0.92);border:1px solid ${skin.accent};padding:1.5px 5px;border-radius:4px;">${n.cpu_cores || 0}C</span>
            <span style="background:rgba(9,13,22,0.92);border:1px solid ${skin.accent};padding:1.5px 5px;border-radius:4px;">${memGb}G</span>
            <span style="background:rgba(9,13,22,0.92);border:1px solid ${skin.accent};padding:1.5px 5px;border-radius:4px;">${diskGb}G</span>
          </div>

          <div style="display:flex;justify-content:center;gap:4px;margin-top:3px;font-size:9px;font-weight:700;">
            <span style="background:#0f172a;color:#f8fafc;border:1px solid #334155;padding:1px 6px;border-radius:4px;">${esc(regionCode)}</span>
            <span style="background:#0f172a;color:#93c5fd;border:1px solid #334155;padding:1px 6px;border-radius:4px;">${archShort}</span>
            <span style="background:#0f172a;color:#fde68a;border:1px solid #334155;padding:1px 6px;border-radius:4px;">${osShort}</span>
          </div>
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;font-size:10px;color:var(--muted);">
          <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(skin.label)} · ${esc(n.cpu_name || "未知")}</span>
          <span style="flex-shrink:0;">${priceText}</span>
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
            <span>流量 <b>${traf.limit > 0 ? traf.pct.toFixed(1) + "%" : "∞"}</b></span>
            <span>${fmtBytes(traf.used)}${traf.limit > 0 ? "/" + fmtBytes(traf.limit) : ""}</span>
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

function promptNodeAvatar(uuid) {
  const node = state.nodes.find((n) => n.uuid === uuid);
  if (!node) return;
  const current = state.cardPrefs[uuid]?.avatar || "";
  const input = window.prompt(
    `为「${node.name}」填入球星照直链（需 https://... 或 assets/players/...；注意仅存当前浏览器，跨设备请点「卡面备份」导入导出）：`,
    current
  );
  if (input === null) return;
  const trimmed = input.trim();
  if (!isSafeAvatarUrl(trimmed)) {
    window.alert("仅支持 https:// 直链或 assets/ 开头的相对路径，已取消保存。");
    return;
  }
  state.cardPrefs[uuid] = { ...(state.cardPrefs[uuid] || {}), avatar: trimmed };
  saveCardPrefs();
  renderSquad();
}

function ensureAvatarBackupButton() {
  const actions = document.querySelector(".topbar .actions");
  if (!actions || document.getElementById("btn-avatar-io")) return;
  const btn = document.createElement("button");
  btn.className = "btn";
  btn.id = "btn-avatar-io";
  btn.textContent = "卡面备份";
  btn.onclick = () => {
    const exported = JSON.stringify(state.cardPrefs, null, 2);
    const next = window.prompt(
      "跨设备同步卡面 JSON（电脑复制，手机粘贴导入覆盖）：",
      exported
    );
    if (next === null) return;
    try {
      const parsed = JSON.parse(next);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("格式无效");
      const cleaned = {};
      for (const [k, v] of Object.entries(parsed)) {
        const url = typeof v === "string" ? v.trim() : String(v?.avatar || "").trim();
        if (isSafeAvatarUrl(url)) cleaned[k] = { avatar: url };
      }
      state.cardPrefs = cleaned;
      saveCardPrefs();
      renderSquad();
    } catch {
      window.alert("JSON 格式不正确，未导入。");
    }
  };
  actions.insertBefore(btn, actions.firstChild);
}

function toEpoch(ts) {
  const t = typeof ts === "number" ? (ts > 1e12 ? ts : ts * 1000) : Date.parse(ts);
  return Number.isNaN(t) ? null : t;
}

function fmtAxisTime(ms) {
  return new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function renderInteractiveChart(chartId, seriesList, unit = "", decimals = 1, minZero = true) {
  const W = 940, H = 225, padL = 56, padR = 16, padT = 16, padB = 28;
  const allTimes = seriesList.flatMap((s) => s.points.map((p) => p.t)).filter((t) => t !== null);
  const allVals = seriesList.flatMap((s) => s.points.map((p) => p.y)).filter((v) => v !== null && !Number.isNaN(v));

  if (!allTimes.length || !allVals.length) {
    return `<div class="chart-wrap"><svg class="chart-svg" viewBox="0 0 ${W} ${H}"><text x="50%" y="50%" text-anchor="middle" fill="#8e99ab" font-size="13">暂无该时段数据</text></svg></div>`;
  }

  const minT = Math.min(...allTimes);
  const maxT = Math.max(...allTimes);
  const spanT = Math.max(1, maxT - minT);
  const minY = minZero ? 0 : Math.min(...allVals);
  const maxY = Math.max(...allVals, minY + 1);
  const rangeY = maxY - minY || 1;
  const xOf = (t) => padL + ((t - minT) / spanT) * (W - padL - padR);
  const yOf = (v) => padT + (H - padT - padB) * (1 - (v - minY) / rangeY);

  const yGrid = [0, 0.25, 0.5, 0.75, 1].map((g) => {
    const val = minY + rangeY * g;
    const y = padT + (H - padT - padB) * (1 - g);
    return `
      <line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="rgba(148,163,184,0.18)" />
      <text x="${padL - 8}" y="${y + 4}" text-anchor="end" fill="#8e99ab" font-size="10">${val.toFixed(val >= 100 ? 0 : decimals)}${unit}</text>
    `;
  }).join("");

  const polylines = seriesList.map((s) => {
    const sorted = [...s.points].filter((p) => p.t !== null).sort((a, b) => a.t - b.t);
    const pts = sorted
      .filter((p) => p.y !== null && !Number.isNaN(p.y))
      .map((p) => `${xOf(p.t).toFixed(1)},${yOf(p.y).toFixed(1)}`)
      .join(" ");
    return pts ? `<polyline fill="none" stroke="${s.color}" stroke-width="2" points="${pts}" />` : "";
  }).join("");

  chartRegistry[chartId] = {
    W, H, padL, padR, padT, padB, minT, maxT, spanT, minY, maxY, rangeY, unit, decimals,
    series: seriesList.map((s) => ({
      name: s.name,
      color: s.color,
      points: [...s.points].filter((p) => p.t !== null).sort((a, b) => a.t - b.t),
    })),
  };

  return `
    <div class="chart-wrap">
      <svg class="chart-svg" id="${chartId}" viewBox="0 0 ${W} ${H}"
           onmousemove="handleChartHover(event, '${chartId}')"
           onmouseleave="hideChartHover('${chartId}')">
        ${yGrid}
        ${polylines}
        <line id="${chartId}-vline" x1="0" y1="${padT}" x2="0" y2="${H - padB}"
              stroke="#f59e0b" stroke-width="1.2" stroke-dasharray="4 4" opacity="0" />
        <g id="${chartId}-dots"></g>
        <text x="${padL}" y="${H - 7}" fill="#8e99ab" font-size="10">${esc(fmtAxisTime(minT))}</text>
        <text x="${W - padR}" y="${H - 7}" text-anchor="end" fill="#8e99ab" font-size="10">${esc(fmtAxisTime(maxT))}</text>
      </svg>
    </div>
  `;
}

function nearestPoint(points, targetT) {
  if (!points.length) return null;
  let best = points[0];
  let bestDiff = Math.abs(points[0].t - targetT);
  for (const p of points) {
    const d = Math.abs(p.t - targetT);
    if (d < bestDiff) { best = p; bestDiff = d; }
  }
  return best;
}

window.handleChartHover = function (ev, chartId) {
  const cfg = chartRegistry[chartId];
  const svg = document.getElementById(chartId);
  const tip = document.getElementById("chart-tooltip");
  if (!cfg || !svg || !tip) return;

  const rect = svg.getBoundingClientRect();
  const relX = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * cfg.W;
  const clampedX = Math.max(cfg.padL, Math.min(cfg.W - cfg.padR, relX));
  const targetT = cfg.minT + ((clampedX - cfg.padL) / Math.max(1, cfg.W - cfg.padL - cfg.padR)) * cfg.spanT;

  const vline = document.getElementById(`${chartId}-vline`);
  const dotsEl = document.getElementById(`${chartId}-dots`);
  if (vline) {
    vline.setAttribute("x1", clampedX.toFixed(1));
    vline.setAttribute("x2", clampedX.toFixed(1));
    vline.setAttribute("opacity", "0.95");
  }

  let rowsHtml = "";
  let dotsHtml = "";
  for (const s of cfg.series) {
    const pt = nearestPoint(s.points, targetT);
    if (!pt) continue;
    const valStr = pt.y === null || Number.isNaN(pt.y) ? "丢包/超时" : `${pt.y.toFixed(cfg.decimals)}${cfg.unit}`;
    rowsHtml += `<div class="tt-row"><span><i style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${s.color};margin-right:5px;"></i>${esc(s.name)}</span><b>${esc(valStr)}</b></div>`;
    if (pt.y !== null && !Number.isNaN(pt.y)) {
      const cy = cfg.padT + (cfg.H - cfg.padT - cfg.padB) * (1 - (pt.y - cfg.minY) / cfg.rangeY);
      dotsHtml += `<circle cx="${clampedX.toFixed(1)}" cy="${cy.toFixed(1)}" r="4" fill="${s.color}" stroke="#0f172a" stroke-width="1.5" />`;
    }
  }
  if (dotsEl) dotsEl.innerHTML = dotsHtml;

  tip.innerHTML = `<div class="tt-time">${esc(new Date(targetT).toLocaleTimeString())}</div>${rowsHtml}`;
  tip.style.display = "block";
  const left = Math.min(window.innerWidth - 210, ev.clientX + 14);
  const top = Math.min(window.innerHeight - 130, ev.clientY + 14);
  tip.style.left = `${left}px`;
  tip.style.top = `${top}px`;
};

window.hideChartHover = function (chartId) {
  const vline = chartId ? document.getElementById(`${chartId}-vline`) : null;
  const dotsEl = chartId ? document.getElementById(`${chartId}-dots`) : null;
  const tip = document.getElementById("chart-tooltip");
  if (vline) vline.setAttribute("opacity", "0");
  if (dotsEl) dotsEl.innerHTML = "";
  if (tip) tip.style.display = "none";
};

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
  hideChartHover();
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
  document.getElementById("detail-title").textContent = `${node.name || "球星节点"} (${online ? "首发" : "替补"})`;
  document.getElementById("detail-meta").textContent =
    `${fmtRegionLabel(node.region)} · ${node.cpu_cores || 0} vCPU · ${fmtBytes(node.mem_total)} 内存 · ${days !== null ? `剩 ${days} 天` : "长期"} · ${node.os || "-"}`;
}

async function loadAndRenderDetail() {
  const { uuid, hours } = state.detail;
  const node = state.nodes.find((n) => n.uuid === uuid);
  if (!node) return;
  document.getElementById("detail-body").innerHTML = `<div class="empty">正在拉取最近 ${hours} 小时历史数据...</div>`;
  const [loadData, pingData] = await Promise.all([fetchLoadRecords(uuid, hours), fetchPingRecords(uuid, hours)]);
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

    const cpuPts = recs.map((r) => ({ t: toEpoch(r.time), y: Number(r.cpu ?? 0) }));
    const memPts = recs.map((r) => ({
      t: toEpoch(r.time),
      y: r.ram_total ? (Number(r.ram) / Number(r.ram_total)) * 100 : (node.mem_total ? (Number(r.ram) / node.mem_total) * 100 : 0),
    }));
    const netUpPts = recs.map((r) => ({ t: toEpoch(r.time), y: Number(r.net_out ?? 0) / 1024 }));
    const netDownPts = recs.map((r) => ({ t: toEpoch(r.time), y: Number(r.net_in ?? 0) / 1024 }));

    body.innerHTML = `
      <div class="d-kpis">
        <div class="d-kpi"><small>CPU 使用率</small><strong>${cpu.toFixed(2)}%</strong></div>
        <div class="d-kpi"><small>内存使用</small><strong>${fmtBytes(mem.used)} / ${fmtBytes(mem.total)}</strong></div>
        <div class="d-kpi"><small>磁盘使用</small><strong>${fmtBytes(disk.used)} / ${fmtBytes(disk.total)}</strong></div>
        <div class="d-kpi"><small>合同剩余</small><strong style="color:${days !== null && days <= 10 ? "var(--bad)" : "var(--accent)"}">${days === null ? "长期" : `${days} 天`}</strong></div>
      </div>
      <div class="chart-box">
        <div class="chart-title"><span>CPU & 内存趋势（近 ${hours} 小时 · 鼠标悬停瞄准）</span></div>
        ${renderInteractiveChart("chart-load", [
          { name: "CPU", color: "#38bdf8", points: cpuPts },
          { name: "内存", color: "#a855f7", points: memPts },
        ], "%", 1)}
        <div class="legend"><span><i style="background:#38bdf8"></i>CPU (%)</span><span><i style="background:#a855f7"></i>内存 (%)</span></div>
      </div>
      <div class="chart-box">
        <div class="chart-title"><span>网速趋势（KB/s）</span></div>
        ${renderInteractiveChart("chart-net", [
          { name: "上行", color: "#22c55e", points: netUpPts },
          { name: "下行", color: "#f59e0b", points: netDownPts },
        ], "K", 1)}
        <div class="legend"><span><i style="background:#22c55e"></i>上行</span><span><i style="background:#f59e0b"></i>下行</span></div>
      </div>
      <div class="d-grid-2">
        <div class="chart-box" style="margin:0;">
          <div class="chart-title"><span>流量与合同</span></div>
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

    const stats = tasks.map((t, i) => {
      const list = records.filter((r) => r.task_id === t.id).sort((a, b) => toEpoch(a.time) - toEpoch(b.time));
      const valid = list.filter((r) => Number(r.value) >= 0);
      const avg = valid.length ? valid.reduce((s, r) => s + Number(r.value), 0) / valid.length : 0;
      const loss = list.length ? (list.filter((r) => Number(r.value) < 0).length / list.length) * 100 : 0;

      const bucketMs = 5 * 60 * 1000;
      const buckets = new Map();
      for (const r of list) {
        const ts = toEpoch(r.time);
        if (ts === null) continue;
        const k = Math.floor(ts / bucketMs) * bucketMs;
        const b = buckets.get(k) || { total: 0, fail: 0 };
        b.total += 1;
        if (Number(r.value) < 0) b.fail += 1;
        buckets.set(k, b);
      }
      const lossPts = Array.from(buckets.entries()).map(([k, b]) => ({ t: k, y: (b.fail / b.total) * 100 }));

      return {
        name: t.name, color: COLORS[i % COLORS.length], avg, loss,
        rttPts: list.map((r) => ({ t: toEpoch(r.time), y: Number(r.value) >= 0 ? Number(r.value) : null })),
        lossPts,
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
        <div class="chart-title"><span>三网 RTT 延迟趋势（近 ${hours} 小时 · 鼠标悬停瞄准）</span></div>
        ${renderInteractiveChart("chart-ping-rtt", stats.map((s) => ({ name: s.name, color: s.color, points: s.rttPts })), "ms", 1)}
        <div class="legend">
          ${stats.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.name)}（均 ${s.avg.toFixed(2)}ms / 丢 ${s.loss.toFixed(2)}%）</span>`).join("")}
        </div>
      </div>

      <div class="chart-box">
        <div class="chart-title"><span>三网丢包率趋势（5分钟颗粒 · 鼠标悬停瞄准）</span></div>
        ${renderInteractiveChart("chart-ping-loss", stats.map((s) => ({ name: s.name, color: s.color, points: s.lossPts })), "%", 2)}
        <div class="legend">
          ${stats.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.name)}（累计丢包 ${s.loss.toFixed(2)}%）</span>`).join("")}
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
  const upPts = recs.map((r) => ({ t: toEpoch(r.time), y: Number(r.net_total_up ?? 0) / 1e9 }));
  const downPts = recs.map((r) => ({ t: toEpoch(r.time), y: Number(r.net_total_down ?? 0) / 1e9 }));
  body.innerHTML = `
    <div class="d-kpis">
      <div class="d-kpi"><small>累计上行</small><strong>${fmtBytes(traf.up)}</strong></div>
      <div class="d-kpi"><small>累计下行</small><strong>${fmtBytes(traf.down)}</strong></div>
      <div class="d-kpi"><small>合计已用</small><strong>${fmtBytes(traf.used)}</strong></div>
      <div class="d-kpi"><small>限额占比</small><strong>${traf.limit > 0 ? traf.pct.toFixed(2) + "%" : "不限"}</strong></div>
    </div>
    <div class="chart-box" style="margin:0;">
      <div class="chart-title"><span>累计流量趋势（GB，近 ${hours} 小时 · 鼠标悬停瞄准）</span></div>
      ${renderInteractiveChart("chart-traffic", [
        { name: "上行", color: "#22c55e", points: upPts },
        { name: "下行", color: "#38bdf8", points: downPts },
      ], "G", 2)}
      <div class="legend"><span><i style="background:#22c55e"></i>累计上行</span><span><i style="background:#38bdf8"></i>累计下行</span></div>
    </div>
  `;
}

function bindSwipeBack() {
  const indicator = document.getElementById("swipe-indicator");
  let startX = 0, startY = 0, tracking = false;
  window.addEventListener("touchstart", (e) => {
    if (!state.detail.uuid || e.touches.length !== 1) return;
    const t = e.touches[0];
    if (t.clientX <= 28) { startX = t.clientX; startY = t.clientY; tracking = true; }
  }, { passive: true });
  window.addEventListener("touchmove", (e) => {
    if (!tracking) return;
    const t = e.touches[0];
    const dx = t.clientX - startX;
    if (Math.abs(t.clientY - startY) > 60) { tracking = false; indicator.style.transform = "translate(-100%, -50%)"; return; }
    if (dx > 0) indicator.style.transform = `translate(${Math.min(dx, 90) - 42}px, -50%)`;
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
  document.querySelectorAll("#status-filters .chip").forEach((c) => c.classList.toggle("active", c.dataset.status === nextStatus));
  renderSquad();
}

function bindEvents() {
  ensureAvatarBackupButton();
  document.getElementById("btn-theme").onclick = () => { state.theme = state.theme === "dark" ? "light" : "dark"; applyTheme(); };
  document.getElementById("expiry-banner").onclick = () => {
    state.region = "ALL"; state.sort = "due";
    document.getElementById("sort-select").value = "due";
    renderTabs(); setStatusFilter("expiring");
  };
  document.getElementById("region-tabs").onclick = (e) => {
    const btn = e.target.closest("[data-region]");
    if (!btn) return;
    state.region = btn.dataset.region;
    renderTabs(); renderSquad();
  };
  document.getElementById("status-filters").onclick = (e) => {
    const btn = e.target.closest("[data-status]");
    if (btn) setStatusFilter(btn.dataset.status);
  };
  document.getElementById("search-input").oninput = (e) => { state.search = e.target.value; renderSquad(); };
  document.getElementById("sort-select").onchange = (e) => { state.sort = e.target.value; renderSquad(); };
  document.getElementById("squad-grid").onclick = (e) => {
    const editBtn = e.target.closest("[data-edit-avatar]");
    if (editBtn) {
      e.stopPropagation();
      promptNodeAvatar(editBtn.dataset.editAvatar);
      return;
    }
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
  injectCompactStyles();
  applyNbaBranding();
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
