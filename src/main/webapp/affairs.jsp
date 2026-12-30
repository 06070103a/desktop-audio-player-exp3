<%@ page contentType="text/html;charset=UTF-8" language="java" isELIgnored="true" %>
<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>班级事务管理系统 · 事务管理</title>
  <link rel="stylesheet" href="assets/affairs.css">
  <script>const CTX = '<%= request.getContextPath() %>';</script>
</head>
<body>
<div class="wrap">
  <div class="topbar">
    <div>
      <h1>班级事务管理系统</h1>
      <div class="sub">B/S 三层架构 · 表现层 fetch 异步交互 · RESTful JSON 接口 · 当前身份：<span id="currentUser">加载中…</span></div>
    </div>
    <div class="nav">
      <label for="userSelect">切换身份：</label>
      <select id="userSelect"></select>
      <a href="docs.jsp">E-R 与接口取证 →</a>
    </div>
  </div>

  <div class="stats">
    <div class="stat"><div class="k">事务总数</div><div class="v" id="countAll">-</div></div>
    <div class="stat"><div class="k">待处理</div><div class="v" id="countPending">-</div></div>
    <div class="stat"><div class="k">进行中</div><div class="v" id="countOngoing">-</div></div>
    <div class="stat"><div class="k">已完成</div><div class="v" id="countDone">-</div></div>
  </div>

  <div class="grid">
    <div class="card">
      <h2 id="formTitle">新增班级事务</h2>
      <form id="affairForm">
        <label for="fTitle">标题（必填，≤100 字）</label>
        <input id="fTitle" name="title" required maxlength="100" placeholder="如：秋季运动会报名">

        <label for="fType">事务类型</label>
        <select id="fType" name="type">
          <option>通知</option><option>请假</option><option>活动报名</option><option>值日安排</option>
        </select>

        <label for="fStatus">处理状态</label>
        <select id="fStatus" name="status">
          <option>待处理</option><option>进行中</option><option>已完成</option>
        </select>

        <label for="fDesc">详细说明</label>
        <textarea id="fDesc" name="description" maxlength="2000" placeholder="填写时间、地点、参与对象等"></textarea>

        <div class="actions">
          <button type="submit" id="submitBtn">提交新增</button>
          <button type="button" class="ghost" id="cancelBtn" style="display:none">取消编辑</button>
        </div>
      </form>
    </div>

    <div class="card">
      <h2>事务列表</h2>
      <div class="filters">
        <select id="filterStatus">
          <option value="">全部状态</option>
          <option>待处理</option><option>进行中</option><option>已完成</option>
        </select>
        <input id="filterKeyword" placeholder="按标题或说明搜索…">
      </div>
      <div class="status-line" id="statusLine">准备加载…</div>
      <table>
        <thead>
        <tr><th style="width:44px">ID</th><th>标题与说明</th><th style="width:78px">类型</th>
            <th style="width:76px">发布人</th><th style="width:76px">状态</th>
            <th style="width:140px">创建时间</th><th style="width:168px">操作</th></tr>
        </thead>
        <tbody id="tbody"></tbody>
      </table>

      <div class="drawer" id="drawer" style="display:none">
        <h3 id="drawerTitle">评论</h3>
        <div id="commentList"></div>
        <div class="comment-form">
          <input id="commentInput" placeholder="写下你的评论，再点发送…" maxlength="500">
          <button id="sendComment">发送评论</button>
        </div>
      </div>
    </div>
  </div>
</div>
<div class="toast" id="toast"></div>
<script src="assets/affairs.js"></script>
</body>
</html>
