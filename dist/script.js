const API_BASE = "";
const THEME_KEY = "komari_nba_theme_v1";
const PREF_KEY = "komari_nba_card_prefs_v1";
const THEME_SHORT = "komari-theme-football";
const THEME_AVATAR_FIELD = "avatars_json";
const THEME_SYNC_INTERVAL_MS = 5 * 60 * 1000;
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
  syncTimer: null,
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
      cursor: pointer;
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

function prefsSignature(prefs) {
  return JSON.stringify(
    Object.keys(prefs || {})
      .sort()
      .map((k) => [k, prefs[k]?.avatar || ""])
  );
}

function buildAvatarMapFromPrefs(prefs) {
  const map = {};
  for (const [uuid, val] of Object.entries(prefs || {})) {
    const url = typeof val === "string" ? val.trim() : String(val?.avatar || "").trim();
    if (url && isSafeAvatarUrl(url)) map[uuid] = url;
  }
  return map;
}

function extractThemeAvatarsPayload(publicJson) {
  const settings = publicJson?.data?.theme_settings ?? publicJson?.theme_settings;
  if (!settings || typeof settings !== "object") return null;

  const raw =
    settings[THEME_AVATAR_FIELD] ??
    settings[THEME_SHORT]?.[THEME_AVATAR_FIELD] ??
    null;
  if (raw === null || raw === undefined || raw === "") return {};

  if (typeof raw === "string") {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  }
  return typeof raw === "object" && !Array.isArray(raw) ? raw : {};
}

async function syncRemoteAvatars({ rerender = false } = {}) {
  try {
    const res = await fetch(`${API_BASE}/api/public?t=${Date.now()}`, {
      cache: "no-store",
      credentials: "include",
    });
    if (!res.ok) return false;
    const json = await res.json();
    const data = extractThemeAvatarsPayload(json);
    if (!data) return false;

    const before = prefsSignature(state.cardPrefs);
    const nextPrefs = { ...state.cardPrefs };
    for (const [uuid, val] of Object.entries(data)) {
      const url = typeof val === "string" ? val.trim() : String(val?.avatar || "").trim();
      if (!url) {
        if (nextPrefs[uuid]) {
          const copy = { ...nextPrefs[uuid] };
          delete copy.avatar;
          nextPrefs[uuid] = copy;
        }
        continue;
      }
      if (isSafeAvatarUrl(url)) {
        nextPrefs[uuid] = { ...(nextPrefs[uuid] || {}), avatar: url };
      }
    }
    state.cardPrefs = nextPrefs;
    saveCardPrefs();
    const changed = before !== prefsSignature(state.cardPrefs);
    if (rerender && changed) renderSquad();
    return changed;
  } catch {
    return false;
  }
}

async function commitAvatarsToKomariTheme() {
  const map = buildAvatarMapFromPrefs(state.cardPrefs);
  const endpoint = `${API_BASE}/api/admin/theme/settings?theme=${encodeURIComponent(THEME_SHORT)}`;
  const body = JSON.stringify({
    [THEME_AVATAR_FIELD]: JSON.stringify(map, null, 2),
  });

  const res = await fetch(endpoint, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body,
  });

  if (res.status === 401 || res.status === 403) {
    throw new Error("未登录 Komari 后台会话（已仅在当前浏览器预览）");
  }
  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    throw new Error(txt || `保存失败 (HTTP ${res.status})`);
  }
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
  if (!banner) return;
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
            <button class="btn" type="button" data-edit-avatar="${esc(n.uuid)}" style="padding:1.5px 6px;font-size:9.5px;background:#0f172a;color:#f8fafc;border-color:#475569;" title="登录后保存并同步到 Komari 主题设置">球星照</button>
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

