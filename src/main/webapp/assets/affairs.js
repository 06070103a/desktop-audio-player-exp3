/* 表现层：通过 fetch 异步调用后端 REST 接口，不直接访问数据库 */
const $ = (s) => document.querySelector(s);
let currentUser = null;
let editingId = null;
let activeAffairId = null;

function toast(msg, isError = false) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'toast show' + (isError ? ' err' : '');
  clearTimeout(t._timer);
  t._timer = setTimeout(() => { t.className = 'toast'; }, 2600);
}

function statusLine(msg) {
  $('#statusLine').textContent = msg;
}

async function api(url, options = {}) {
  const res = await fetch(url, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    ...options
  });
  if (res.status === 204) return { code: 0, data: null };
  const json = await res.json().catch(() => ({ code: res.status, message: '响应解析失败' }));
  if (!res.ok || json.code !== 0) throw new Error(json.message || `HTTP ${res.status}`);
  return json;
}

async function init() {
  try {
    const [s, m] = await Promise.all([api(CTX + '/api/session'), api(CTX + '/api/meta')]);
    currentUser = s.data;
    renderUser();
    renderCounts(m.data.counts);
    await loadList();
  } catch (e) {
    statusLine('初始化失败：' + e.message);
    toast(e.message, true);
  }
}

function renderUser() {
  const sel = $('#userSelect');
  sel.innerHTML = '';
  // 用户列表在 loadUsers 中填充，这里仅显示当前身份
  $('#currentUser').textContent = currentUser
    ? `${currentUser.name}（${currentUser.role}，id=${currentUser.id}）` : '未登录';
}

async function loadUsers() {
  const m = await api(CTX + '/api/meta');
  const sel = $('#userSelect');
  sel.innerHTML = '';
  for (const u of m.data.users) {
    const opt = document.createElement('option');
    opt.value = u.id;
    opt.textContent = `${u.name} · ${u.role}`;
    if (currentUser && u.id === currentUser.id) opt.selected = true;
    sel.appendChild(opt);
  }
}

function renderCounts(c) {
  $('#countAll').textContent = (c['待处理'] || 0) + (c['进行中'] || 0) + (c['已完成'] || 0);
  $('#countPending').textContent = c['待处理'] || 0;
  $('#countOngoing').textContent = c['进行中'] || 0;
  $('#countDone').textContent = c['已完成'] || 0;
}

function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, ch =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

async function loadList() {
  const params = new URLSearchParams();
  if ($('#filterStatus').value) params.set('status', $('#filterStatus').value);
  if ($('#filterKeyword').value.trim()) params.set('keyword', $('#filterKeyword').value.trim());
  statusLine('加载中…');
  try {
    const r = await api(CTX + '/api/affairs?' + params.toString());
    const rows = r.data;
    $('#tbody').innerHTML = rows.length ? rows.map(a => `
      <tr>
        <td>${a.id}</td>
        <td><b>${esc(a.title)}</b><div class="type">${esc(a.description)}</div></td>
        <td>${esc(a.type)}</td>
        <td>${esc(a.publisher)}</td>
        <td><span class="tag ${esc(a.status)}">${esc(a.status)}</span></td>
        <td class="type">${esc(a.createdAt)}</td>
        <td class="row-actions">
          <button class="mini ghost" onclick="beginEdit(${a.id})">编辑</button>
          <button class="mini danger" onclick="removeAffair(${a.id})">删除</button>
          <button class="mini" onclick="showComments(${a.id})">评论</button>
        </td>
      </tr>`).join('') : '<tr><td colspan="7" style="text-align:center;color:#94a3b8">暂无符合条件的事务</td></tr>';
    statusLine(`已加载 ${rows.length} 条事务 · 当前接口 GET /api/affairs`);
    const m = await api(CTX + '/api/meta');
    renderCounts(m.data.counts);
  } catch (e) {
    statusLine('加载失败：' + e.message);
    toast('加载失败：' + e.message, true);
  }
}

