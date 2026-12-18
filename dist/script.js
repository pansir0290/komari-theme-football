const API_BASE = "";
const THEME_KEY = "komari_football_theme_v1";
const PREF_KEY = "komari_football_card_prefs_v1";
const COLORS = ["#22c55e", "#f59e0b", "#38bdf8", "#a855f7", "#ef4444"];

const PLAYER_AVATARS = {};

const REGION_NAMES = {
  HK: "香港", JP: "日本", SG: "新加坡", TW: "台湾", KR: "韩国", CN: "中国",
  US: "美国", CA: "加拿大", BR: "巴西", DE: "德国", GB: "英国", UK: "英国",
  FR: "法国", NL: "荷兰", CH: "瑞士", SE: "瑞典", FI: "芬兰", AU: "澳大利亚",
};

const CARD_THEMES = [
  {
    name: "cosmic",
    grad: "linear-gradient(165deg,#3b0764 0%,#7e22ce 38%,#0f172a 78%,#1e1b4b 100%)",
    outerStroke: "#facc15",
    innerStroke: "#38bdf8",
    glow: "rgba(168,85,247,0.38)",
    pillBg: "rgba(9,13,22,0.88)",
    pillBorder: "#f59e0b",
  },
  {
    name: "toty",
    grad: "linear-gradient(165deg,#1d4ed8 0%,#0f172a 58%,#1e3a8a 100%)",
    outerStroke: "#fde047",
    innerStroke: "#60a5fa",
    glow: "rgba(37,99,235,0.36)",
    pillBg: "rgba(9,13,22,0.88)",
    pillBorder: "#fbbf24",
  },
  {
    name: "gold",
    grad: "linear-gradient(165deg,#92400e 0%,#451a03 58%,#78350f 100%)",
    outerStroke: "#fef08a",
    innerStroke: "#f59e0b",
    glow: "rgba(217,119,6,0.35)",
    pillBg: "rgba(24,18,10,0.9)",
    pillBorder: "#fde68a",
  },
  {
    name: "emerald",
    grad: "linear-gradient(165deg,#065f46 0%,#0f172a 62%,#064e3b 100%)",
    outerStroke: "#6ee7b7",
    innerStroke: "#34d399",
    glow: "rgba(16,185,129,0.34)",
    pillBg: "rgba(6,24,20,0.9)",
    pillBorder: "#6ee7b7",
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

function calcOvr(node, live) {
  const cores = Number(node.cpu_cores) || 1;
  const memGb = (Number(node.mem_total) || 0) / 1e9;
  const bonus = live ? 6 : -10;
  return Math.max(45, Math.min(99, Math.round(64 + Math.min(18, cores * 2.2) + Math.min(13, memGb * 1.1) + bonus)));
}

function positionTag(node) {
  const cores = Number(node.cpu_cores) || 1;
  const memGb = (Number(node.mem_total) || 0) / 1e9;
  if (memGb >= 8 || cores >= 8) return "ST";
  if (memGb >= 2 || cores >= 2) return "CM";
  return "CB";
}

function pickCardTheme(node, online, ovr) {
  if (!online) {
    return {
      name: "offline",
      grad: "linear-gradient(165deg,#334155 0%,#0f172a 100%)",
      outerStroke: "#64748b",
      innerStroke: "#475569",
      glow: "rgba(15,23,42,0.45)",
      pillBg: "rgba(15,23,42,0.9)",
      pillBorder: "#94a3b8",
    };
  }
  const seed = String(node.uuid || node.name || "").split("").reduce((a, c) => a + c.charCodeAt(0), 0);
  if (ovr >= 90) return CARD_THEMES[0];
  return CARD_THEMES[seed % CARD_THEMES.length];
}

function getAvatarUrl(node) {
  const custom = state.cardPrefs[node.uuid]?.avatar;
  const candidate = (custom && custom.trim()) || PLAYER_AVATARS[node.uuid] || PLAYER_AVATARS[node.name] || "";
  return isSafeAvatarUrl(candidate) ? candidate : "";
}

function shieldSilhouetteSvg() {
  return `
    <svg viewBox="0 0 120 130" fill="none" style="position:absolute;inset:0;width:100%;height:100%;opacity:0.92;pointer-events:none;">
      <circle cx="60" cy="44" r="18" fill="rgba(255,255,255,0.2)"/>
      <path d="M24 120 C26 84, 40 67, 60 67 C80 67, 94 84, 96 120 Z" fill="rgba(255,255,255,0.16)"/>
      <path d="M43 72 L60 90 L77 72 L84 120 L36 120 Z" fill="rgba(15,23,42,0.36)"/>
    </svg>
  `;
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
      setWsStatus("on", `实时连接中 · ${state.nodes.length} 台节点`);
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
  if (!urgentList.length) { banner.classList.remove("show"); return; }
  banner.classList.add("show");
  document.getElementById("expiry-count").textContent = `⚠️ ${urgentList.length} 台 10 天内到期`;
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
    totalMem += m.total; usedMem += m.used;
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
    if (state.sort === "ovr") return calcOvr(b, state.liveMap[b.uuid]) - calcOvr(a, state.liveMap[a.uuid]);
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
  if (!list.length) { grid.innerHTML = `<div class="empty">没有匹配的节点</div>`; return; }

  grid.innerHTML = list.map((n, idx) => {
    const live = state.liveMap[n.uuid];
    const online = Boolean(live);
    const ovr = calcOvr(n, live);
    const pos = positionTag(n);
    const regionCode = extractRegionCode(n.region);
    const avatarUrl = getAvatarUrl(n);
    const theme = pickCardTheme(n, online, ovr);
    const cpu = getCpuPct(live);
    const mem = getMemInfo(n, live);
    const disk = getDiskInfo(n, live);
    const load1 = Number(live?.load?.load1 ?? 0);
    const traf = getTrafficInfo(n, live);
    const tcp = Number(live?.connections?.tcp ?? 0);
    const udp = Number(live?.connections?.udp ?? 0);
    const days = getRemainDays(n.expired_at);
    const clipId = `fut-clip-${idx}-${String(n.uuid || idx).replace(/[^a-zA-Z0-9_-]/g, "")}`;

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

    const shieldMedia = avatarUrl
      ? `<img src="${esc(avatarUrl)}" alt="${esc(n.name || "球员")}" loading="lazy" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:center 12%;z-index:1;" onerror="this.remove()" />`
      : shieldSilhouetteSvg();

    const memGb = Math.max(1, Math.round((Number(n.mem_total) || 0) / 1e9));
    const diskGb = Math.max(1, Math.round((Number(n.disk_total) || 0) / 1e9));
    const archShort = esc((n.arch || "x64").slice(0, 6));
    const osShort = esc((n.os || "Linux").split(" ")[0].slice(0, 8));

    return `
      <article class="node-card ${online ? "online" : "offline"} ${dueClass === "urgent" ? "expiring" : ""}" data-uuid="${esc(n.uuid)}">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:6px;">
          <span class="due-tag ${dueClass}" style="font-size:11px;font-weight:800;padding:2px 8px;">${esc(dueText)}</span>
          <div style="display:flex;gap:6px;align-items:center;">
            <span class="nc-status ${online ? "" : "off"}" style="font-size:10px;">${online ? "在线" : "离线"}</span>
            <button class="btn" data-edit-avatar="${esc(n.uuid)}" style="padding:2px 8px;font-size:10px;" title="填入外部图床直链或本地路径">卡面</button>
          </div>
        </div>

        <div style="position:relative;padding:0 12px 4px;">
          <div style="position:relative;height:316px;filter:drop-shadow(0 12px 22px ${theme.glow});">
            <svg viewBox="0 0 280 360" preserveAspectRatio="none" style="position:absolute;inset:0;width:100%;height:100%;z-index:4;pointer-events:none;">
              <defs>
                <clipPath id="${esc(clipId)}" clipPathUnits="objectBoundingBox">
                  <path d="M0.50,0.015 C0.42,0.06,0.34,0.065,0.25,0.045 L0.05,0.125 L0.085,0.72 C0.18,0.88,0.33,0.955,0.50,0.992 C0.67,0.955,0.82,0.88,0.915,0.72 L0.95,0.125 L0.75,0.045 C0.66,0.065,0.58,0.06,0.50,0.015 Z"/>
                </clipPath>
              </defs>
              <path d="M140,5 C118,22,95,23,70,16 L14,45 L24,259 C50,317,93,344,140,357 C187,344,230,317,256,259 L266,45 L210,16 C185,23,162,22,140,5 Z"
                    fill="none" stroke="${esc(theme.outerStroke)}" stroke-width="5.5"/>
              <path d="M140,14 C121,29,99,30,76,24 L23,51 L32,254 C56,307,96,333,140,346 C184,333,224,307,248,254 L257,51 L204,24 C181,30,159,29,140,14 Z"
                    fill="none" stroke="${esc(theme.innerStroke)}" stroke-width="2" opacity="0.88"/>
            </svg>

            <div style="position:absolute;inset:0;clip-path:url(#${esc(clipId)});background:${theme.grad};overflow:hidden;">
              ${shieldMedia}
              <div style="position:absolute;inset:0;z-index:2;background:linear-gradient(180deg,rgba(2,6,23,0.62) 0%,rgba(2,6,23,0.04) 38%,rgba(2,6,23,0.28) 60%,rgba(2,6,23,0.96) 100%);pointer-events:none;"></div>

              <div style="position:relative;z-index:3;padding:24px 30px 0;color:#fff;text-shadow:0 2px 6px rgba(0,0,0,0.9);">
                <div style="font-size:28px;font-weight:900;line-height:0.95;letter-spacing:-0.8px;">${ovr}</div>
                <div style="font-size:12px;font-weight:800;margin-top:3px;opacity:0.96;">${esc(regionCode)} · ${pos}</div>
              </div>

              <div style="position:absolute;left:24px;right:24px;bottom:20px;z-index:3;color:#fff;">
                <div style="text-align:center;font-size:14px;font-weight:900;letter-spacing:0.4px;text-shadow:0 2px 8px rgba(0,0,0,0.96);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-bottom:7px;">
                  ${esc(regionCode)} · ${esc(n.name || "未命名")}
                </div>
                <div style="display:grid;grid-template-columns:repeat(6,1fr);gap:2px;text-align:center;background:rgba(2,6,23,0.82);border:1px solid rgba(255,255,255,0.16);border-radius:8px;padding:5px 4px;font-size:9px;line-height:1.15;">
                  <div><div style="opacity:0.72">CPU</div><b style="color:${barColor(cpu)}">${cpu.toFixed(0)}%</b></div>
                  <div><div style="opacity:0.72">内存</div><b style="color:${barColor(mem.pct)}">${mem.pct.toFixed(0)}%</b></div>
                  <div><div style="opacity:0.72">硬盘</div><b style="color:${barColor(disk.pct)}">${disk.pct.toFixed(0)}%</b></div>
                  <div><div style="opacity:0.72">流量</div><b>${traf.limit > 0 ? traf.pct.toFixed(0) + "%" : "∞"}</b></div>
                  <div><div style="opacity:0.72">在线</div><b style="color:${online ? "var(--ok)" : "var(--muted)"}">${online ? fmtUptime(live.uptime) : "离线"}</b></div>
                  <div><div style="opacity:0.72">延迟</div><b>${esc(avgPing)}</b></div>
                </div>
              </div>
            </div>

            <div style="position:absolute;left:-6px;top:98px;z-index:5;display:flex;flex-direction:column;gap:5px;font-size:9.5px;font-weight:800;color:#f8fafc;">
              <span style="background:${theme.pillBg};border:1px solid ${theme.pillBorder};padding:2px 7px;border-radius:6px;box-shadow:0 3px 8px rgba(0,0,0,0.45);">${n.cpu_cores || 0}C</span>
              <span style="background:${theme.pillBg};border:1px solid ${theme.pillBorder};padding:2px 7px;border-radius:6px;box-shadow:0 3px 8px rgba(0,0,0,0.45);">${memGb}G</span>
              <span style="background:${theme.pillBg};border:1px solid ${theme.pillBorder};padding:2px 7px;border-radius:6px;box-shadow:0 3px 8px rgba(0,0,0,0.45);">${diskGb}G</span>
            </div>
          </div>

          <div style="display:flex;justify-content:center;gap:6px;margin-top:4px;font-size:10px;font-weight:700;">
            <span style="background:rgba(15,23,42,0.85);color:#f8fafc;border:1px solid rgba(148,163,184,0.3);padding:2px 7px;border-radius:5px;">${esc(regionCode)}</span>
            <span style="background:rgba(15,23,42,0.85);color:#93c5fd;border:1px solid rgba(148,163,184,0.3);padding:2px 7px;border-radius:5px;">${archShort}</span>
            <span style="background:rgba(15,23,42,0.85);color:#fde68a;border:1px solid rgba(148,163,184,0.3);padding:2px 7px;border-radius:5px;">${osShort}</span>
          </div>
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:11px;color:var(--muted);">
          <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(fmtRegionLabel(n.region))} · ${esc(n.cpu_name || "未知")}</span>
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

function promptNodeAvatar(uuid) {
  const node = state.nodes.find((n) => n.uuid === uuid);
  if (!node) return;
  const current = state.cardPrefs[uuid]?.avatar || "";
  const input = window.prompt(
    `为「${node.name}」填入外部图床直链（需 https://... 或 assets/players/...，留空恢复默认盾牌剪影）：`,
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
      "当前卡面映射 JSON（复制可备份；粘贴新 JSON 可覆盖导入）：",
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
  document.getElementById("detail-title").textContent = `${node.name || "节点"} (${online ? "在线" : "离线"})`;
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
        <div class="d-kpi"><small>到期剩余</small><strong style="color:${days !== null && days <= 10 ? "var(--bad)" : "var(--accent)"}">${days === null ? "长期" : `${days} 天`}</strong></div>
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
