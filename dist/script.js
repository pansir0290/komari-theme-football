const API_BASE = "";
const THEME_KEY = "komari_nba_theme_v1";
const PREF_KEY = "komari_nba_card_prefs_v1";
const THEME_SHORT = "komari-theme-football";
const THEME_AVATAR_FIELD = "avatars_json";
const THEME_SYNC_INTERVAL_MS = 5 * 60 * 1000;
const COLORS = ["#22c55e", "#f59e0b", "#38bdf8", "#a855f7", "#ef4444"];

// 球星照编辑入口密码（纯前端防误触/藏入口；强鉴权仍依赖 Komari 后台登录会话）
const AVATAR_UNLOCK_PIN = "9527";
const AVATAR_UNLOCK_SESSION_KEY = "komari_nba_avatar_unlocked_v1";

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

function loadCardPrefs() {
  try { return JSON.parse(localStorage.getItem(PREF_KEY) || "{}"); } catch { return {}; }
}
function saveCardPrefs() {
  try { localStorage.setItem(PREF_KEY, JSON.stringify(state.cardPrefs)); } catch {}
}

function isAvatarUnlocked() {
  try { return sessionStorage.getItem(AVATAR_UNLOCK_SESSION_KEY) === "1"; } catch { return false; }
}

function setAvatarUnlocked(unlocked) {
  try {
    if (unlocked) sessionStorage.setItem(AVATAR_UNLOCK_SESSION_KEY, "1");
    else sessionStorage.removeItem(AVATAR_UNLOCK_SESSION_KEY);
  } catch {}
}

async function sha256Hex(text) {
  if (!window.crypto?.subtle) return String(text);
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(text)));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

let expectedPinHashPromise = null;
function getExpectedPinHash() {
  if (!expectedPinHashPromise) expectedPinHashPromise = sha256Hex(AVATAR_UNLOCK_PIN);
  return expectedPinHashPromise;
}

async function ensureAvatarUnlocked() {
  if (isAvatarUnlocked()) return true;
  const input = window.prompt("球星照编辑已锁定，请输入管理密码（当前会话有效）：");
  if (input === null) return false;
  const [inHash, expHash] = await Promise.all([sha256Hex(input.trim()), getExpectedPinHash()]);
  if (inHash !== expHash) {
    window.alert("密码错误，无法修改球星照。");
    return false;
  }
  setAvatarUnlocked(true);
  syncAvatarControlsUi();
  if (!state.detail.uuid) renderSquad();
  return true;
}

const state = {
  nodes: [],
  nodesError: "",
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
    loadMetric: "cpu",
    hours: 4,
    loadData: null,
    pingData: null,
    loading: false,
  },
};