async function submitForm(e) {
  e.preventDefault();
  const btn = $('#submitBtn');
  const payload = {
    title: $('#fTitle').value,
    type: $('#fType').value,
    status: $('#fStatus').value,
    description: $('#fDesc').value
  };
  btn.disabled = true;
  statusLine(editingId ? '提交中：PUT /api/affairs/' + editingId : '提交中：POST /api/affairs');
  try {
    if (editingId) {
      await api(CTX + '/api/affairs/' + editingId, { method: 'PUT', body: JSON.stringify(payload) });
      toast('事务修改成功');
    } else {
      await api(CTX + '/api/affairs', { method: 'POST', body: JSON.stringify(payload) });
      toast('事务新增成功（发布人取自 Session）');
    }
    resetForm();
    await loadList();
  } catch (err) {
    toast('操作失败：' + err.message, true);
    statusLine('请求失败：' + err.message);
  } finally {
    btn.disabled = false;
  }
}

function resetForm() {
  editingId = null;
  $('#formTitle').textContent = '新增班级事务';
  $('#submitBtn').textContent = '提交新增';
  $('#cancelBtn').style.display = 'none';
  $('#affairForm').reset();
}

async function beginEdit(id) {
  try {
    const r = await api(CTX + '/api/affairs/' + id);
    const a = r.data;
    editingId = id;
    $('#formTitle').textContent = `编辑事务 #${id}`;
    $('#fTitle').value = a.title;
    $('#fType').value = a.type;
    $('#fStatus').value = a.status;
    $('#fDesc').value = a.description;
    $('#submitBtn').textContent = '保存修改';
    $('#cancelBtn').style.display = 'inline-block';
    statusLine(`已填充表单，等待 PUT /api/affairs/${id}`);
    $('#fTitle').focus();
  } catch (e) {
    toast(e.message, true);
  }
}

async function removeAffair(id) {
  if (!confirm(`确定删除事务 #${id} 吗？此操作不可撤销。`)) return;
  statusLine('提交中：DELETE /api/affairs/' + id);
  try {
    await api(CTX + '/api/affairs/' + id, { method: 'DELETE' });
    toast('删除成功（HTTP 204）');
    if (activeAffairId === id) $('#drawer').style.display = 'none';
    await loadList();
  } catch (e) {
    toast('删除失败：' + e.message, true);
  }
}

async function showComments(id) {
  activeAffairId = id;
  const r = await api(CTX + '/api/affairs/' + id);
  const a = r.data;
  $('#drawer').style.display = 'block';
  $('#drawerTitle').textContent = `#${id} ${a.title} · 评论（${a.comments.length}）`;
  $('#commentList').innerHTML = a.comments.length
    ? a.comments.map(c => `<div class="comment"><b>${esc(c.author)}</b>：${esc(c.content)}<span>${esc(c.createdAt)}</span></div>`).join('')
    : '<div class="comment" style="color:#94a3b8">还没有评论</div>';
}

async function addComment() {
  const content = $('#commentInput').value.trim();
  if (!content) { toast('请填写评论内容', true); return; }
  try {
    await api(`${CTX}/api/affairs/${activeAffairId}/comments`, {
      method: 'POST', body: JSON.stringify({ content })
    });
    $('#commentInput').value = '';
    toast('评论发表成功');
    await showComments(activeAffairId);
  } catch (e) {
    toast(e.message, true);
  }
}

async function changeUser() {
  try {
    const r = await api(CTX + '/api/session', {
      method: 'POST', body: JSON.stringify({ userId: Number($('#userSelect').value) })
    });
    currentUser = r.data;
    $('#currentUser').textContent = `${currentUser.name}（${currentUser.role}，id=${currentUser.id}）`;
    toast(`已切换身份为 ${currentUser.name}，后续发布将写入 session 用户`);
  } catch (e) {
    toast(e.message, true);
  }
}

$('#affairForm').addEventListener('submit', submitForm);
$('#cancelBtn').addEventListener('click', resetForm);
$('#filterStatus').addEventListener('change', loadList);
$('#filterKeyword').addEventListener('input', () => { clearTimeout(window._kw); window._kw = setTimeout(loadList, 250); });
$('#userSelect').addEventListener('change', changeUser);
$('#sendComment').addEventListener('click', addComment);

init().then(loadUsers).catch(() => {});