async function promptNodeAvatar(uuid) {
  const node = state.nodes.find((n) => n.uuid === uuid);
  if (!node) return;
  const current = state.cardPrefs[uuid]?.avatar || "";
  const input = window.prompt(
    `为「${node.name}」填入球星照直链（https://... 或 assets/...；登录后保存将同步到 Komari 主题设置）：`,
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

  try {
    await commitAvatarsToKomariTheme();
    setWsStatus("on", `已同步 ${node.name} 球星照到 Komari 主题设置`);
  } catch (err) {
    setWsStatus("off", `主题设置同步失败: ${err.message || err}`);
    window.alert(`本地已预览，但后台同步失败：${err.message || err}`);
  }
}

function ensureAvatarBackupButton() {
  const actions = document.querySelector(".topbar .actions");
  if (!actions || document.getElementById("btn-avatar-io")) return;
  const btn = document.createElement("button");
  btn.className = "btn";
  btn.type = "button";
  btn.id = "btn-avatar-io";
  btn.textContent = "卡面备份";
  btn.onclick = async () => {
    const exported = JSON.stringify(buildAvatarMapFromPrefs(state.cardPrefs), null, 2);
    const next = window.prompt(
      "跨设备同步卡面 JSON（复制后可贴入 Komari 后台主题设置，或粘贴导入覆盖）：",
      exported
    );
    if (next === null) return;
    try {
      const parsed = JSON.parse(next);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("格式无效");
      const cleaned = {};
      for (const [k, v] of Object.entries(parsed)) {
        const url = typeof v === "string" ? v.trim() : String(v?.avatar || "").trim();
        if (isSafeAvatarUrl(url)) cleaned[k] = { ...(state.cardPrefs[k] || {}), avatar: url };
      }
      state.cardPrefs = cleaned;
      saveCardPrefs();
      renderSquad();
      try {
        await commitAvatarsToKomariTheme();
        setWsStatus("on", "已同步卡面备份到 Komari 主题设置");
      } catch (err) {
        window.alert(`本地已导入，但后台同步失败：${err.message || err}`);
      }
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

function ensureDetailModal() {
  let modal = document.getElementById("nba-detail-modal");
  if (modal) return modal;
  modal = document.createElement("div");
  modal.id = "nba-detail-modal";
  modal.style.cssText = [
    "position:fixed;inset:0;z-index:9999;display:none;align-items:center;justify-content:center;",
    "background:rgba(2,6,23,0.74);backdrop-filter:blur(4px);padding:16px;",
  ].join("");
  modal.innerHTML = `
    <div style="width:min(780px,100%);max-height:86vh;overflow:auto;background:#0f172a;color:#f8fafc;border:1px solid #334155;border-radius:14px;padding:16px;box-shadow:0 24px 60px rgba(0,0,0,0.55);">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;border-bottom:1px solid #1e293b;padding-bottom:10px;margin-bottom:12px;">
        <strong id="detail-title" style="font-size:16px;">节点详情</strong>
        <button id="nba-detail-close" class="btn" type="button">关闭</button>
      </div>
      <div id="nba-detail-body" style="font-size:13px;line-height:1.7;"></div>
    </div>
  `;
  modal.addEventListener("click", (e) => {
    if (e.target === modal || e.target.id === "nba-detail-close") {
      closeNodeDetail();
    }
  });
  document.body.appendChild(modal);
  return modal;
}

function closeNodeDetail() {
  state.detail.uuid = null;
  const hostModal = document.getElementById("detail-modal") || document.querySelector("[data-detail-modal]");
  if (hostModal) {
    hostModal.classList.remove("show", "open", "active");
    hostModal.style.display = "none";
  }
  const modal = document.getElementById("nba-detail-modal");
  if (modal) modal.style.display = "none";
}

function updateDetailHeader() {
  const uuid = state.detail.uuid;
  if (!uuid) return;
  const node = state.nodes.find((n) => n.uuid === uuid);
  if (!node) return;
  const live = state.liveMap[uuid];
  const title = document.getElementById("detail-title");
  if (title) title.textContent = `${node.name} · ${live ? "首发中" : "替补"}`;
}

function renderDetailBody(uuid, loadData, pingData) {
  const body = document.getElementById("nba-detail-body");
  if (!body) return;
  const node = state.nodes.find((n) => n.uuid === uuid);
  if (!node) return;
  const live = state.liveMap[uuid];
  const mem = getMemInfo(node, live);
  const disk = getDiskInfo(node, live);
  const traf = getTrafficInfo(node, live);
  const pings = state.pingPreview[uuid] || summarizePing(pingData || { tasks: [], records: [] });
  const loadRecords = Array.isArray(loadData?.records) ? loadData.records : [];
  const latestLoad = loadRecords.length ? loadRecords[loadRecords.length - 1] : null;
  const loadTime = latestLoad ? fmtAxisTime(toEpoch(latestLoad.time || latestLoad.ts || Date.now())) : "--";

  body.innerHTML = `
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:8px;margin-bottom:12px;">
      <div>地区：<b>${esc(fmtRegionLabel(node.region))}</b></div>
      <div>系统：<b>${esc(node.os || "--")} (${esc(node.arch || "--")})</b></div>
      <div>CPU：<b>${esc(node.cpu_name || "--")} (${node.cpu_cores || 0}C)</b></div>
      <div>内存：<b>${fmtBytes(mem.used)} / ${fmtBytes(mem.total)}</b></div>
      <div>存储：<b>${fmtBytes(disk.used)} / ${fmtBytes(disk.total)}</b></div>
      <div>流量：<b>${fmtBytes(traf.used)}${traf.limit > 0 ? " / " + fmtBytes(traf.limit) : ""}</b></div>
      <div>在线时长：<b>${live ? fmtUptime(live.uptime) : "离线"}</b></div>
      <div>最近负载采样：<b>${esc(loadTime)} (${loadRecords.length} 条)</b></div>
    </div>
    <div style="font-weight:700;margin-bottom:6px;">最近 Ping 摘要</div>
    ${
      pings.length
        ? pings.map((p) => `<div style="margin-bottom:4px;">${esc(p.name)}：<b>${p.latest !== null ? p.latest.toFixed(0) + " ms" : "--"}</b> · 丢包 ${p.loss.toFixed(1)}%</div>`).join("")
        : `<div style="color:#94a3b8;">暂无 Ping 数据</div>`
    }
  `;
}

async function openNodeDetail(uuid) {
  const node = state.nodes.find((n) => n.uuid === uuid);
  if (!node) return;
  state.detail.uuid = uuid;

  const hostModal = document.getElementById("detail-modal") || document.querySelector("[data-detail-modal]");
  if (hostModal) {
    hostModal.classList.add("show", "open");
    hostModal.style.display = "flex";
    updateDetailHeader();
    window.dispatchEvent(new CustomEvent("komari:open-detail", { detail: { uuid, node } }));
  }

  const modal = ensureDetailModal();
  modal.style.display = "flex";
  updateDetailHeader();
  renderDetailBody(uuid, state.detail.loadData, state.detail.pingData);

  try {
    const [loadData, pingData] = await Promise.all([
      fetchLoadRecords(uuid, state.detail.hours),
      fetchPingRecords(uuid, 1),
    ]);
    if (state.detail.uuid !== uuid) return;
    state.detail.loadData = loadData;
    state.detail.pingData = pingData;
    if (pingData.tasks.length) {
      state.pingPreview[uuid] = summarizePing(pingData);
    }
    renderDetailBody(uuid, loadData, pingData);
  } catch {}
}

function bindEvents() {
  document.getElementById("btn-theme")?.addEventListener("click", () => {
    state.theme = state.theme === "light" ? "dark" : "light";
    applyTheme();
  });

  document.getElementById("btn-refresh")?.addEventListener("click", async () => {
    await syncRemoteAvatars({ rerender: true });
    await refreshAllCardPings();
  });

  document.getElementById("region-tabs")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-region]");
    if (!btn) return;
    state.region = btn.getAttribute("data-region") || "ALL";
    renderTabs();
    renderSquad();
  });

  document.getElementById("filter-status")?.addEventListener("change", (e) => {
    state.status = e.target.value;
    renderSquad();
  });

  document.getElementById("filter-sort")?.addEventListener("change", (e) => {
    state.sort = e.target.value;
    renderSquad();
  });

  document.getElementById("filter-search")?.addEventListener("input", (e) => {
    state.search = e.target.value;
    renderSquad();
  });

  document.getElementById("squad-grid")?.addEventListener("click", (e) => {
    const editBtn = e.target.closest("[data-edit-avatar]");
    if (editBtn) {
      e.stopPropagation();
      const uuid = editBtn.getAttribute("data-edit-avatar");
      if (uuid) promptNodeAvatar(uuid);
      return;
    }
    const card = e.target.closest(".node-card[data-uuid]");
    if (!card) return;
    const uuid = card.getAttribute("data-uuid");
    if (uuid) openNodeDetail(uuid);
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && state.detail.uuid) closeNodeDetail();
  });
}

async function boot() {
  injectCompactStyles();
  applyNbaBranding();
  applyTheme();
  ensureAvatarBackupButton();
  bindEvents();

  try {
    state.nodes = await fetchNodes();
  } catch (e) {
    setWsStatus("off", `加载节点失败: ${e.message}`);
  }

  await syncRemoteAvatars();
  renderTabs();
  renderExpiryBanner();
  renderSquad();
  connectWs();
  refreshAllCardPings();

  clearInterval(state.syncTimer);
  state.syncTimer = setInterval(() => {
    if (!document.hidden) syncRemoteAvatars({ rerender: true });
  }, THEME_SYNC_INTERVAL_MS);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot);
} else {
  boot();
}
