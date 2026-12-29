const auth = require('../services/authService');
const orders = require('../services/orderService');
const uploadService = require('../services/uploadService');
const notifyService = require('../services/notifyService');
const { badRequest } = require('../utils/errors');

const idOf = (raw) => {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw badRequest('订单 id 必须为正整数');
  return id;
};

const routes = [
  {
    method: 'GET', path: '/api/health', auth: false,
    summary: '健康检查：返回服务与数据库可用状态',
    handler: (ctx) => ({
      status: 'ok',
      db: ctx.db.prepare('SELECT 1 AS ok').get().ok === 1 ? 'connected' : 'error',
      version: '1.0.0',
      time: new Date().toISOString(),
    }),
  },
  {
    method: 'POST', path: '/api/auth/login', auth: false,
    summary: '登录：用平台用户标识换取签名凭证并创建/更新用户',
    params: { openid: 'string', role: 'user|courier|admin', nickname: 'string' },
    handler: (ctx) => auth.login(ctx.db, ctx.body),
  },
  {
    method: 'GET', path: '/api/users/me', auth: true,
    summary: '读取当前登录用户身份',
    handler: (ctx) => {
      const u = ctx.db.prepare('SELECT * FROM users WHERE id = ?').get(ctx.user.id);
      return { id: u.id, role: u.role, nickname: u.nickname, createdAt: u.created_at };
    },
  },
  {
    method: 'GET', path: '/api/orders', auth: true,
    summary: '订单列表：按状态/角色筛选并分页，只返回有权查看的订单',
    params: { status: 'PENDING|ONGOING|COMPLETED|CANCELLED', role: 'published|taken', page: 'number', pageSize: 'number' },
    handler: (ctx) => orders.list(ctx.db, ctx.user, ctx.query),
  },
  {
    method: 'POST', path: '/api/orders', auth: true, roles: ['user', 'courier'],
    summary: '发布订单：校验必填字段、酬劳与图片标识，状态置为 PENDING',
    params: { title: 'string', type: 'string', pickup: 'string', destination: 'string', reward: 'number', contact: 'string', note: 'string', images: 'string[]' },
    handler: (ctx) => orders.publish(ctx.db, ctx.user, ctx.body),
  },
  {
    method: 'GET', path: '/api/orders/:id', auth: true,
    summary: '订单详情：仅发布者、接单者或管理员可查看',
    handler: (ctx) => orders.detail(ctx.db, ctx.user, idOf(ctx.params.id)),
  },
  {
    method: 'POST', path: '/api/orders/:id/take', auth: true, roles: ['courier'],
    summary: '接单：PENDING→ONGOING，事务内写订单、接单记录与站内通知',
    handler: (ctx) => orders.take(ctx.db, ctx.user, idOf(ctx.params.id)),
  },
  {
    method: 'POST', path: '/api/orders/:id/done', auth: true,
    summary: '标记完成：ONGOING→COMPLETED 并通知发布者',
    handler: (ctx) => orders.done(ctx.db, ctx.user, idOf(ctx.params.id)),
  },
  {
    method: 'POST', path: '/api/orders/:id/cancel', auth: true,
    summary: '取消订单：仅发布者本人，进行中取消须说明理由',
    params: { reason: 'string' },
    handler: (ctx) => orders.cancel(ctx.db, ctx.user, idOf(ctx.params.id), ctx.body.reason),
  },
  {
    method: 'POST', path: '/api/orders/:id/giveup', auth: true,
    summary: '放弃接单：ONGOING→PENDING，订单退回大厅',
    handler: (ctx) => orders.giveup(ctx.db, ctx.user, idOf(ctx.params.id)),
  },
  {
    method: 'POST', path: '/api/orders/:id/rate', auth: true,
    summary: '评价订单：仅发布者，1–5 分',
    params: { rating: '1..5', comment: 'string' },
    handler: (ctx) => orders.rate(ctx.db, ctx.user, idOf(ctx.params.id), ctx.body),
  },
  {
    method: 'DELETE', path: '/api/orders/:id', auth: true,
    summary: '删除订单：仅已完成或已取消且为本人/管理员',
    handler: (ctx) => orders.remove(ctx.db, ctx.user, idOf(ctx.params.id)),
  },
  {
    method: 'POST', path: '/api/upload', auth: true,
    summary: '图片上传：白名单 MIME、魔数校验、≤2MB、随机重命名',
    params: { filename: 'string', mimeType: 'image/*', dataBase64: 'string' },
    handler: (ctx) => uploadService.upload(ctx.db, ctx.user, ctx.body),
  },
  {
    method: 'GET', path: '/api/notifications', auth: true,
    summary: '站内通知列表：接单、完成、取消与放弃事件',
    handler: (ctx) => ({ items: notifyService.list(ctx.db, ctx.user) }),
  },
  {
    method: 'GET', path: '/api/stats', auth: true, roles: ['admin'],
    summary: '运营统计：仅管理员可访问',
    handler: (ctx) => orders.stats(ctx.db, ctx.user),
  },
];

function matchRoute(method, pathname) {
  for (const route of routes) {
    if (route.method !== method) continue;
    const rParts = route.path.split('/');
    const pParts = pathname.split('/');
    if (rParts.length !== pParts.length) continue;
    const params = {};
    let ok = true;
    for (let i = 0; i < rParts.length; i++) {
      if (rParts[i].startsWith(':')) params[rParts[i].slice(1)] = decodeURIComponent(pParts[i]);
      else if (rParts[i] !== pParts[i]) { ok = false; break; }
    }
    if (ok) return { route, params };
  }
  return null;
}

module.exports = { routes, matchRoute };
