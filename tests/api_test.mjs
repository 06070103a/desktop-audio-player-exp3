// 实验二接口契约验证脚本：node tests/api_test.mjs
import { writeFileSync } from 'node:fs';
const BASE = 'http://127.0.0.1:8090/ClassManager';
const results = [];
let cookie = '';

async function req(name, path, method = 'GET', body, expectStatus) {
  const headers = { 'Content-Type': 'application/json', Origin: 'http://127.0.0.1:5173' };
  if (cookie) headers.Cookie = cookie;
  const res = await fetch(BASE + path, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });
  const setCookie = res.headers.get('set-cookie');
  if (setCookie && !cookie) cookie = setCookie.split(';')[0];
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch (e) {}
  const ok = res.status === expectStatus;
  results.push({ name, method, path, expect: expectStatus, actual: res.status, ok,
    cors: res.headers.get('access-control-allow-origin') || '',
    body: text.slice(0, 220) });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name.padEnd(22)} ${method.padEnd(6)} ${path.padEnd(30)} -> ${res.status} (expect ${expectStatus})`);
  if (!ok) console.log('   ', text.slice(0, 300));
  return json;
}

console.log('=== 班级事务管理系统 REST 接口契约验证 ===');
// 1. 健康检查
await req('T01 健康检查', '/api/health', 'GET', null, 200);
// 2. CORS 预检
await req('T02 CORS 预检', '/api/affairs', 'OPTIONS', null, 204);
// 3. 切换当前用户为「学习委员」id=3（非 1，验证 publisher_id 来自 session）
await req('T03 会话身份切换', '/api/session', 'POST', { userId: 3 }, 200);
// 4. 列表
await req('T04 事务列表', '/api/affairs', 'GET', null, 200);
// 5. 异常：空标题 -> 400
await req('T05 空标题校验', '/api/affairs', 'POST', { title: '', type: '通知' }, 400);
// 6. 异常：非法类型 -> 400
await req('T06 非法类型校验', '/api/affairs', 'POST', { title: '测试', type: '未知类型' }, 400);
// 7. 新增 -> 201
const created = await req('T07 新增事务', '/api/affairs', 'POST',
  { title: '期末复习互助小组', type: '活动报名', description: '每周三晚自习组队复习', status: '待处理' }, 201);
const id = created?.data?.id;
if (id) {
  // 8. 单条查询
  await req('T08 单条查询', `/api/affairs/${id}`, 'GET', null, 200);
  // 9. 修改
  await req('T09 修改事务', `/api/affairs/${id}`, 'PUT',
    { title: '期末复习互助小组（已确认）', type: '活动报名', description: '每周三晚自习，图书馆三楼', status: '进行中' }, 200);
  // 10. 评论
  await req('T10 发表评论', `/api/affairs/${id}/comments`, 'POST', { content: '我报名参加了' }, 201);
  // 11. 删除
  await req('T11 删除事务', `/api/affairs/${id}`, 'DELETE', null, 204);
  // 12. 删除后查询 -> 404
  await req('T12 删除后查询', `/api/affairs/${id}`, 'GET', null, 404);
}
// 13. 异常 id -> 400
await req('T13 非法 id', '/api/affairs/abc', 'GET', null, 400);
// 14. 元数据取证
await req('T14 元数据取证', '/api/meta', 'GET', null, 200);

const pass = results.filter(r => r.ok).length;
console.log(`\n总计 ${pass}/${results.length} 通过`);
writeFileSync('tests/results.json', JSON.stringify({ total: results.length, pass, results }, null, 2));
process.exit(pass === results.length ? 0 : 1);