function injectStyles() {
  if (document.getElementById("nba-compact-style")) return;
  const style = document.createElement("style");
  style.id = "nba-compact-style";
  style.textContent = `
    html, body { min-height: 100%; }
    body {
      --nba-bg: #0b101b;
      --nba-surface: #111827;
      --nba-surface-2: #172033;
      --nba-border: rgba(148, 163, 184, 0.2);
      --nba-text: #f1f5f9;
      --nba-muted: #94a3b8;
      --nba-chip-hover: #f59e0b;
      --nba-accent: #f59e0b;
      --nba-accent-ink: #0f172a;
      --nba-ring-hole: #111827;
      --nba-subbox: rgba(148, 163, 184, 0.09);
      --nba-grid: rgba(148, 163, 184, 0.14);
      --nba-crosshair: rgba(253, 224, 71, 0.78);
      --nba-tip-bg: rgba(2, 6, 23, 0.95);
      --nba-tip-text: #f8fafc;
      --nba-danger-bg: rgba(239, 68, 68, 0.16);
      --nba-danger-border: rgba(239, 68, 68, 0.65);
      --nba-danger-text: #fca5a5;
      background: var(--nba-bg) !important;
      color: var(--nba-text) !important;
    }
    body.light {
      --nba-bg: #f3f5f8;
      --nba-surface: #ffffff;
      --nba-surface-2: #f8fafc;
      --nba-border: #e2e8f0;
      --nba-text: #0f172a;
      --nba-muted: #64748b;
      --nba-chip-hover: #d97706;
      --nba-accent: #f59e0b;
      --nba-accent-ink: #0f172a;
      --nba-ring-hole: #ffffff;
      --nba-subbox: #f8fafc;
      --nba-grid: rgba(15, 23, 42, 0.08);
      --nba-crosshair: rgba(15, 23, 42, 0.55);
      --nba-tip-bg: #0f172a;
      --nba-tip-text: #f8fafc;
      --nba-danger-bg: #fef2f2;
      --nba-danger-border: #ef4444;
      --nba-danger-text: #b91c1c;
      background: var(--nba-bg) !important;
      color: var(--nba-text) !important;
    }

    body.nba-detail-mode {
      display: flex;
      flex-direction: column;
      min-height: 100dvh;
      background: var(--nba-bg) !important;
    }
    body.nba-detail-mode .topbar ~ *:not(#nba-detail-page),
    body.nba-detail-mode #app,
    body.nba-detail-mode main,
    body.nba-detail-mode .container,
    body.nba-detail-mode #squad-grid,
    body.nba-detail-mode #region-tabs,
    body.nba-detail-mode #kpi-grid,
    body.nba-detail-mode #expiry-banner,
    body.nba-detail-mode #status-filters,
    body.nba-detail-mode #nba-unified-toolbar {
      display: none !important;
    }

    #region-tabs,
    #nba-legacy-toolbar,
    .nba-hidden-dup { display: none !important; }
    .toolbar ~ .toolbar,
    #nba-unified-toolbar ~ #nba-unified-toolbar,
    #status-filters ~ #nba-unified-toolbar { display: none !important; }

    #kpi-grid {
      display: grid !important;
      grid-template-columns: repeat(4, minmax(0, 1fr)) !important;
      gap: 8px !important;
    }
    .kpi {
      background: var(--nba-surface) !important;
      border: 1px solid var(--nba-border) !important;
      color: var(--nba-text) !important;
      border-radius: 10px !important;
      padding: 7px 11px !important;
      display: flex !important;
      flex-direction: row !important;
      align-items: center !important;
      justify-content: space-between !important;
      gap: 8px !important;
      min-width: 0 !important;
    }
    .kpi .label { color: var(--nba-muted) !important; font-size: 11.5px !important; white-space: nowrap; }
    .kpi .val { font-size: 14px !important; font-weight: 800 !important; white-space: nowrap; }
    .kpi .sub { display: none !important; }

    #expiry-banner.show {
      display: flex !important;
      align-items: center !important;
      justify-content: space-between !important;
      gap: 8px !important;
      padding: 7px 12px !important;
      border-radius: 10px !important;
      background: var(--nba-danger-bg) !important;
      border: 1px solid var(--nba-danger-border) !important;
      color: var(--nba-danger-text) !important;
      font-weight: 700 !important;
    }

    [data-status].active, .filter-chip.active {
      background: var(--nba-accent) !important;
      color: var(--nba-accent-ink) !important;
      border-color: var(--nba-accent) !important;
      font-weight: 800 !important;
    }

    #squad-grid {
      display: grid !important;
      grid-template-columns: repeat(4, minmax(0, 1fr)) !important;
      gap: 10px !important;
      align-items: stretch !important;
    }
    .node-card {
      background: var(--nba-surface) !important;
      border: 1px solid var(--nba-border) !important;
      color: var(--nba-text) !important;
      padding: 7px !important;
      gap: 5px !important;
      border-radius: 12px !important;
      min-width: 0 !important;
      overflow: hidden !important;
      cursor: pointer;
      display: flex !important;
      flex-direction: column !important;
      height: 100% !important;
      transition: border-color 0.15s ease, transform 0.15s ease;
    }
    .node-card.expiring {
      border-color: #ef4444 !important;
      box-shadow: 0 0 0 1px rgba(239, 68, 68, 0.35) !important;
    }
    .node-card:hover {
      border-color: var(--nba-accent) !important;
      transform: translateY(-1px);
    }
    .due-tag.urgent { background: #dc2626 !important; color: #ffffff !important; }

    .nba-node-title {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding: 3.5px 7px;
      border-radius: 8px;
      background: var(--nba-surface-2);
      border: 1px solid var(--nba-border);
      border-left: 3.5px solid var(--nba-accent);
    }
    .nba-node-name {
      font-size: 13px;
      font-weight: 900;
      color: var(--nba-text);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      min-width: 0;
    }
    .nba-node-reg {
      font-size: 9.5px;
      font-weight: 800;
      padding: 1px 5px;
      border-radius: 5px;
      background: rgba(245, 158, 11, 0.18);
      color: #d97706;
      flex-shrink: 0;
    }
    body:not(.light) .nba-node-reg { color: #fbbf24; }

    .nba-hero-row {
      display: grid;
      grid-template-columns: minmax(192px, 1.58fr) minmax(108px, 1fr);
      gap: 6px;
      align-items: stretch;
      min-width: 0;
    }
    .nba-shield-box {
      position: relative;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 0;
      min-width: 0;
    }
    .nba-shield-box svg {
      width: 100% !important;
      height: 236px !important;
      aspect-ratio: 280 / 360;
      display: block;
    }
    .nba-spec-stack {
      position: absolute;
      left: 0;
      top: 8px;
      z-index: 4;
      display: flex;
      flex-direction: column;
      gap: 1.5px;
      font-size: 7.5px;
      font-weight: 800;
      color: #f8fafc;
    }
    .nba-spec-stack span {
      background: rgba(9, 13, 22, 0.88);
      border: 1px solid var(--nba-accent);
      padding: 0.5px 3.5px;
      border-radius: 4px;
      line-height: 1.25;
    }
    .nba-side-metrics {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 3px;
      min-width: 0;
    }
    .nba-metric-tile {
      flex: 1 1 0;
      background: var(--nba-subbox);
      border: 1px solid var(--nba-border);
      border-radius: 6px;
      padding: 2.5px 5.5px;
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: 2px;
      min-width: 0;
    }
    .nba-metric-head {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 3px;
      font-size: 9px;
      color: var(--nba-text);
    }
    .nba-metric-head span { color: var(--nba-muted); font-weight: 700; }
    .nba-metric-head b { font-size: 10px; font-weight: 900; }
    .r-bar { height: 4px !important; }
    .nba-mini-tags {
      display: flex;
      flex-wrap: wrap;
      gap: 2px;
      font-size: 7.5px;
      font-weight: 700;
      margin-top: 0;
    }
    .nba-mini-tags span {
      background: var(--nba-surface-2);
      border: 1px solid var(--nba-border);
      padding: 0.5px 3px;
      border-radius: 4px;
      white-space: nowrap;
    }

    .net-row {
      display: flex !important;
      align-items: center !important;
      justify-content: space-between !important;
      gap: 4px !important;
      min-width: 0 !important;
      font-size: 9.5px !important;
      padding: 2.5px 6px !important;
      border-radius: 7px;
      background: var(--nba-subbox);
      border: 1px solid var(--nba-border);
    }
    .net-speeds {
      display: flex !important;
      align-items: center !important;
      gap: 6px !important;
      min-width: 0 !important;
      overflow: hidden !important;
    }
    .net-speeds .up, .net-speeds .down, .conn {
      white-space: nowrap !important;
      flex-shrink: 0 !important;
    }

    .traf-box {
      background: var(--nba-subbox) !important;
      border: 1px solid var(--nba-border) !important;
      border-radius: 7px !important;
      padding: 2.5px 6px !important;
      font-size: 9.5px !important;
    }
    .traf-top {
      display: flex !important;
      justify-content: space-between !important;
      align-items: center !important;
      gap: 6px !important;
      font-size: 9.5px !important;
    }
    .traf-top > span:last-child {
      white-space: nowrap !important;
      overflow: hidden !important;
      text-overflow: ellipsis !important;
      max-width: 68%;
    }
    .traf-blocks { margin-top: 2.5px !important; height: 4.5px !important; }

    .ping-list {
      display: flex !important;
      flex-direction: column !important;
      gap: 1.5px !important;
      min-width: 0 !important;
      overflow: hidden !important;
    }
    .ping-row {
      display: grid !important;
      grid-template-columns: minmax(0, 1fr) auto auto 54px !important;
      align-items: center !important;
      gap: 4px !important;
      font-size: 9.5px !important;
      min-width: 0 !important;
      overflow: hidden !important;
      color: var(--nba-text) !important;
    }
    .ping-name, .ping-ms, .ping-loss {
      white-space: nowrap !important;
      overflow: hidden !important;
      text-overflow: ellipsis !important;
    }
    .ping-row .blocks {
      display: grid !important;
      grid-template-columns: repeat(10, minmax(0, 1fr)) !important;
      gap: 1px !important;
      width: 54px !important;
      min-width: 0 !important;
      overflow: hidden !important;
    }
    .ping-row .blocks i {
      display: block !important;
      width: 100% !important;
      height: 5.5px !important;
      border-radius: 1px !important;
      background: rgba(148, 163, 184, 0.28) !important;
    }
    .ping-row .blocks i.g { background: #22c55e !important; }
    .ping-row .blocks i.y { background: #f59e0b !important; }
    .ping-row .blocks i.r { background: #ef4444 !important; }
    .nc-foot {
      margin-top: auto !important;
      color: var(--nba-muted) !important;
      border-top: 1px solid var(--nba-border) !important;
      padding-top: 4px !important;
      display: flex !important;
      justify-content: space-between !important;
      align-items: center !important;
      gap: 6px !important;
      font-size: 9.5px !important;
    }
    .nc-foot .due-urgent-text { color: #ef4444 !important; font-weight: 800 !important; }

    /* ===== 节点整页详情视图 ===== */
    #nba-detail-page {
      display: none;
      flex: 1 1 auto;
      flex-direction: column;
      gap: 12px;
      padding: 12px 16px 24px;
      width: 100%;
      max-width: 1400px;
      min-height: calc(100dvh - 56px);
      box-sizing: border-box;
      margin: 0 auto;
      background: var(--nba-bg);
    }
    #nba-detail-page.active { display: flex !important; }
    .dp-head {
      display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center;
      gap: 10px; padding: 12px 16px;
      background: var(--nba-surface); border: 1px solid var(--nba-border); border-radius: 14px;
    }
    .dp-head-left { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
    .dp-title-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .dp-title { font-size: 20px; font-weight: 800; margin: 0; color: var(--nba-text); }
    .dp-badge {
      font-size: 11px; font-weight: 700; padding: 2px 8px;
      border-radius: 999px; background: #059669; color: #ffffff;
    }
    .dp-badge.off { background: #64748b; }
    .dp-meta { font-size: 12px; color: var(--nba-muted); display: flex; flex-wrap: wrap; gap: 10px; }
    .dp-toolbar { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px; }
    .dp-tabs, .dp-hours, .dp-metrics { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
    .dp-chip {
      padding: 6px 13px; border-radius: 8px; border: 1px solid var(--nba-border);
      background: var(--nba-surface); color: var(--nba-text); font-size: 12.5px; font-weight: 700;
      cursor: pointer; transition: all 0.15s ease;
    }
    .dp-chip:hover { border-color: var(--nba-chip-hover); }
    .dp-chip.active { background: var(--nba-accent); color: var(--nba-accent-ink); border-color: var(--nba-accent); }
    .dp-kpi-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(165px, 1fr)); gap: 10px; }
    .dp-kpi {
      padding: 12px 14px; border-radius: 12px;
      background: var(--nba-surface); border: 1px solid var(--nba-border);
      display: flex; flex-direction: column; gap: 3px;
    }
    .dp-kpi .k-label { font-size: 11.5px; color: var(--nba-muted); }
    .dp-kpi .k-val { font-size: 20px; font-weight: 800; color: var(--nba-text); }
    .dp-kpi .k-sub { font-size: 11px; color: var(--nba-muted); }
    .dp-layout {
      flex: 1 1 auto;
      display: grid;
      grid-template-columns: minmax(0, 1fr) 310px;
      gap: 12px;
      align-items: stretch;
    }
    .dp-main, .dp-side { display: flex; flex-direction: column; gap: 12px; min-width: 0; height: 100%; }
    .dp-main > .dp-panel { flex: 1 1 auto; display: flex; flex-direction: column; }
    .dp-main > .dp-panel .dp-chart-wrap { flex: 1 1 auto; min-height: 320px; }
    .dp-side > .dp-panel:last-child { flex: 1 1 auto; }
    .dp-panel {
      padding: 14px; border-radius: 14px;
      background: var(--nba-surface); border: 1px solid var(--nba-border); min-width: 0;
    }
    .dp-panel-head {
      display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center;
      gap: 8px; margin-bottom: 10px;
    }
    .dp-panel-title { font-size: 14px; font-weight: 800; color: var(--nba-text); margin: 0; }
    .dp-chart-wrap { position: relative; width: 100%; height: 320px; user-select: none; }
    .dp-chart-wrap.sm { height: 220px; flex: 0 0 auto !important; }
    .dp-chart-wrap canvas { display: block; width: 100%; height: 100%; }
    .dp-tooltip {
      position: absolute; pointer-events: none; display: none; z-index: 20;
      min-width: 150px; max-width: 240px; padding: 8px 10px; border-radius: 10px;
      background: var(--nba-tip-bg); border: 1px solid rgba(245, 158, 11, 0.65);
      color: var(--nba-tip-text); font-size: 11.5px; line-height: 1.55;
      box-shadow: 0 10px 24px rgba(0, 0, 0, 0.25);
    }
    .dp-tooltip-time {
      font-weight: 800; color: #fbbf24; margin-bottom: 3px;
      border-bottom: 1px solid rgba(148, 163, 184, 0.25); padding-bottom: 2px;
    }
    .dp-tooltip-row { display: flex; justify-content: space-between; align-items: center; gap: 10px; }
    .dp-tooltip-dot { display: inline-block; width: 7px; height: 7px; border-radius: 999px; margin-right: 5px; }
    .dp-legend { display: flex; flex-wrap: wrap; gap: 12px; font-size: 11.5px; color: var(--nba-muted); margin-top: 8px; }
    .dp-legend-item { display: inline-flex; align-items: center; gap: 5px; }
    .dp-ring {
      width: 76px; height: 76px; border-radius: 50%;
      display: flex; align-items: center; justify-content: center; flex-shrink: 0;
    }
    .dp-ring-hole {
      width: 58px; height: 58px; border-radius: 50%;
      background: var(--nba-ring-hole);
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      color: var(--nba-text);
    }
    .dp-subbox { padding: 7px 9px; border-radius: 8px; background: var(--nba-subbox); border: 1px solid var(--nba-border); }
    .dp-subbox.urgent {
      background: var(--nba-danger-bg);
      border-color: var(--nba-danger-border);
      color: var(--nba-danger-text);
    }
    .dp-kv { display: grid; grid-template-columns: 88px minmax(0, 1fr); gap: 7px 10px; font-size: 12.5px; }
    .dp-kv .k { color: var(--nba-muted); }
    .dp-kv .v { color: var(--nba-text); font-weight: 600; word-break: break-all; }
    .dp-ping-table { width: 100%; border-collapse: collapse; font-size: 12px; }
    .dp-ping-table th, .dp-ping-table td {
      padding: 7px 6px; border-bottom: 1px solid var(--nba-border); text-align: left; color: var(--nba-text);
    }
    .dp-ping-table th { color: var(--nba-muted); font-weight: 700; }

    @media (min-width: 769px) {
      #status-filters, #nba-unified-toolbar {
        display: flex !important;
        flex-wrap: nowrap !important;
        justify-content: space-between !important;
        align-items: center !important;
      }
      #search-input, #nba-search-input, #btn-refresh { display: inline-flex !important; }
      #nba-region-select, #sort-select { flex: 0 0 auto !important; height: auto !important; }
    }
    @media (max-width: 1279px) and (min-width: 769px) {
      #squad-grid { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; }
      #kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; }
    }
    @media (max-width: 980px) {
      .dp-layout { grid-template-columns: 1fr; align-items: start; }
      .dp-main, .dp-side { height: auto; }
    }
    @media (max-width: 768px) {
      #kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; gap: 8px !important; }
      #kpi-grid .kpi:nth-child(1) { order: 1; }
      #kpi-grid .kpi:nth-child(4) { order: 2; }
      #kpi-grid .kpi:nth-child(2) { order: 3; }
      #kpi-grid .kpi:nth-child(3) { order: 4; }
      #search-input, #nba-search-input, #btn-refresh { display: none !important; }
      .toolbar-right {
        display: flex !important;
        justify-content: space-between !important;
        gap: 10px !important;
        width: 100% !important;
      }
      #nba-region-select, #sort-select {
        flex: 1 1 0 !important;
        min-width: 0 !important;
        height: 36px !important;
      }
      #squad-grid { grid-template-columns: 1fr !important; gap: 10px !important; }
      .nba-hero-row { grid-template-columns: minmax(168px, 1.55fr) minmax(100px, 1fr); }
      .nba-shield-box svg { height: 206px !important; }
      #nba-detail-page { padding: 10px 10px 16px; min-height: calc(100dvh - 52px); }
    }
  `;
  document.head.appendChild(style);
}

