const API_BASE = ""; // 同源留空；本地调试可填 "https://你的komari域名"
const STORAGE_KEY = "komari_football_prefs_v1";

const SKINS = [
  { id: "skin-gold", name: "金卡" },
  { id: "skin-toty", name: "年度最佳" },
  { id: "skin-neon", name: "幻彩霓虹" },
  { id: "skin-emerald", name: "翡翠绿茵" },
  { id: "skin-obsidian", name: "黑曜典藏" },
];

const state = {
  nodes: [],
  region: "ALL",
  status: "all",
  search: "",
  sort: "ovr",
  prefs: loadPrefs(),
};

function loadPrefs() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
  } catch {
    return {};
  }
}

function savePrefs() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state.prefs));
}

function esc(v) {
  return String(v ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

function fmtBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n <= 0) return "0 B";
  const k = 1000;
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(units.length - 1, Math.floor(Math.log(n) / Math.log(k)));
  return (n / Math.pow(k, i)).toFixed(2) + " " + units[i];
}

function getNodeId(n, idx) {
  return String(n.uuid ?? n.id ?? n.name ?? idx);
}

function isNodeOnline(n) {
  if (typeof n.online === "boolean") return n.online;
  if (typeof n.is_online === "boolean") return n.is_online;
  if (n.status === "online" || n.status === "up") return true;
  if (n.status === "offline" || n.status === "down") return false;
  const ts = n.updated_at || n.last_active || n.timestamp;
  if (ts) {
    const t = typeof ts === "number" ? (ts > 1e12 ? ts : ts * 1000) : Date.parse(ts);
    if (!Number.isNaN(t)) return Date.now() - t < 180000;
  }
  return false;
}

function calcOvr(n) {
  const cores = Number(n.cpu_cores) || 1;
  const memGb = (Number(n.mem_total) || 0) / 1e9;
  const raw = 66 + Math.min(18, cores * 2.5) + Math.min(14, memGb * 1.4) + (isNodeOnline(n) ? 1 : -8);
  return Math.max(40, Math.min(99, Math.round(raw)));
}

function regionBucket(region = "") {
  const r = String(region).toUpperCase();
  if (/(JP|HK|SG|TW|KR|CN|MY|IN|TH|VN|ASIA|日本|香港|新加坡|台湾|韩国|中国)/.test(r)) return "亚洲节点";
  if (/(US|CA|BR|MX|AR|NA|SA|AMER|美国|加拿大|巴西)/.test(r)) return "美洲节点";
  if (/(DE|GB|UK|FR|NL|IT|ES|SE|FI|CH|EU|德国|英国|法国|荷兰|瑞士)/.test(r)) return "欧洲节点";
  return "其他赛区";
}

function getNodePref(id) {
  return state.prefs[id] || {};
}

function jerseySvg(accent = "#f59e0b") {
  return `
    <svg class="jersey-svg" viewBox="0 0 120 120" fill="none" aria-hidden="true">
      <path d="M36 18 L48 12 L60 20 L72 12 L84 18 L106 34 L94 54 L84 46 L84 106 L36 106 L36 46 L26 54 L14 34 Z"
            fill="rgba(15,23,42,0.72)" stroke="${esc(accent)}" stroke-width="3" stroke-linejoin="round"/>
      <path d="M48 12 L60 26 L72 12" stroke="rgba(255,255,255,0.65)" stroke-width="2.5" fill="none"/>
      <circle cx="60" cy="60" r="12" fill="rgba(255,255,255,0.14)" stroke="rgba(255,255,255,0.35)" stroke-width="1.5"/>
    </svg>
  `;
}

async function fetchNodes() {
  const res = await fetch(`${API_BASE}/api/nodes`, { cache: "no-store" });
  const json = await res.json();
  if (json.status !== "success") throw new Error(json.message || "接口返回失败");
  const list = Array.isArray(json.data) ? json.data : [];
  if (list.length) console.log("[FootballMonitor] 示例节点字段:", list[0]);
  return list;
}

function renderTabs() {
  const order = ["亚洲节点", "欧洲节点", "美洲节点", "其他赛区"];
  const counts = { ALL: state.nodes.length };
  for (const n of state.nodes) {
    const b = regionBucket(n.region);
    counts[b] = (counts[b] || 0) + 1;
  }
  const activeBuckets = order.filter((b) => counts[b] > 0);
  const tabs = ["ALL", ...activeBuckets];
  const el = document.getElementById("region-tabs");
  el.innerHTML = tabs.map((t) => `
    <button class="tab ${state.region === t ? "active" : ""}" data-region="${esc(t)}">
      ${t === "ALL" ? "全部节点" : esc(t)} (${counts[t] || 0})
    </button>
  `).join("");
}

