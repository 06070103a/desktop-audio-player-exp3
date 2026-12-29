import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BASE = process.env.BASE_URL || 'http://127.0.0.1:38080';
const resultsFile = path.join(__dirname, 'results.json');

// 1x1 透明 PNG（真实 PNG 魔数与有效 base64）
const TINY_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==';

async function call(method, urlPath, { token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(BASE + urlPath, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  let data = null;
  try { data = await res.json(); } catch { data = null; }
  return { status: res.status, body: data };
}

async function login(openid, role, nickname) {
  const r = await call('POST', '/api/auth/login', { body: { openid, role, nickname } });
  if (r.status !== 200) throw new Error('登录失败: ' + JSON.stringify(r));
  return r.body.data.token;
}

const cases = [];
function record(id, name, expected, actual, pass, detail) {
  cases.push({ id, name, expected, actual, pass, detail });
  console.log(`${pass ? '[PASS]' : '[FAIL]'} ${id} ${name} | 预期 ${expected} | 实际 ${actual}`);
  if (detail) console.log('       ' + detail);
}

const run = async () => {
  console.log('=== 校园跑腿后端接口自动化测试 ===');
  console.log('目标服务:', BASE);
  const health = await call('GET', '/api/health');
  console.log('健康检查:', JSON.stringify(health.body));
  if (health.status !== 200 || health.body?.data?.db !== 'connected') throw new Error('服务或数据库未就绪');

  const userA = await login('wx-openid-publisher-001', 'user', '校园同学');
  const userB = await login('wx-openid-publisher-002', 'user', '测试同学');
  const courier = await login('wx-openid-courier-001', 'courier', '跑腿小王');
  const admin = await login('wx-openid-admin-001', 'admin', '系统管理员');

  // T01 发布订单成功
  let r = await call('POST', '/api/orders', { token: userA, body: {
    title: '自动化测试-取快递', type: '快递', pickup: '菜鸟驿站', destination: '三号宿舍楼', reward: 6.5, contact: '13800000001', note: '测试发布'
  }});
  const createdId = r.body?.data?.id;
  record('T01', '发布订单成功', '200 + 订单 id + PENDING',
    `${r.status} + id=${createdId} + ${r.body?.data?.status}`,
    r.status === 200 && r.body?.data?.status === 'PENDING', `响应 code=${r.body?.code}`);

  // T02 发布缺少必填字段
  r = await call('POST', '/api/orders', { token: userA, body: { title: '', pickup: '', destination: '三号宿舍楼', reward: 5 } });
  record('T02', '发布缺少必填字段', '400 参数错误', `${r.status} ${r.body?.message}`, r.status === 400 && r.body?.code === 400);

  // T03 酬劳为负数
  r = await call('POST', '/api/orders', { token: userA, body: { title: '测试', pickup: 'A', destination: 'B', reward: -3 } });
  record('T03', '酬劳为负数', '400 参数非法', `${r.status} ${r.body?.message}`, r.status === 400 && r.body?.code === 400);

  // T04 已完成订单再次接单
  r = await call('POST', '/api/orders/3/take', { token: courier });
  record('T04', '已完成订单再次接单', '400 状态不允许', `${r.status} ${r.body?.message}`, r.status === 400 && r.body?.code === 400);

  // T05 未登录访问订单列表
  r = await call('GET', '/api/orders');
  record('T05', '未登录访问订单列表', '401 未登录', `${r.status} ${r.body?.message}`, r.status === 401 && r.body?.code === 401);

  // T06 普通用户访问统计接口
  r = await call('GET', '/api/stats', { token: userA });
  record('T06', '普通用户访问统计接口', '403 无权限', `${r.status} ${r.body?.message}`, r.status === 403 && r.body?.code === 403);

  // T07 取消他人的订单（由用户B取消用户A发布的 createdId）
  r = await call('POST', `/api/orders/${createdId}/cancel`, { token: userB, body: { reason: '越权测试' } });
  record('T07', '取消他人订单', '403 无权限', `${r.status} ${r.body?.message}`, r.status === 403 && r.body?.code === 403);

  // T08 上传超大文件（2.2MB）
  r = await call('POST', '/api/upload', { token: userA, body: { filename: 'big.png', mimeType: 'image/png', dataBase64: Buffer.alloc(2.2 * 1024 * 1024, 1).toString('base64') } });
  record('T08', '上传超大文件（>2MB）', '400 超出大小限制', `${r.status} ${r.body?.message}`, r.status === 400 && r.body?.code === 400);

  // T09 合法图片上传并绑定订单
  const up = await call('POST', '/api/upload', { token: userA, body: { filename: 'note.png', mimeType: 'image/png', dataBase64: TINY_PNG } });
  const fileId = up.body?.data?.fileId;
  const bound = await call('POST', '/api/orders', { token: userA, body: {
    title: '自动化测试-带图订单', type: '代买', pickup: '校园超市', destination: '一号宿舍楼', reward: 4.5, images: [fileId]
  }});
  const boundId = bound.body?.data?.id;
  record('T09', '图片上传与合法文件标识绑定', '200 + fileId 校验通过',
    `${up.status} + 订单#${boundId}`,
    up.status === 200 && !!fileId && bound.status === 200 && bound.body?.data?.images?.[0] === fileId,
    `fileId=${fileId}`);

  // T10 接单事务一致性（订单状态 + 接单记录 + 通知）
  r = await call('POST', `/api/orders/${createdId}/take`, { token: courier });
  const detail = await call('GET', `/api/orders/${createdId}`, { token: userA });
  const txOk = r.status === 200 && r.body?.data?.status === 'ONGOING'
    && detail.body?.data?.takeRecords?.some(t => t.order_id === createdId)
    && detail.body?.data?.notifications?.some(n => n.event === 'TAKEN');
  record('T10', '接单事务一致性（订单+记录+通知）', 'ONGOING 且记录与通知均写入',
    `${r.status} ${r.body?.data?.status} / 记录数=${detail.body?.data?.takeRecords?.length}`, txOk);

  // T11 完成与评价链路 + 通知送达
  const done = await call('POST', `/api/orders/${createdId}/done`, { token: courier });
  const rated = await call('POST', `/api/orders/${createdId}/rate`, { token: userA, body: { rating: 5, comment: '接口自动化测试评价' } });
  const notes = await call('GET', '/api/notifications', { token: userA });
  record('T11', '完成→评价→站内通知链路', 'COMPLETED + 评分 5 + 通知含 DONE',
    `${done.status}/${rated.status} + rating=${rated.body?.data?.rating}`,
    done.body?.data?.status === 'COMPLETED' && rated.body?.data?.rating === 5
      && notes.body?.data?.items?.some(n => n.event === 'DONE' && n.orderId === createdId));

  // T12 非法图片标识防注入
  r = await call('POST', '/api/orders', { token: userA, body: {
    title: '测试恶意图片链接', type: '其他', pickup: 'A', destination: 'B', reward: 3, images: ['https://evil.example/a.png']
  }});
  record('T12', '拒绝任意外部图片链接', '400 标识不合法', `${r.status} ${r.body?.message}`, r.status === 400);

  // T13 已接单订单无理由取消（缺陷回归用例）
  r = await call('POST', `/api/orders/${boundId}/take`, { token: courier });
  const cancelNoReason = await call('POST', `/api/orders/${boundId}/cancel`, { token: userA, body: {} });
  record('T13', '已接单订单无理由取消须拦截', '400 须说明理由',
    `${cancelNoReason.status} ${cancelNoReason.body?.message}`,
    cancelNoReason.status === 400 && cancelNoReason.body?.code === 400);

  // T14 缺陷回归：放弃接单后由另一名跑腿员重新接单
  const re = await call('POST', '/api/orders', { token: userA, body: {
    title: '回归测试-放弃后重接', type: '代办', pickup: '教学楼', destination: '宿舍', reward: 5
  }});
  const rid = re.body?.data?.id;
  const t1 = await call('POST', `/api/orders/${rid}/take`, { token: courier });
  const giveup = await call('POST', `/api/orders/${rid}/giveup`, { token: courier });
  const t2 = await call('POST', `/api/orders/${rid}/take`, { token: await login('wx-openid-courier-002', 'courier', '跑腿小李') });
  const rd = await call('GET', `/api/orders/${rid}`, { token: userA });
  record('T14', '缺陷回归：放弃接单后重新接单', '200 ONGOING，保留 2 条接单历史',
    `${t2.status} ${t2.body?.data?.status} / 记录数=${rd.body?.data?.takeRecords?.length}`,
    t1.status === 200 && giveup.body?.data?.status === 'PENDING' && t2.status === 200
      && rd.body?.data?.takeRecords?.length === 2);

  // T15 普通用户调用接单接口
  r = await call('POST', `/api/orders/${createdId}/take`, { token: userA });
  record('T15', '普通用户调用接单接口', '403 仅跑腿员', `${r.status} ${r.body?.message}`, r.status === 403);

  // T16 伪造签名凭证
  r = await call('GET', '/api/orders', { token: 'eyJ1aWQiOjF9.fake-signature' });
  record('T16', '伪造签名凭证', '401 凭证失效', `${r.status} ${r.body?.message}`, r.status === 401);

  // T17 伪装图片类型（声明 PNG 但内容为文本）
  r = await call('POST', '/api/upload', { token: userA, body: {
    filename: 'fake.png', mimeType: 'image/png', dataBase64: Buffer.from('not a real png').toString('base64')
  }});
  record('T17', '上传伪装 PNG 文件', '400 魔数校验失败', `${r.status} ${r.body?.message}`, r.status === 400);

  const ranAt = new Date().toLocaleString('zh-CN', { hour12: false });
  const defect = {
    id: 'D01',
    title: '放弃接单后重新接单返回 500',
    cause: 'take_records.order_id 建立全局 UNIQUE 约束，释放记录未清理导致新接单插入冲突',
    fix: '去掉表级 UNIQUE，改为部分唯一索引 idx_take_records_active（仅约束未完成的活跃记录），详情接口改为返回 takeRecords 历史数组',
    regression: 'T14',
  };
  fs.writeFileSync(resultsFile, JSON.stringify({ ranAt, total: cases.length, passed: cases.filter(c=>c.pass).length, cases, defect }, null, 2), 'utf8');
  const passed = cases.filter(c => c.pass).length;
  console.log(`=== 测试完成：${passed}/${cases.length} 通过；结果已写入 ${resultsFile} ===`);
  if (passed !== cases.length) process.exitCode = 1;
};

run().catch(err => { console.error('[FATAL]', err.message); process.exitCode = 1; });
