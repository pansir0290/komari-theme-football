const myKomari = ""; // 本地调试可填 "https://你的komari域名"，上传主题包时留空走同源

async function fetchNodes() {
  const res = await fetch(myKomari + "/api/nodes");
  const json = await res.json();
  if (json.status !== "success") {
    throw new Error(json.message || "接口返回失败");
  }
  return Array.isArray(json.data) ? json.data : [];
}

function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n <= 0) return "0 B";
  const k = 1000;
  const sizes = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(sizes.length - 1, Math.floor(Math.log(n) / Math.log(k)));
  return (n / Math.pow(k, i)).toFixed(2) + " " + sizes[i];
}

function calcOvr(node) {
  // 用核心数 + 内存规模简单算一个 60~99 的卡面评分，后续可换成实时负载
  const cores = Number(node.cpu_cores) || 1;
  const memGb = (Number(node.mem_total) || 0) / 1e9;
  const raw = 65 + Math.min(20, cores * 3) + Math.min(14, memGb * 1.5);
  return Math.round(Math.min(99, raw));
}

function escapeHtml(str) {
  return String(str ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[ch]));
}

function render(nodes) {
  const box = document.getElementById("data-box");
  if (!box) return;

  if (!nodes.length) {
    box.innerHTML = '<div class="state-msg">暂无节点数据（替补席为空）</div>';
    return;
  }

  box.innerHTML = nodes.map((n) => {
    const isOnline = n.online === true || n.status === "online";
    const ovr = calcOvr(n);
    const region = escapeHtml(n.region || "未知赛区");
    const cpuName = escapeHtml(n.cpu_name || "未知引擎");
    const cores = Number(n.cpu_cores) || 0;

    return `
      <article class="player-card">
        <div class="card-top">
          <div>
            <div class="ovr">${ovr}</div>
            <div class="pos">${region} · ${cores}C</div>
          </div>
          <div class="status ${isOnline ? "online" : "offline"}">
            ${isOnline ? "首发在线" : "替补/离线"}
          </div>
        </div>
        <h2 class="player-name">${escapeHtml(n.name || "未命名节点")}</h2>
        <div class="meta">${cpuName}</div>
        <div class="stats">
          <div class="stat"><span>内存 (PHY)</span><strong>${formatBytes(n.mem_total)}</strong></div>
          <div class="stat"><span>磁盘 (STR)</span><strong>${formatBytes(n.disk_total)}</strong></div>
        </div>
      </article>
    `;
  }).join("");
}

async function main() {
  try {
    const data = await fetchNodes();
    render(data);
  } catch (e) {
    const box = document.getElementById("data-box");
    if (box) {
      box.innerHTML = `<div class="state-msg">加载失败：${escapeHtml(e && e.message ? e.message : e)}</div>`;
    }
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", main);
} else {
  main();
}