function renderKpi(list) {
  const total = list.length;
  const online = list.filter(isNodeOnline).length;
  const avgOvr = total ? Math.round(list.reduce((s, n) => s + calcOvr(n), 0) / total) : 0;
  const memTotal = list.reduce((s, n) => s + (Number(n.mem_total) || 0), 0);
  const diskTotal = list.reduce((s, n) => s + (Number(n.disk_total) || 0), 0);
  const budgetTotal = list.reduce(
    (s, n, i) => s + (Number(getNodePref(getNodeId(n, i)).price) || 0),
    0
  );

  document.getElementById("kpi-grid").innerHTML = `
    <div class="kpi"><div class="label">在线节点</div><div class="val">${online} / ${total}</div><div class="sub">首发阵容出勤</div></div>
    <div class="kpi"><div class="label">平均评分</div><div class="val">${avgOvr}</div><div class="sub">OVR (0-99)</div></div>
    <div class="kpi"><div class="label">内存总量</div><div class="val">${fmtBytes(memTotal)}</div><div class="sub">PHY 池</div></div>
    <div class="kpi"><div class="label">磁盘总量</div><div class="val">${fmtBytes(diskTotal)}</div><div class="sub">STR 池</div></div>
    <div class="kpi"><div class="label">月度预算(自填)</div><div class="val">¥${budgetTotal.toFixed(0)}</div><div class="sub">点击卡片可编辑</div></div>
  `;
}