function applyNbaBranding() {
  document.title = "NBA Monitor - Komari";
  const badge = document.querySelector(".topbar .brand-badge");
  if (badge) badge.textContent = "🏀 NBA MONITOR";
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
  const raw = settings[THEME_AVATAR_FIELD] ?? settings[THEME_SHORT]?.[THEME_AVATAR_FIELD] ?? null;
  if (raw === null || raw === undefined || raw === "") return {};
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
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
      if (isSafeAvatarUrl(url)) nextPrefs[uuid] = { ...(nextPrefs[uuid] || {}), avatar: url };
    }
    state.cardPrefs = nextPrefs;
    saveCardPrefs();
    const changed = before !== prefsSignature(state.cardPrefs);
    if (rerender && changed && !state.detail.uuid) renderSquad();
    return changed;
  } catch {
    return false;
  }
}

async function commitAvatarsToKomariTheme() {
  const map = buildAvatarMapFromPrefs(state.cardPrefs);
  const endpoint = `${API_BASE}/api/admin/theme/settings?theme=${encodeURIComponent(THEME_SHORT)}`;
  const res = await fetch(endpoint, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ [THEME_AVATAR_FIELD]: JSON.stringify(map, null, 2) }),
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
  try { localStorage.setItem(THEME_KEY, state.theme); } catch {}
  if (state.detail.uuid) renderDetailPage();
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
  const res = await fetch(`${API_BASE}/api/nodes`, { cache: "no-store", credentials: "include" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = await res.json();
  if (Array.isArray(json)) return json;
  if (json?.status && json.status !== "success") throw new Error(json.message || "获取节点列表失败");
  if (Array.isArray(json?.data)) return json.data;
  if (Array.isArray(json?.data?.nodes)) return json.data.nodes;
  if (Array.isArray(json?.nodes)) return json.nodes;
  return [];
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
          if (state.detail.uuid) {
            updateDetailHeaderOnly();
          } else {
            renderExpiryBanner();
            renderKpi(filteredNodes());
            renderSquad();
          }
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
  const res = await fetch(`${API_BASE}/api/records/ping?uuid=${encodeURIComponent(uuid)}&hours=${hours}`, { cache: "no-store", credentials: "include" });
  if (!res.ok) return { tasks: [], records: [] };
  const json = await res.json();
  if (json?.status && json.status !== "success") return { tasks: [], records: [] };
  return {
    tasks: Array.isArray(json.data?.tasks) ? json.data.tasks : [],
    records: Array.isArray(json.data?.records) ? json.data.records : [],
  };
}

async function fetchLoadRecords(uuid, hours = 4) {
  const res = await fetch(`${API_BASE}/api/records/load?uuid=${encodeURIComponent(uuid)}&hours=${hours}`, { cache: "no-store", credentials: "include" });
  if (!res.ok) return { records: [] };
  const json = await res.json();
  if (json?.status && json.status !== "success") return { records: [] };
  return { records: Array.isArray(json.data?.records) ? json.data.records : [] };
}

function toEpoch(ts) {
  const t = typeof ts === "number" ? (ts > 1e12 ? ts : ts * 1000) : Date.parse(ts);
  return Number.isNaN(t) ? null : t;
}

function fmtAxisTime(ms) {
  if (!ms) return "--:--";
  return new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
}

function fmtFullTime(ms) {
  if (!ms) return "--";
  const d = new Date(ms);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mi = String(d.getMinutes()).padStart(2, "0");
  return `${mm}-${dd} ${hh}:${mi}`;
}

function summarizePing(data) {
  const tasks = data.tasks || [];
  const records = data.records || [];
  return tasks.slice(0, 3).map((t) => {
    const list = records
      .filter((r) => r.task_id === t.id)
      .sort((a, b) => (toEpoch(a.time || a.ts) || 0) - (toEpoch(b.time || b.ts) || 0));
    const valid = list.filter((r) => Number(r.value) >= 0);
    const latest = valid.length ? Number(valid[valid.length - 1].value) : null;
    const avg = valid.length ? valid.reduce((s, r) => s + Number(r.value), 0) / valid.length : null;
    const loss = list.length ? (list.filter((r) => Number(r.value) < 0).length / list.length) * 100 : 0;
    const tail = list.slice(-10).map((r) => Number(r.value));
    return { id: t.id, name: t.name, latest, avg, loss, tail, count: list.length };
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
  if (!state.detail.uuid) renderSquad();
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
  const countEl = document.getElementById("expiry-count");
  const namesEl = document.getElementById("expiry-names");
  if (countEl) countEl.textContent = `🚨 10天内到期预警：${urgentList.length} 台`;
  if (namesEl) {
    namesEl.textContent = urgentList
      .map((x) => `${x.n.name}（${x.days <= 0 ? "已过期" : `剩 ${x.days} 天`}）`).join(" · ");
  }
}

function cleanDuplicateFilterBars() {
  const homeView = document.getElementById("home-view") || document.body;
  const primaryBar = document.getElementById("status-filters") || document.getElementById("nba-unified-toolbar");
  const candidates = Array.from(homeView.querySelectorAll(".toolbar, #nba-unified-toolbar, .filter-bar, .filters-row"));
  for (const el of candidates) {
    if (el === primaryBar || el.contains(primaryBar) || primaryBar?.contains(el)) continue;
    if (el.closest("#nba-detail-page") || el.closest("#detail-view")) continue;
    el.classList.add("nba-hidden-dup");
    el.style.display = "none";
  }
}

function ensureUnifiedToolbar() {
  cleanDuplicateFilterBars();
  const primaryBar = document.getElementById("status-filters");
  if (primaryBar) {
    if (!document.getElementById("nba-region-select")) {
      const left = primaryBar.querySelector(".filters") || primaryBar;
      const sel = document.createElement("select");
      sel.id = "nba-region-select";
      sel.title = "按地区筛选";
      sel.style.cssText = "width:auto;padding:5px 10px;";
      sel.innerHTML = `<option value="ALL">全联盟</option>`;
      left.appendChild(sel);
    }
    return;
  }

  const squadGrid = document.getElementById("squad-grid");
  if (!squadGrid || !squadGrid.parentElement) return;
  if (document.getElementById("nba-unified-toolbar")) return;

  const bar = document.createElement("div");
  bar.id = "nba-unified-toolbar";
  bar.className = "toolbar";
  bar.innerHTML = `
    <div class="filters">
      <button type="button" class="chip active" data-status="all">全部</button>
      <button type="button" class="chip" data-status="online">在线</button>
      <button type="button" class="chip" data-status="offline">离线</button>
      <button type="button" class="chip" data-status="expiring">10天内到期</button>
      <select id="nba-region-select" title="按地区筛选" style="width:auto;padding:5px 10px;">
        <option value="ALL">全联盟</option>
      </select>
    </div>
    <div class="toolbar-right">
      <input id="search-input" class="search" type="search" placeholder="搜索节点 / 地区 / CPU..." />
      <button type="button" class="btn" id="btn-refresh">立即刷新</button>
      <select id="sort-select" title="排序方式" style="width:auto;padding:5px 10px;">
        <option value="due">到期优先</option>
        <option value="online">在线优先</option>
        <option value="ovr">评分优先</option>
        <option value="name">节点名称</option>
        <option value="cpu">CPU 占用</option>
      </select>
    </div>
  `;
  squadGrid.parentElement.insertBefore(bar, squadGrid);
}

function renderTabs() {
  ensureUnifiedToolbar();
  const counts = { ALL: state.nodes.length };
  for (const n of state.nodes) {
    const code = extractRegionCode(n.region);
    counts[code] = (counts[code] || 0) + 1;
  }
  const codes = Object.keys(counts).filter((k) => k !== "ALL").sort((a, b) => counts[b] - counts[a]);
  const options = ["ALL", ...codes];

  const sel = document.getElementById("nba-region-select");
  if (sel) {
    sel.innerHTML = options.map((t) => `
      <option value="${esc(t)}" ${state.region === t ? "selected" : ""}>
        ${t === "ALL" ? "全联盟" : esc(fmtRegionLabel(t))} (${counts[t] || 0})
      </option>
    `).join("");
  }

  const sortSel = document.getElementById("sort-select");
  if (sortSel && sortSel.value !== state.sort) sortSel.value = state.sort;
}

function syncStatusFilterUi() {
  const sel = document.getElementById("filter-status");
  if (sel && sel.value !== state.status) sel.value = state.status;
  document.querySelectorAll("[data-status]").forEach((btn) => {
    const st = btn.getAttribute("data-status");
    btn.classList.toggle("active", st === state.status);
  });
}

function renderKpi(list) {
  const onlineCount = list.filter((n) => isNodeOnline(n.uuid)).length;
  let totalUp = 0, totalDown = 0, totalTraffic = 0;
  for (const n of list) {
    const live = state.liveMap[n.uuid];
    const t = getTrafficInfo(n, live);
    totalUp += Number(live?.network?.up ?? 0);
    totalDown += Number(live?.network?.down ?? 0);
    totalTraffic += t.used;
  }
  const el = document.getElementById("kpi-grid");
  if (!el) return;
  el.innerHTML = `
    <div class="kpi"><div class="label">首发阵容</div><div class="val" style="color:#10b981">${onlineCount}/${list.length}</div></div>
    <div class="kpi"><div class="label">实时上行</div><div class="val">${fmtSpeed(totalUp)}</div></div>
    <div class="kpi"><div class="label">实时下行</div><div class="val">${fmtSpeed(totalDown)}</div></div>
    <div class="kpi"><div class="label">累计流量</div><div class="val">${fmtBytes(totalTraffic)}</div></div>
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
      const hay = `${n.name || ""} ${n.region || ""} ${extractRegionCode(n.region)} ${n.cpu_name || ""} ${n.os || ""} ${n.arch || ""}`.toLowerCase();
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

function barColor(pct) {
  if (pct >= 85) return "var(--bad, #ef4444)";
  if (pct >= 65) return "var(--warn, #f59e0b)";
  return "var(--ok, #22c55e)";
}

function renderSquad() {
  ensureUnifiedToolbar();
  syncStatusFilterUi();
  const list = filteredNodes();
  renderKpi(list);
  const grid = document.getElementById("squad-grid");
  if (!grid) return;

  if (!list.length) {
    const msg = state.nodesError
      ? `节点加载失败：${esc(state.nodesError)}`
      : "没有匹配的球星节点";
    grid.innerHTML = `<div class="empty">${msg}</div>`;
    return;
  }

  const unlocked = isAvatarUnlocked();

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
    const isUrgent = days !== null && days <= 10;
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

    const pingHtml = pings.length
      ? pings.map((p) => {
          const ms = p.latest !== null ? `${p.latest.toFixed(0)} ms` : "--";
          const lossColor = p.loss >= 5 ? "#ef4444" : p.loss > 0 ? "#f59e0b" : "#10b981";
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
      : `<div class="ping-row"><div class="ping-name" style="color:var(--nba-muted)">暂无Ping任务</div><div class="ping-ms">--</div><div class="ping-loss">--</div><div class="blocks"></div></div>`;

    const trafBlocksOn = Math.round((traf.pct / 100) * 20);
    const trafBlocks = Array.from({ length: 20 }, (_, i) => `<i class="${i < trafBlocksOn ? "on" : ""}"></i>`).join("");

    const memGb = Math.max(1, Math.round((Number(n.mem_total) || 0) / 1e9));
    const diskGb = Math.max(1, Math.round((Number(n.disk_total) || 0) / 1e9));
    const archShort = esc((n.arch || "x64").slice(0, 6));
    const osShort = esc((n.os || "Linux").split(" ")[0].slice(0, 8));

    const avatarLayer = avatarUrl
      ? `<image href="${esc(avatarUrl)}" x="14" y="14" width="252" height="332" preserveAspectRatio="xMidYMin slice" clip-path="url(#${uid}-clip)" />`
      : `
        <g clip-path="url(#${uid}-clip)" opacity="0.28">
          <circle cx="140" cy="126" r="46" fill="#ffffff" />
          <path d="M56,285 C62,212,96,178,140,178 C184,178,218,212,224,285 Z" fill="#ffffff" />
        </g>
      `;

    const editBtnHtml = unlocked
      ? `<button class="btn" type="button" data-edit-avatar="${esc(n.uuid)}" style="padding:1.5px 6px;font-size:9.5px;background:var(--nba-surface-2);color:var(--nba-text);border-color:var(--nba-border);" title="登录后保存并同步到 Komari 主题设置">球星照</button>`
      : "";

    return `
      <article class="node-card ${online ? "online" : "offline"} ${isUrgent ? "expiring" : ""}" data-uuid="${esc(n.uuid)}">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;">
          <span class="due-tag ${dueClass}" style="font-size:10px;font-weight:800;padding:1.5px 6px;">${esc(dueText)}</span>
          <div style="display:flex;gap:4px;align-items:center;">
            <span style="font-size:9.5px;font-weight:800;padding:1.5px 6px;border-radius:999px;background:${online ? "#059669" : "#64748b"};color:#ffffff;">${online ? "首发" : "替补"}</span>
            ${editBtnHtml}
          </div>
        </div>

        <div class="nba-node-title">
          <span class="nba-node-name" title="${esc(n.name || "未命名")}">${esc(n.name || "未命名")}</span>
          <span class="nba-node-reg">${esc(regionCode)} · ${pos}</span>
        </div>

        <div class="nba-hero-row">
          <div class="nba-shield-box">
            <div class="nba-spec-stack" style="--nba-accent:${skin.accent};">
              <span>${n.cpu_cores || 0}C</span>
              <span>${memGb}G</span>
              <span>${diskGb}G</span>
            </div>
            <svg viewBox="0 0 280 360" style="filter:drop-shadow(0 5px 10px ${skin.glow});">
              <defs>
                <clipPath id="${uid}-clip"><path d="${SHIELD_D}" /></clipPath>
                <linearGradient id="${uid}-bg" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stop-color="${skin.c1}" />
                  <stop offset="35%" stop-color="${skin.c2}" />
                  <stop offset="72%" stop-color="${skin.c3}" />
                  <stop offset="100%" stop-color="${skin.c4}" />
                </linearGradient>
              </defs>
              <path d="${SHIELD_D}" fill="url(#${uid}-bg)" />
              ${avatarLayer}
              <path d="${SHIELD_D}" fill="none" stroke="${skin.stroke}" stroke-width="5" />
              <path d="${SHIELD_INNER_D}" fill="none" stroke="${skin.accent}" stroke-width="1.6" opacity="0.72" />
            </svg>
          </div>

          <div class="nba-side-metrics">
            <div class="nba-metric-tile">
              <div class="nba-metric-head"><span>CPU</span><b>${cpu.toFixed(0)}%</b></div>
              <div class="r-bar"><i style="width:${Math.min(100, cpu)}%;background:${barColor(cpu)}"></i></div>
            </div>
            <div class="nba-metric-tile">
              <div class="nba-metric-head"><span>内存</span><b>${mem.pct.toFixed(0)}%</b></div>
              <div class="r-bar"><i style="width:${Math.min(100, mem.pct)}%;background:${barColor(mem.pct)}"></i></div>
            </div>
            <div class="nba-metric-tile">
              <div class="nba-metric-head"><span>存储</span><b>${disk.pct.toFixed(0)}%</b></div>
              <div class="r-bar"><i style="width:${Math.min(100, disk.pct)}%;background:${barColor(disk.pct)}"></i></div>
            </div>
            <div class="nba-metric-tile">
              <div class="nba-metric-head"><span>负载</span><b>${load1.toFixed(2)}</b></div>
              <div class="r-bar"><i style="width:${Math.min(100, load1 * 25)}%;background:#0ea5e9"></i></div>
            </div>
            <div class="nba-mini-tags">
              <span>${esc(regionCode)}</span>
              <span style="color:#0284c7;">${archShort}</span>
              <span style="color:#d97706;">${osShort}</span>
            </div>
          </div>
        </div>

        <div class="net-row">
          <div class="net-speeds">
            <span class="up">↑ ${fmtSpeed(live?.network?.up ?? 0)}</span>
            <span class="down">↓ ${fmtSpeed(live?.network?.down ?? 0)}</span>
          </div>
          <div class="conn">TCP <b>${tcp}</b>/UDP <b>${udp}</b></div>
        </div>

        <div class="traf-box">
          <div class="traf-top">
            <span>流量 <b>${traf.limit > 0 ? traf.pct.toFixed(1) + "%" : "∞"}</b></span>
            <span title="${esc(`${fmtBytes(traf.used)}${traf.limit > 0 ? "/" + fmtBytes(traf.limit) : ""}`)}">${fmtBytes(traf.used)}${traf.limit > 0 ? "/" + fmtBytes(traf.limit) : ""}</span>
          </div>
          <div class="traf-blocks">${trafBlocks}</div>
        </div>

        <div class="ping-list">${pingHtml}</div>

        <div class="nc-foot">
          <span>${fmtBytes(n.mem_total)} · ${fmtBytes(n.disk_total)}</span>
          <span class="${isUrgent ? "due-urgent-text" : ""}"><b>${esc(dueText)}</b> · ${priceText}</span>
        </div>
      </article>
    `;
  }).join("");
}

async function promptNodeAvatar(uuid) {
  if (!(await ensureAvatarUnlocked())) return;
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
  if (!state.detail.uuid) renderSquad();

  try {
    await commitAvatarsToKomariTheme();
    setWsStatus("on", `已同步 ${node.name} 球星照到 Komari 主题设置`);
  } catch (err) {
    setWsStatus("off", `主题设置同步失败: ${err.message || err}`);
    window.alert(`本地已预览，但后台同步失败：${err.message || err}`);
  }
}

function syncAvatarControlsUi() {
  const unlocked = isAvatarUnlocked();
  const lockBtn = document.getElementById("btn-avatar-lock");
  const ioBtn = document.getElementById("btn-avatar-io");
  if (lockBtn) lockBtn.textContent = unlocked ? "锁定改照" : "解锁改照";
  if (ioBtn) ioBtn.style.display = unlocked ? "" : "none";
}

function ensureAvatarBackupButton() {
  const actions = document.querySelector(".topbar .actions");
  if (!actions) return;

  if (!document.getElementById("btn-avatar-lock")) {
    const lockBtn = document.createElement("button");
    lockBtn.className = "btn";
    lockBtn.type = "button";
    lockBtn.id = "btn-avatar-lock";
    lockBtn.onclick = async () => {
      if (isAvatarUnlocked()) {
        setAvatarUnlocked(false);
        syncAvatarControlsUi();
        if (!state.detail.uuid) renderSquad();
        setWsStatus("on", "已锁定球星照编辑入口");
        return;
      }
      await ensureAvatarUnlocked();
    };
    actions.insertBefore(lockBtn, actions.firstChild);
  }

  if (!document.getElementById("btn-avatar-io")) {
    const btn = document.createElement("button");
    btn.className = "btn";
    btn.type = "button";
    btn.id = "btn-avatar-io";
    btn.textContent = "卡面备份";
    btn.onclick = async () => {
      if (!(await ensureAvatarUnlocked())) return;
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
        if (!state.detail.uuid) renderSquad();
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
    actions.insertBefore(btn, document.getElementById("btn-avatar-lock").nextSibling);
  }

  syncAvatarControlsUi();
}

/* ===== 整页详情视图 ===== */
function ensureDetailPageEl() {
  let page = document.getElementById("nba-detail-page");
  if (page) return page;
  page = document.createElement("section");
  page.id = "nba-detail-page";
  document.body.appendChild(page);
  return page;
}

function backToHome(pushHash = true) {
  state.detail.uuid = null;
  document.body.classList.remove("nba-detail-mode");
  const page = document.getElementById("nba-detail-page");
  if (page) page.classList.remove("active");
  renderExpiryBanner();
  renderTabs();
  renderSquad();
  if (pushHash && window.location.hash.startsWith("#/node/")) {
    window.history.pushState(null, "", "#/");
  }
}

async function openNodeDetailPage(uuid, { pushHash = true } = {}) {
  const node = state.nodes.find((n) => n.uuid === uuid);
  if (!node) return;
  state.detail.uuid = uuid;
  if (pushHash) {
    const targetHash = `#/node/${encodeURIComponent(uuid)}`;
    if (window.location.hash !== targetHash) window.history.pushState(null, "", targetHash);
  }
  document.body.classList.add("nba-detail-mode");
  const page = ensureDetailPageEl();
  page.classList.add("active");
  window.scrollTo({ top: 0, behavior: "instant" });
  renderDetailPage();
  await loadDetailRecords(uuid, state.detail.hours);
}

async function loadDetailRecords(uuid, hours) {
  state.detail.loading = true;
  try {
    const [loadData, pingData] = await Promise.all([
      fetchLoadRecords(uuid, hours),
      fetchPingRecords(uuid, hours),
    ]);
    if (state.detail.uuid !== uuid || state.detail.hours !== hours) return;
    state.detail.loadData = loadData;
    state.detail.pingData = pingData;
    if (pingData.tasks.length) state.pingPreview[uuid] = summarizePing(pingData);
  } catch {
  } finally {
    if (state.detail.uuid === uuid) {
      state.detail.loading = false;
      renderDetailPage();
    }
  }
}

function updateDetailHeaderOnly() {
  const uuid = state.detail.uuid;
  if (!uuid) return;
  const live = state.liveMap[uuid];
  const badge = document.getElementById("dp-online-badge");
  if (badge) {
    badge.className = `dp-badge ${live ? "" : "off"}`;
    badge.textContent = live ? "在线首发" : "离线替补";
  }
}

function drawInteractiveLineChart(wrapEl, { times, series, unit = "", yMin = 0, yMax = null, formatVal = null }) {
  if (!wrapEl) return;
  wrapEl.innerHTML = `<canvas></canvas><div class="dp-tooltip"></div>`;
  const canvas = wrapEl.querySelector("canvas");
  const tooltip = wrapEl.querySelector(".dp-tooltip");
  const ctx = canvas.getContext("2d");

  const rect = wrapEl.getBoundingClientRect();
  const width = Math.max(260, Math.floor(rect.width || 600));
  const height = Math.max(220, Math.floor(rect.height || 320));
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const styles = getComputedStyle(document.body);
  const textColor = styles.getPropertyValue("--nba-muted").trim() || "#94a3b8";
  const gridColor = styles.getPropertyValue("--nba-grid").trim() || "rgba(148,163,184,0.14)";
  const crosshairColor = styles.getPropertyValue("--nba-crosshair").trim() || "rgba(253,224,71,0.78)";
  const pad = { top: 18, right: 16, bottom: 28, left: 56 };
  const plotW = Math.max(10, width - pad.left - pad.right);
  const plotH = Math.max(10, height - pad.top - pad.bottom);

  const allVals = [];
  for (const s of series) {
    for (const v of s.values) {
      if (v !== null && v !== undefined && Number.isFinite(v)) allVals.push(v);
    }
  }
  const hasData = times.length > 0 && allVals.length > 0;
  let minV = yMin !== null ? yMin : (hasData ? Math.min(...allVals) : 0);
  let maxV = yMax !== null ? yMax : (hasData ? Math.max(...allVals) * 1.15 : 100);
  if (maxV <= minV) maxV = minV + 10;

  const fmt = formatVal || ((v) => `${Number(v).toFixed(unit === "%" ? 2 : 1)}${unit ? " " + unit : ""}`);
  const xOf = (i) => (times.length <= 1 ? pad.left + plotW / 2 : pad.left + (i / (times.length - 1)) * plotW);
  const yOf = (v) => pad.top + plotH - ((v - minV) / (maxV - minV)) * plotH;

  function renderFrame(hoverIdx = -1) {
    ctx.clearRect(0, 0, width, height);
    ctx.font = "11px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    const yTicks = 4;
    for (let i = 0; i <= yTicks; i++) {
      const ratio = i / yTicks;
      const val = minV + (maxV - minV) * (1 - ratio);
      const y = pad.top + plotH * ratio;
      ctx.strokeStyle = gridColor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(pad.left + plotW, y);
      ctx.stroke();
      ctx.fillStyle = textColor;
      ctx.fillText(fmt(val).replace(/\s+/g, ""), pad.left - 6, y);
    }

    if (!hasData) {
      ctx.fillStyle = textColor;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "13px system-ui, sans-serif";
      ctx.fillText("当前时段暂无采样数据", pad.left + plotW / 2, pad.top + plotH / 2);
      return;
    }

    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    const maxLabels = Math.min(6, times.length);
    for (let k = 0; k < maxLabels; k++) {
      const idx = maxLabels === 1 ? 0 : Math.round((k / (maxLabels - 1)) * (times.length - 1));
      ctx.fillStyle = textColor;
      ctx.fillText(fmtAxisTime(times[idx]), xOf(idx), pad.top + plotH + 8);
    }

    for (const s of series) {
      ctx.beginPath();
      let started = false;
      const pts = [];
      for (let i = 0; i < times.length; i++) {
        const v = s.values[i];
        if (v === null || v === undefined || !Number.isFinite(v)) { started = false; continue; }
        const x = xOf(i);
        const y = yOf(Math.max(minV, Math.min(maxV, v)));
        pts.push({ x, y });
        if (!started) { ctx.moveTo(x, y); started = true; } else { ctx.lineTo(x, y); }
      }
      ctx.strokeStyle = s.color;
      ctx.lineWidth = 2;
      ctx.stroke();

      if (series.length === 1 && pts.length > 1) {
        ctx.lineTo(pts[pts.length - 1].x, pad.top + plotH);
        ctx.lineTo(pts[0].x, pad.top + plotH);
        ctx.closePath();
        ctx.fillStyle = s.fill || `${s.color}24`;
        ctx.fill();
      }
    }

    if (hoverIdx >= 0 && hoverIdx < times.length) {
      const hx = xOf(hoverIdx);
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = crosshairColor;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(hx, pad.top);
      ctx.lineTo(hx, pad.top + plotH);
      ctx.stroke();
      ctx.restore();

      for (const s of series) {
        const v = s.values[hoverIdx];
        if (v === null || v === undefined || !Number.isFinite(v)) continue;
        const hy = yOf(Math.max(minV, Math.min(maxV, v)));
        ctx.beginPath();
        ctx.arc(hx, hy, 4, 0, Math.PI * 2);
        ctx.fillStyle = s.color;
        ctx.fill();
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
  }

  renderFrame(-1);
  if (!hasData) return;

  canvas.onmousemove = (e) => {
    const cRect = canvas.getBoundingClientRect();
    const mx = e.clientX - cRect.left;
    const ratio = Math.max(0, Math.min(1, (mx - pad.left) / plotW));
    const idx = Math.round(ratio * (times.length - 1));
    renderFrame(idx);

    const rows = series.map((s) => {
      const v = s.values[idx];
      const text = v === null || v === undefined || !Number.isFinite(v) ? "--" : fmt(v);
      return `<div class="dp-tooltip-row"><span><i class="dp-tooltip-dot" style="background:${s.color}"></i>${esc(s.name)}</span><b>${esc(text)}</b></div>`;
    }).join("");

    tooltip.innerHTML = `<div class="dp-tooltip-time">${esc(fmtFullTime(times[idx]))}</div>${rows}`;
    tooltip.style.display = "block";
    const hx = xOf(idx);
    const left = hx + 14 + 190 > width ? Math.max(6, hx - 190) : hx + 14;
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${pad.top + 6}px`;
  };

  canvas.onmouseleave = () => {
    renderFrame(-1);
    tooltip.style.display = "none";
  };
}

function buildAlignedPingSeries(pingData, hours) {
  const tasks = (pingData?.tasks || []).slice(0, 6);
  const records = pingData?.records || [];
  if (!tasks.length || !records.length) return { times: [], rttSeries: [], lossSeries: [], stats: [] };

  const bucketSec = hours <= 1 ? 60 : hours <= 4 ? 120 : hours <= 12 ? 300 : 600;
  const bucketMs = bucketSec * 1000;
  const bucketSet = new Set();
  const taskBuckets = new Map();
  for (const t of tasks) taskBuckets.set(t.id, new Map());

  for (const r of records) {
    const map = taskBuckets.get(r.task_id);
    if (!map) continue;
    const ep = toEpoch(r.time || r.ts);
    if (!ep) continue;
    const b = Math.floor(ep / bucketMs) * bucketMs;
    bucketSet.add(b);
    if (!map.has(b)) map.set(b, { sum: 0, ok: 0, fail: 0 });
    const cell = map.get(b);
    const val = Number(r.value);
    if (val >= 0 && Number.isFinite(val)) { cell.sum += val; cell.ok += 1; }
    else { cell.fail += 1; }
  }

  const times = Array.from(bucketSet).sort((a, b) => a - b);
  const rttSeries = [], lossSeries = [], stats = [];

  tasks.forEach((t, idx) => {
    const color = COLORS[idx % COLORS.length];
    const map = taskBuckets.get(t.id);
    let totalSum = 0, totalOk = 0, totalFail = 0;

    const rttValues = times.map((b) => {
      const c = map.get(b);
      if (!c) return null;
      totalSum += c.sum; totalOk += c.ok; totalFail += c.fail;
      return c.ok > 0 ? Number((c.sum / c.ok).toFixed(2)) : null;
    });
    const lossValues = times.map((b) => {
      const c = map.get(b);
      if (!c) return null;
      const total = c.ok + c.fail;
      return total > 0 ? Number(((c.fail / total) * 100).toFixed(2)) : null;
    });
    const total = totalOk + totalFail;
    stats.push({
      id: t.id, name: t.name, color,
      avgRtt: totalOk > 0 ? totalSum / totalOk : null,
      lossPct: total > 0 ? (totalFail / total) * 100 : 0,
      ok: totalOk, fail: totalFail,
    });
    rttSeries.push({ name: t.name, color, values: rttValues });
    lossSeries.push({ name: t.name, color, values: lossValues });
  });

  return { times, rttSeries, lossSeries, stats };
}

function buildLoadSeries(loadData, node) {
  const records = (loadData?.records || [])
    .slice()
    .sort((a, b) => (toEpoch(a.time || a.ts) || 0) - (toEpoch(b.time || b.ts) || 0));
  const times = records.map((r) => toEpoch(r.time || r.ts)).filter(Boolean);
  const memTotal = Number(node.mem_total) || 0;
  const diskTotal = Number(node.disk_total) || 0;

  const toPct = (usedRaw, totalRaw, fallbackTotal) => {
    const used = Number(usedRaw);
    if (!Number.isFinite(used) || used < 0) return null;
    const total = Number(totalRaw) > 0 ? Number(totalRaw) : fallbackTotal;
    if (total <= 0) return used <= 100 ? used : null;
    const pct = (used / total) * 100;
    if (!Number.isFinite(pct) || pct > 150) return null;
    return Math.max(0, Math.min(100, pct));
  };

  return {
    times,
    cpu: records.map((r) => {
      const v = Number(r?.cpu ?? r?.cpu_usage);
      return Number.isFinite(v) && v >= 0 && v <= 100 ? v : null;
    }),
    ramPct: records.map((r) => toPct(r?.ram ?? r?.ram_used, r?.ram_total, memTotal)),
    diskPct: records.map((r) => toPct(r?.disk ?? r?.disk_used, r?.disk_total, diskTotal)),
    load1: records.map((r) => {
      const v = Number(r?.load ?? r?.load1);
      return Number.isFinite(v) && v >= 0 ? v : null;
    }),
    netUp: records.map((r) => {
      const v = Number(r?.net_out ?? r?.up);
      return Number.isFinite(v) && v >= 0 ? v : null;
    }),
    netDown: records.map((r) => {
      const v = Number(r?.net_in ?? r?.down);
      return Number.isFinite(v) && v >= 0 ? v : null;
    }),
    trafUp: records.map((r) => {
      const v = Number(r?.net_total_up ?? r?.totalUp);
      return Number.isFinite(v) && v >= 0 ? v : null;
    }),
    trafDown: records.map((r) => {
      const v = Number(r?.net_total_down ?? r?.totalDown);
      return Number.isFinite(v) && v >= 0 ? v : null;
    }),
  };
}

function renderSideColumn(node, live, mem, disk, traf) {
  const days = getRemainDays(node.expired_at);
  const isUrgent = days !== null && days <= 10;
  const dueText = days === null ? "长期有效" : days <= 0 ? `已过期 ${Math.abs(days)} 天` : `剩 ${days} 天`;
  const priceText = node.price ? `${esc(node.currency || "¥")}${node.price} / ${fmtCycle(node.billing_cycle)}` : "未设价格";
  const ringDeg = Math.round(Math.min(100, Math.max(0, traf.pct)) * 3.6);

  return `
    <div class="dp-panel">
      <div class="dp-panel-head"><h3 class="dp-panel-title">流量与续费</h3></div>
      <div style="display:flex;align-items:center;gap:14px;margin-bottom:12px;">
        <div class="dp-ring" style="background:conic-gradient(#f59e0b ${ringDeg}deg, var(--nba-border) 0deg);">
          <div class="dp-ring-hole">
            <b style="font-size:12px;">${traf.limit > 0 ? traf.pct.toFixed(1) + "%" : "∞"}</b>
            <span style="font-size:9px;color:var(--nba-muted);">已用</span>
          </div>
        </div>
        <div style="font-size:12px;line-height:1.8;min-width:0;">
          <div>已用：<b>${fmtBytes(traf.used)}</b></div>
          <div>总计：<b>${traf.limit > 0 ? fmtBytes(traf.limit) : "不限"}</b></div>
          <div>剩余：<b>${traf.limit > 0 ? fmtBytes(Math.max(0, traf.limit - traf.used)) : "∞"}</b></div>
        </div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:11.5px;">
        <div class="dp-subbox ${isUrgent ? "urgent" : ""}">到期：<b>${esc(dueText)}</b></div>
        <div class="dp-subbox">费用：<b>${priceText}</b></div>
      </div>
    </div>

    <div class="dp-panel">
      <div class="dp-panel-head"><h3 class="dp-panel-title">系统与服务</h3></div>
      <div class="dp-kv">
        <div class="k">操作系统</div><div class="v">${esc(node.os || "--")}</div>
        <div class="k">系统架构</div><div class="v">${esc(node.arch || "--")}</div>
        <div class="k">虚拟化</div><div class="v">${esc(node.virtualization || "--")}</div>
        <div class="k">内核版本</div><div class="v">${esc(node.kernel_version || "--")}</div>
        <div class="k">CPU 型号</div><div class="v">${esc(node.cpu_name || "--")}</div>
        <div class="k">硬件配置</div><div class="v">${node.cpu_cores || 0} vCPU · ${fmtBytes(mem.total)} 内存 · ${fmtBytes(disk.total)} 存储</div>
        <div class="k">运行时间</div><div class="v">${live ? fmtUptime(live.uptime) : "离线"}</div>
      </div>
    </div>
  `;
}

function renderDetailPage() {
  const uuid = state.detail.uuid;
  if (!uuid) return;
  const node = state.nodes.find((n) => n.uuid === uuid);
  if (!node) return;
  const page = ensureDetailPageEl();
  const live = state.liveMap[uuid];
  const online = Boolean(live);
  const cpu = getCpuPct(live);
  const mem = getMemInfo(node, live);
  const disk = getDiskInfo(node, live);
  const traf = getTrafficInfo(node, live);
  const tcp = Number(live?.connections?.tcp ?? 0);
  const udp = Number(live?.connections?.udp ?? 0);

  const aligned = buildAlignedPingSeries(state.detail.pingData, state.detail.hours);
  const avgAllRtt = aligned.stats.filter((s) => s.avgRtt !== null);
  const overallRtt = avgAllRtt.length ? (avgAllRtt.reduce((a, b) => a + b.avgRtt, 0) / avgAllRtt.length).toFixed(2) + " ms" : "--";
  const overallLoss = aligned.stats.length ? (aligned.stats.reduce((a, b) => a + b.lossPct, 0) / aligned.stats.length).toFixed(2) + "%" : "--";
  const maxLoss = aligned.stats.length ? Math.max(...aligned.stats.map((s) => s.lossPct)).toFixed(2) + "%" : "--";

  const hoursHtml = [1, 4, 12, 24]
    .map((h) => `<button type="button" class="dp-chip ${state.detail.hours === h ? "active" : ""}" data-dp-hour="${h}">${h}小时</button>`)
    .join("");

  let mainHtml = "";
  if (state.detail.tab === "load") {
    const metrics = [
      { id: "cpu", label: "CPU" },
      { id: "ram", label: "内存" },
      { id: "disk", label: "磁盘" },
      { id: "load", label: "负载" },
      { id: "net", label: "网络速率" },
    ];
    mainHtml = `
      <div class="dp-kpi-row">
        <div class="dp-kpi"><span class="k-label">CPU 使用率</span><span class="k-val">${cpu.toFixed(2)}%</span><span class="k-sub">${node.cpu_cores || 0} vCPU</span></div>
        <div class="dp-kpi"><span class="k-label">内存使用</span><span class="k-val">${fmtBytes(mem.used)}</span><span class="k-sub">共 ${fmtBytes(mem.total)}</span></div>
        <div class="dp-kpi"><span class="k-label">磁盘使用</span><span class="k-val">${fmtBytes(disk.used)}</span><span class="k-sub">共 ${fmtBytes(disk.total)}</span></div>
        <div class="dp-kpi"><span class="k-label">平均 RTT</span><span class="k-val">${overallRtt}</span><span class="k-sub">丢包 ${overallLoss}</span></div>
        <div class="dp-kpi"><span class="k-label">运行时长</span><span class="k-val">${online ? fmtUptime(live.uptime) : "离线"}</span><span class="k-sub">TCP ${tcp} / UDP ${udp}</span></div>
      </div>

      <div class="dp-layout">
        <div class="dp-main">
          <div class="dp-panel">
            <div class="dp-panel-head">
              <h3 class="dp-panel-title">性能趋势</h3>
              <div class="dp-metrics">
                ${metrics.map((m) => `<button type="button" class="dp-chip ${state.detail.loadMetric === m.id ? "active" : ""}" data-dp-metric="${m.id}">${m.label}</button>`).join("")}
              </div>
            </div>
            <div class="dp-chart-wrap" id="dp-chart-load-main"></div>
            <div class="dp-legend" id="dp-legend-load-main"></div>
          </div>
        </div>
        <div class="dp-side">${renderSideColumn(node, live, mem, disk, traf)}</div>
      </div>
    `;
  } else if (state.detail.tab === "ping") {
    mainHtml = `
      <div class="dp-kpi-row">
        <div class="dp-kpi"><span class="k-label">监控任务</span><span class="k-val">${aligned.stats.length}</span><span class="k-sub">${state.detail.hours}小时窗口</span></div>
        <div class="dp-kpi"><span class="k-label">平均 RTT</span><span class="k-val">${overallRtt}</span><span class="k-sub">同桶对齐均值</span></div>
        <div class="dp-kpi"><span class="k-label">平均丢包</span><span class="k-val">${overallLoss}</span><span class="k-sub">全线路平均</span></div>
        <div class="dp-kpi"><span class="k-label">最高丢包</span><span class="k-val" style="color:${parseFloat(maxLoss) > 1 ? "#f59e0b" : "#10b981"}">${maxLoss}</span><span class="k-sub">单线路峰值</span></div>
      </div>

      <div class="dp-layout">
        <div class="dp-main">
          <div class="dp-panel">
            <div class="dp-panel-head"><h3 class="dp-panel-title">三网 RTT 延迟趋势（悬停查看各时间点精确值）</h3></div>
            <div class="dp-chart-wrap" id="dp-chart-ping-rtt"></div>
            <div class="dp-legend">
              ${aligned.stats.map((s) => `<span class="dp-legend-item"><i class="dp-tooltip-dot" style="background:${s.color}"></i>${esc(s.name)}（均 ${s.avgRtt !== null ? s.avgRtt.toFixed(2) + " ms" : "--"}）</span>`).join("")}
            </div>
          </div>

          <div class="dp-panel">
            <div class="dp-panel-head"><h3 class="dp-panel-title">三网丢包率趋势（%）</h3></div>
            <div class="dp-chart-wrap sm" id="dp-chart-ping-loss"></div>
            <div class="dp-legend">
              ${aligned.stats.map((s) => `<span class="dp-legend-item"><i class="dp-tooltip-dot" style="background:${s.color}"></i>${esc(s.name)}（丢包 ${s.lossPct.toFixed(2)}%）</span>`).join("")}
            </div>
          </div>
        </div>

        <div class="dp-side">
          <div class="dp-panel">
            <div class="dp-panel-head"><h3 class="dp-panel-title">线路检测明细</h3></div>
            <table class="dp-ping-table">
              <thead><tr><th>线路</th><th>均值</th><th>丢包</th><th>样本</th></tr></thead>
              <tbody>
                ${
                  aligned.stats.length
                    ? aligned.stats.map((s) => `
                      <tr>
                        <td><i class="dp-tooltip-dot" style="background:${s.color}"></i>${esc(s.name)}</td>
                        <td><b>${s.avgRtt !== null ? s.avgRtt.toFixed(1) + " ms" : "--"}</b></td>
                        <td style="color:${s.lossPct >= 5 ? "#ef4444" : s.lossPct > 0 ? "#f59e0b" : "#10b981"}">${s.lossPct.toFixed(2)}%</td>
                        <td>${s.ok + s.fail}</td>
                      </tr>
                    `).join("")
                    : `<tr><td colspan="4" style="color:var(--nba-muted);">暂无 Ping 任务</td></tr>`
                }
              </tbody>
            </table>
          </div>
          ${renderSideColumn(node, live, mem, disk, traf)}
        </div>
      </div>
    `;
  } else {
    mainHtml = `
      <div class="dp-kpi-row">
        <div class="dp-kpi"><span class="k-label">累计上行</span><span class="k-val">${fmtBytes(traf.up)}</span><span class="k-sub">当前周期</span></div>
        <div class="dp-kpi"><span class="k-label">累计下行</span><span class="k-val">${fmtBytes(traf.down)}</span><span class="k-sub">当前周期</span></div>
        <div class="dp-kpi"><span class="k-label">合计已用</span><span class="k-val">${fmtBytes(traf.used)}</span><span class="k-sub">${traf.limit > 0 ? "配额 " + fmtBytes(traf.limit) : "不限流量"}</span></div>
        <div class="dp-kpi"><span class="k-label">实时速率</span><span class="k-val">${fmtSpeed((live?.network?.up ?? 0) + (live?.network?.down ?? 0))}</span><span class="k-sub">↑${fmtSpeed(live?.network?.up ?? 0)} ↓${fmtSpeed(live?.network?.down ?? 0)}</span></div>
      </div>

      <div class="dp-layout">
        <div class="dp-main">
          <div class="dp-panel">
            <div class="dp-panel-head"><h3 class="dp-panel-title">累计流量趋势（${state.detail.hours}小时）</h3></div>
            <div class="dp-chart-wrap" id="dp-chart-traffic"></div>
            <div class="dp-legend">
              <span class="dp-legend-item"><i class="dp-tooltip-dot" style="background:#38bdf8"></i>下行累计</span>
              <span class="dp-legend-item"><i class="dp-tooltip-dot" style="background:#22c55e"></i>上行累计</span>
            </div>
          </div>
        </div>
        <div class="dp-side">${renderSideColumn(node, live, mem, disk, traf)}</div>
      </div>
    `;
  }

  page.innerHTML = `
    <div class="dp-head">
      <div class="dp-head-left">
        <div class="dp-title-row">
          <button type="button" class="dp-chip" id="dp-back-btn">← 返回球员列表</button>
          <h2 class="dp-title">${esc(node.name)}</h2>
          <span id="dp-online-badge" class="dp-badge ${online ? "" : "off"}">${online ? "在线首发" : "离线替补"}</span>
        </div>
        <div class="dp-meta">
          <span>${esc(fmtRegionLabel(node.region))}</span>
          <span>${node.cpu_cores || 0} vCPU</span>
          <span>${fmtBytes(mem.total)} 内存</span>
          <span>${esc(node.os || "--")}</span>
          <span>${esc(node.virtualization || "--")}</span>
        </div>
      </div>
      <div style="font-size:12px;color:var(--nba-muted);">${state.detail.loading ? "正在加载采样..." : `采样窗口：${state.detail.hours} 小时`}</div>
    </div>

    <div class="dp-toolbar">
      <div class="dp-tabs">
        <button type="button" class="dp-chip ${state.detail.tab === "load" ? "active" : ""}" data-dp-tab="load">负载</button>
        <button type="button" class="dp-chip ${state.detail.tab === "ping" ? "active" : ""}" data-dp-tab="ping">Ping</button>
        <button type="button" class="dp-chip ${state.detail.tab === "traffic" ? "active" : ""}" data-dp-tab="traffic">流量</button>
      </div>
      <div class="dp-hours">${hoursHtml}</div>
    </div>

    ${mainHtml}
  `;

  if (state.detail.tab === "load") {
    const ld = buildLoadSeries(state.detail.loadData, node);
    const wrap = document.getElementById("dp-chart-load-main");
    const legend = document.getElementById("dp-legend-load-main");
    let series = [], unit = "%", yMax = null, formatVal = null;
    if (state.detail.loadMetric === "cpu") {
      series = [{ name: "CPU 使用率", color: "#eab308", values: ld.cpu }];
      yMax = 100;
    } else if (state.detail.loadMetric === "ram") {
      series = [{ name: "内存使用率", color: "#a855f7", values: ld.ramPct }];
      yMax = 100;
    } else if (state.detail.loadMetric === "disk") {
      series = [{ name: "磁盘使用率", color: "#22c55e", values: ld.diskPct }];
      yMax = 100;
    } else if (state.detail.loadMetric === "load") {
      series = [{ name: "系统负载 (1m)", color: "#38bdf8", values: ld.load1 }];
      unit = ""; formatVal = (v) => Number(v).toFixed(2);
    } else {
      series = [
        { name: "上行速率", color: "#22c55e", values: ld.netUp },
        { name: "下行速率", color: "#38bdf8", values: ld.netDown },
      ];
      unit = ""; formatVal = (v) => fmtSpeed(v);
    }
    drawInteractiveLineChart(wrap, { times: ld.times, series, unit, yMin: 0, yMax, formatVal });
    if (legend) {
      legend.innerHTML = series.map((s) => `<span class="dp-legend-item"><i class="dp-tooltip-dot" style="background:${s.color}"></i>${esc(s.name)}</span>`).join("");
    }
  } else if (state.detail.tab === "ping") {
    drawInteractiveLineChart(document.getElementById("dp-chart-ping-rtt"), {
      times: aligned.times, series: aligned.rttSeries, unit: "ms", yMin: 0, formatVal: (v) => `${Number(v).toFixed(2)} ms`,
    });
    drawInteractiveLineChart(document.getElementById("dp-chart-ping-loss"), {
      times: aligned.times, series: aligned.lossSeries, unit: "%", yMin: 0, yMax: 100, formatVal: (v) => `${Number(v).toFixed(2)}%`,
    });
  } else {
    const ld = buildLoadSeries(state.detail.loadData, node);
    drawInteractiveLineChart(document.getElementById("dp-chart-traffic"), {
      times: ld.times,
      series: [
        { name: "下行累计", color: "#38bdf8", values: ld.trafDown },
        { name: "上行累计", color: "#22c55e", values: ld.trafUp },
      ],
      unit: "", yMin: 0, formatVal: (v) => fmtBytes(v),
    });
  }

  document.getElementById("dp-back-btn")?.addEventListener("click", () => backToHome(true));
  page.querySelectorAll("[data-dp-tab]").forEach((btn) => {
    btn.addEventListener("click", () => { state.detail.tab = btn.getAttribute("data-dp-tab"); renderDetailPage(); });
  });
  page.querySelectorAll("[data-dp-metric]").forEach((btn) => {
    btn.addEventListener("click", () => { state.detail.loadMetric = btn.getAttribute("data-dp-metric"); renderDetailPage(); });
  });
  page.querySelectorAll("[data-dp-hour]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const h = Number(btn.getAttribute("data-dp-hour")) || 4;
      if (state.detail.hours === h) return;
      state.detail.hours = h;
      renderDetailPage();
      await loadDetailRecords(state.detail.uuid, h);
    });
  });
}

function syncRouteFromHash() {
  const m = window.location.hash.match(/^#\/node\/([^/?#]+)/);
  if (m) {
    const uuid = decodeURIComponent(m[1]);
    if (state.nodes.some((n) => n.uuid === uuid)) {
      openNodeDetailPage(uuid, { pushHash: false });
      return;
    }
  }
  if (state.detail.uuid) backToHome(false);
}

function handleSearchInput(val) {
  state.search = String(val ?? "");
  const searchInput = document.getElementById("search-input");
  const legacyInput = document.getElementById("filter-search");
  if (searchInput && searchInput.value !== state.search) searchInput.value = state.search;
  if (legacyInput && legacyInput.value !== state.search) legacyInput.value = state.search;
  if (!state.detail.uuid) renderSquad();
}

function bindEvents() {
  document.getElementById("btn-theme")?.addEventListener("click", () => {
    state.theme = state.theme === "light" ? "dark" : "light";
    applyTheme();
  });

  document.getElementById("btn-refresh")?.addEventListener("click", async () => {
    try {
      state.nodes = await fetchNodes();
      state.nodesError = "";
    } catch (e) {
      state.nodesError = e.message || String(e);
    }
    await syncRemoteAvatars({ rerender: false });
    renderTabs();
    renderExpiryBanner();
    if (state.detail.uuid) await loadDetailRecords(state.detail.uuid, state.detail.hours);
    else {
      renderSquad();
      await refreshAllCardPings();
    }
  });

  document.addEventListener("change", (e) => {
    const target = e.target;
    if (!(target instanceof HTMLElement)) return;
    if (target.id === "nba-region-select") {
      state.region = target.value || "ALL";
      renderSquad();
    } else if (target.id === "sort-select" || target.id === "filter-sort") {
      state.sort = target.value || "due";
      const other = target.id === "sort-select" ? document.getElementById("filter-sort") : document.getElementById("sort-select");
      if (other && other.value !== state.sort) other.value = state.sort;
      renderSquad();
    } else if (target.id === "filter-status") {
      state.status = target.value || "all";
      renderSquad();
    }
  });

  document.addEventListener("input", (e) => {
    const target = e.target;
    if (!(target instanceof HTMLInputElement)) return;
    if (
      target.id === "search-input" ||
      target.id === "filter-search" ||
      target.type === "search" ||
      /搜索/.test(target.placeholder || "")
    ) {
      handleSearchInput(target.value);
    }
  }, true);

  document.addEventListener("click", (e) => {
    const statusBtn = e.target.closest("[data-status]");
    if (!statusBtn || statusBtn.closest("#nba-detail-page") || statusBtn.closest("#detail-view")) return;
    state.status = statusBtn.getAttribute("data-status") || "all";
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
    if (uuid) openNodeDetailPage(uuid, { pushHash: true });
  });

  window.addEventListener("popstate", syncRouteFromHash);
  window.addEventListener("resize", () => { if (state.detail.uuid) renderDetailPage(); });
}

async function boot() {
  injectStyles();
  applyNbaBranding();
  applyTheme();
  ensureUnifiedToolbar();
  ensureAvatarBackupButton();
  bindEvents();

  try {
    state.nodes = await fetchNodes();
    state.nodesError = "";
  } catch (e) {
    state.nodes = [];
    state.nodesError = e.message || String(e);
    setWsStatus("off", `加载节点失败: ${state.nodesError}`);
  }

  try { await syncRemoteAvatars(); } catch {}
  try { renderTabs(); } catch {}
  try { renderExpiryBanner(); } catch {}
  renderSquad();
  try { syncRouteFromHash(); } catch {}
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
