<%@ page contentType="text/html;charset=UTF-8" language="java" isELIgnored="true" %>
<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <title>班级事务管理系统 · E-R 图与接口取证</title>
  <link rel="stylesheet" href="assets/affairs.css">
  <script>const CTX = '<%= request.getContextPath() %>';</script>
  <style>
    .two { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
    pre {
      background: #0f172a; color: #e2e8f0; padding: 14px 16px; border-radius: 8px;
      font: 12px/1.65 Consolas, "Courier New", monospace; overflow-x: auto; margin: 0;
      max-height: none;
    }
    .api-list { font: 12px/1.9 Consolas, "Courier New", monospace; }
    .api-list div { border-bottom: 1px dashed #e2e8f0; padding: 2px 0; }
    .badge { display:inline-block; padding:2px 8px; background:#dbeafe; color:#1e40af; border-radius:6px; font-size:12px; }
    .issue { background:#fffbeb; border:1px solid #fde68a; border-radius:8px; padding:12px 14px; margin-top:10px; }
    .issue b { color:#92400e; }
    .er-box { background:#f8fbff; border:1px solid #bfdbfe; border-radius:8px; padding:10px; }
  </style>
</head>
<body>
<div class="wrap">
  <div class="topbar">
    <div>
      <h1>班级事务管理系统 · 设计与联调取证面板</h1>
      <div class="sub">数据均实时读取自本机服务与 SQLite 数据库 · <span id="dbPath"></span></div>
    </div>
    <div class="nav"><a href="affairs.jsp">← 返回事务管理页</a><span class="badge" id="healthBadge">检查中…</span></div>
  </div>

  <div class="card">
    <h2>一、E-R 图（实体—关系）</h2>
    <div class="er-box">
      <svg viewBox="0 0 1000 325" width="100%" height="295" xmlns="http://www.w3.org/2000/svg" font-family="Microsoft YaHei, sans-serif">
        <defs>
          <marker id="arrow" markerWidth="10" markerHeight="7" refX="9" refY="3.5" orient="auto">
            <polygon points="0 0, 10 3.5, 0 7" fill="#2563eb"/>
          </marker>
        </defs>
        <!-- users -->
        <rect x="24" y="40" width="230" height="180" rx="10" fill="#dbeafe" stroke="#2563eb" stroke-width="2"/>
        <rect x="24" y="40" width="230" height="36" rx="10" fill="#2563eb"/>
        <text x="139" y="64" text-anchor="middle" fill="#fff" font-size="15" font-weight="bold">users（用户/学生）</text>
        <text x="40" y="102" font-size="13" fill="#1e3a8a">PK  id INTEGER</text>
        <text x="40" y="128" font-size="13" fill="#1e3a8a">username TEXT UNIQUE</text>
        <text x="40" y="154" font-size="13" fill="#1e3a8a">name TEXT NOT NULL</text>
        <text x="40" y="180" font-size="13" fill="#1e3a8a">role TEXT CHECK(...)</text>
        <text x="40" y="206" font-size="12" fill="#64748b">共 <tspan id="erUserCount">-</tspan> 条记录</text>
        <!-- affairs -->
        <rect x="385" y="40" width="270" height="220" rx="10" fill="#dcfce7" stroke="#16a34a" stroke-width="2"/>
        <rect x="385" y="40" width="270" height="36" rx="10" fill="#16a34a"/>
        <text x="520" y="64" text-anchor="middle" fill="#fff" font-size="15" font-weight="bold">affairs（班级事务）</text>
        <text x="401" y="102" font-size="13" fill="#14532d">PK  id INTEGER</text>
        <text x="401" y="128" font-size="13" fill="#14532d">title / description / type</text>
        <text x="401" y="154" font-size="13" fill="#14532d">FK  publisher_id → users.id</text>
        <text x="401" y="180" font-size="13" fill="#14532d">status CHECK('待处理','进行中','已完成')</text>
        <text x="401" y="206" font-size="13" fill="#14532d">created_at / updated_at</text>
        <text x="401" y="234" font-size="12" fill="#64748b">索引 idx_affairs_status_created</text>
        <!-- comments -->
        <rect x="746" y="40" width="230" height="180" rx="10" fill="#fef3c7" stroke="#d97706" stroke-width="2"/>
        <rect x="746" y="40" width="230" height="36" rx="10" fill="#d97706"/>
        <text x="861" y="64" text-anchor="middle" fill="#fff" font-size="15" font-weight="bold">affair_comments（评论）</text>
        <text x="762" y="102" font-size="13" fill="#78350f">PK  id INTEGER</text>
        <text x="762" y="128" font-size="13" fill="#78350f">FK  affair_id → affairs.id</text>
        <text x="762" y="154" font-size="13" fill="#78350f">FK  user_id → users.id</text>
        <text x="762" y="180" font-size="13" fill="#78350f">content / created_at</text>
        <text x="762" y="206" font-size="12" fill="#64748b">ON DELETE CASCADE</text>
        <!-- relations -->
        <line x1="254" y1="145" x2="378" y2="145" stroke="#2563eb" stroke-width="2.5" marker-end="url(#arrow)"/>
        <text x="316" y="128" text-anchor="middle" font-size="12" fill="#1e40af" font-weight="bold">1 发布 N</text>
        <line x1="655" y1="150" x2="740" y2="150" stroke="#d97706" stroke-width="2.5" marker-end="url(#arrow)"/>
        <text x="697" y="132" text-anchor="middle" font-size="12" fill="#92400e" font-weight="bold">1 拥有 N</text>
        <path d="M 139 220 L 139 300 L 861 300 L 861 225" fill="none" stroke="#64748b" stroke-width="2" stroke-dasharray="6,4" marker-end="url(#arrow)"/>
        <text x="500" y="292" text-anchor="middle" font-size="12" fill="#475569">1 评论 N（user_id）</text>
      </svg>
    </div>
  </div>

  <div class="two">
    <div class="card">
      <h2>二、关系模式与建表语句（CREATE TABLE）</h2>
      <pre id="schema"></pre>
    </div>
    <div class="card">
      <h2>三、接口清单（URI / 方法 / 说明）</h2>
      <div class="api-list" id="apiList"></div>
      <div class="issue">
        <b>联调排错记录</b><br>
        现象：复用原 <code>DBUtil</code> 连接 MySQL 8 报错 <code>Public Key Retrieval is not allowed</code>；
        原因：<code>caching_sha2_password</code> 认证未开启 <code>allowPublicKeyRetrieval=true</code>，且原密码不明。<br>
        处理：事务扩展模块使用独立嵌入式 SQLite（<code>AppDb</code> 自动建表与种子数据），不改原 MySQL 配置；
        同时后端显式返回 <code>Access-Control-Allow-Origin / Methods / Headers</code> 解决跨域预检。
      </div>
    </div>
  </div>

  <div class="two">
    <div class="card">
      <h2>四、数据库实时查询：users 表</h2>
      <table><thead><tr><th>id</th><th>username</th><th>name</th><th>role</th></tr></thead><tbody id="userRows"></tbody></table>
    </div>
    <div class="card">
      <h2>五、数据库实时查询：affairs 表</h2>
      <table><thead><tr><th>id</th><th>标题</th><th>类型</th><th>发布人</th><th>状态</th></tr></thead><tbody id="affairRows"></tbody></table>
    </div>
  </div>
  <div class="card">
    <h2>六、健康检查接口 GET /api/health 实时响应</h2>
    <pre id="health"></pre>
  </div>
</div>
<script>
const api = async (u) => {
  const r = await fetch(u, { credentials: 'same-origin' });
  const j = await r.json();
  if (!r.ok || j.code !== 0) throw new Error(j.message);
  return j.data;
};
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
(async () => {
  try {
    const [m, h] = await Promise.all([api(CTX + '/api/meta'), api(CTX + '/api/health')]);
    document.querySelector('#dbPath').textContent = m.dbPath;
    document.querySelector('#schema').textContent = m.schema.trim();
    document.querySelector('#apiList').innerHTML = m.api.map(x => '<div>' + esc(x) + '</div>').join('');
    document.querySelector('#erUserCount').textContent = m.counts.users || 0;
    document.querySelector('#userRows').innerHTML = m.users.map(u =>
      `<tr><td>${u.id}</td><td>${esc(u.username)}</td><td>${esc(u.name)}</td><td>${esc(u.role)}</td></tr>`).join('');
    document.querySelector('#affairRows').innerHTML = m.affairs.map(a =>
      `<tr><td>${a.id}</td><td>${esc(a.title)}</td><td>${esc(a.type)}</td><td>${esc(a.publisher)}</td><td><span class="tag ${esc(a.status)}">${esc(a.status)}</span></td></tr>`).join('');
    document.querySelector('#health').textContent = JSON.stringify({ code: 0, message: 'ok', data: h }, null, 2);
    document.querySelector('#healthBadge').textContent = `GET /api/health · ${h.status} · db:${h.db}`;
  } catch (e) {
    document.querySelector('#schema').textContent = '加载失败：' + e.message;
  }
})();
</script>
</body>
</html>