function filteredNodes() {
  const q = state.search.trim().toLowerCase();
  const list = state.nodes.filter((n) => {
    if (state.region !== "ALL" && regionBucket(n.region) !== state.region) return false;
    const online = isNodeOnline(n);
    if (state.status === "online" && !online) return false;
    if (state.status === "offline" && online) return false;
    if (q) {
      const hay = `${n.name || ""} ${n.region || ""} ${n.cpu_name || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  list.sort((a, b) => {
    if (state.sort === "name") return String(a.name || "").localeCompare(String(b.name || ""));
    if (state.sort === "mem") return (Number(b.mem_total) || 0) - (Number(a.mem_total) || 0);
    if (state.sort === "online") return Number(isNodeOnline(b)) - Number(isNodeOnline(a));
    return calcOvr(b) - calcOvr(a);
  });
  return list;
}

function renderSquad() {
  const list = filteredNodes();
  renderKpi(list);
  const grid = document.getElementById("squad-grid");

  if (!list.length) {
    grid.innerHTML = `<div class="empty">没有匹配的节点</div>`;
    return;
  }

  grid.innerHTML = list.map((n, idx) => {
    const id = getNodeId(n, idx);
    const pref = getNodePref(id);
    const online = isNodeOnline(n);
    const ovr = calcOvr(n);
    const skin = pref.skin || SKINS[idx % SKINS.length].id;
    const cores = Number(n.cpu_cores) || 0;
    const region = esc(n.region || "N/A");
    const name = esc(n.name || "未命名");

    const stageHtml = pref.avatar
      ? `<img class="fut-avatar" src="${esc(pref.avatar)}" alt="${name}" onerror="this.replaceWith(Object.assign(document.createElement('div'),{innerHTML:${JSON.stringify(jerseySvg())}}))" />`
      : jerseySvg();

    const ct = pref.ct || "--";
    const cu = pref.cu || "--";
    const cm = pref.cm || "--";
    const expire = pref.expire ? `剩 ${pref.expire} 天` : "未填到期";

    return `
      <div class="node-slot ${online ? "online" : "offline"}">
        <div class="fut-card ${esc(skin)}" data-id="${esc(id)}" title="点击查看详情与自定义卡面">
          <div class="fut-top">
            <div>
              <div class="fut-ovr">${ovr}</div>
              <div class="fut-pos">${region}</div>
            </div>
            <div class="fut-tags">
              <span class="fut-tag">${online ? "首发" : "替补"}</span>
              <span class="fut-tag">${cores}C</span>
            </div>
          </div>

          <div class="fut-stage">${stageHtml}</div>

          <div class="fut-bottom">
            <div class="fut-name">${name}</div>
            <div class="fut-stats">
              <div>CPU ${cores}C</div>
              <div>MEM ${fmtBytes(n.mem_total).replace(" ", "")}</div>
              <div>DSK ${fmtBytes(n.disk_total).replace(" ", "")}</div>
            </div>
          </div>
        </div>

        <div class="metrics">
          <div class="metric-row"><span>引擎</span><strong>${esc(n.cpu_name || "未知")}</strong></div>
          <div class="ping-grid">
            <div class="ping-box"><span>电信</span><b>${esc(ct)}</b></div>
            <div class="ping-box"><span>联通</span><b>${esc(cu)}</b></div>
            <div class="ping-box"><span>移动</span><b>${esc(cm)}</b></div>
          </div>
          <div class="bar">
            <i style="width:45%;background:#3b82f6;"></i>
            <i style="width:30%;background:#ef4444;"></i>
            <i style="width:25%;background:#22c55e;"></i>
          </div>
        </div>

        <div class="slot-foot">
          <span>${esc(expire)}</span>
          <button class="link-btn" data-id="${esc(id)}">卡面/备注</button>
        </div>
      </div>
    `;
  }).join("");
}

function openDetail(id) {
  const n = state.nodes.find((x, i) => getNodeId(x, i) === id);
  if (!n) return;
  const pref = getNodePref(id);
  const modal = document.getElementById("detail-modal");
  document.getElementById("modal-title").textContent = `${n.name || "节点"} · 详情与卡面设置`;

  document.getElementById("modal-body").innerHTML = `
    <div class="kv-grid">
      <div class="kv"><small>地区/赛区</small><strong>${esc(n.region || "-")}</strong></div>
      <div class="kv"><small>CPU</small><strong>${esc(n.cpu_name || "-")} (${n.cpu_cores || 0}C)</strong></div>
      <div class="kv"><small>内存总量</small><strong>${fmtBytes(n.mem_total)}</strong></div>
      <div class="kv"><small>磁盘总量</small><strong>${fmtBytes(n.disk_total)}</strong></div>
    </div>
    <hr style="border:0;border-top:1px solid var(--border);margin:16px 0;" />
    <div class="form-grid">
      <div>
        <label>卡面风格</label>
        <select id="p-skin">
          ${SKINS.map((s) => `<option value="${s.id}" ${pref.skin === s.id ? "selected" : ""}>${s.name}</option>`).join("")}
        </select>
      </div>
      <div>
        <label>立绘图片 URL（支持本地 dist/assets/xxx.png 或外链）</label>
        <input id="p-avatar" value="${esc(pref.avatar || "")}" placeholder="assets/messi.png" />
      </div>
      <div>
        <label>月费 (CNY)</label>
        <input id="p-price" type="number" value="${esc(pref.price || "")}" placeholder="50" />
      </div>
      <div>
        <label>剩余天数</label>
        <input id="p-expire" value="${esc(pref.expire || "")}" placeholder="30" />
      </div>
      <div><label>电信延迟</label><input id="p-ct" value="${esc(pref.ct || "")}" placeholder="35ms" /></div>
      <div><label>联通延迟</label><input id="p-cu" value="${esc(pref.cu || "")}" placeholder="42ms" /></div>
      <div><label>移动延迟</label><input id="p-cm" value="${esc(pref.cm || "")}" placeholder="28ms" /></div>
    </div>
    <div style="margin-top:14px;display:flex;justify-content:flex-end;gap:8px;">
      <button class="btn primary" id="p-save">保存到本地浏览器</button>
    </div>
  `;

  document.getElementById("p-save").onclick = () => {
    state.prefs[id] = {
      skin: document.getElementById("p-skin").value,
      avatar: document.getElementById("p-avatar").value.trim(),
      price: document.getElementById("p-price").value.trim(),
      expire: document.getElementById("p-expire").value.trim(),
      ct: document.getElementById("p-ct").value.trim(),
      cu: document.getElementById("p-cu").value.trim(),
      cm: document.getElementById("p-cm").value.trim(),
    };
    savePrefs();
    renderSquad();
    modal.classList.remove("open");
  };

  modal.classList.add("open");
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
    const target = e.target.closest("[data-id]");
    if (target) openDetail(target.dataset.id);
  };

  document.getElementById("btn-bulk-skin").onclick = () => {
    const nextIdx = (SKINS.findIndex((s) => s.id === state.prefs.__bulkSkin) + 1) % SKINS.length;
    const chosen = SKINS[nextIdx].id;
    state.prefs.__bulkSkin = chosen;
    state.nodes.forEach((n, i) => {
      const id = getNodeId(n, i);
      state.prefs[id] = { ...(state.prefs[id] || {}), skin: chosen };
    });
    savePrefs();
    renderSquad();
  };

  document.getElementById("btn-refresh").onclick = boot;
  document.getElementById("modal-close").onclick = () => document.getElementById("detail-modal").classList.remove("open");
  document.getElementById("detail-modal").onclick = (e) => {
    if (e.target.id === "detail-modal") e.currentTarget.classList.remove("open");
  };
}

async function boot() {
  const statusEl = document.getElementById("sync-status");
  try {
    state.nodes = await fetchNodes();
    renderTabs();
    renderSquad();
    statusEl.textContent = `已同步 ${state.nodes.length} 名球员 · ${new Date().toLocaleTimeString()}`;
  } catch (err) {
    statusEl.textContent = `同步失败：${err.message || err}`;
    document.getElementById("squad-grid").innerHTML = `<div class="empty">加载失败：${esc(err.message || err)}</div>`;
  }
}

bindEvents();
boot();
setInterval(boot, 30000);
