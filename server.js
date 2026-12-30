const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const config = require('./config');
const { initDb } = require('./models/db');
const { routes, matchRoute } = require('./routes/router');
const auth = require('./services/authService');
const { AppError } = require('./utils/errors');
const { ok, fail, send } = require('./utils/response');

const db = initDb(config.dbPath);
const hits = new Map();
const requestLogs = [];

function rateLimit(ip) {
  const now = Date.now();
  const entry = hits.get(ip) || { count: 0, resetAt: now + config.rateLimit.windowMs };
  if (now > entry.resetAt) { entry.count = 0; entry.resetAt = now + config.rateLimit.windowMs; }
  entry.count += 1;
  hits.set(ip, entry);
  return entry.count <= config.rateLimit.max;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > config.maxBodyBytes) reject(new AppError(413, '请求体过大', 413));
      else chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { reject(new AppError(400, '请求体不是合法 JSON', 400)); }
    });
    req.on('error', reject);
  });
}

const STATIC_MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
  '.svg': 'image/svg+xml', '.json': 'application/json; charset=utf-8',
};

function serveStatic(res, filePath) {
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) return false;
  res.writeHead(200, {
    'Content-Type': STATIC_MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
    'Cache-Control': 'no-store',
  });
  fs.createReadStream(filePath).pipe(res);
  return true;
}

const server = http.createServer(async (req, res) => {
  const started = Date.now();
  const url = new URL(req.url, `http://${req.headers.host || '127.0.0.1'}`);
  const pathname = url.pathname;
  const ip = req.socket.remoteAddress || 'unknown';
  const statusOf = (code) => {
    const line = `[${new Date().toLocaleTimeString('zh-CN', { hour12: false })}] ${req.method.padEnd(6)} ${pathname.padEnd(28)} ${code} ${Date.now() - started}ms`;
    console.log(line);
    requestLogs.push(line);
    if (requestLogs.length > 40) requestLogs.shift();
  };
  try {
    if (!rateLimit(ip)) {
      statusOf(429);
      return fail(res, 429, '请求过于频繁，请稍后再试', 429);
    }
    if (pathname === '/' || pathname === '/index.html') {
      if (serveStatic(res, path.join(config.root, 'docs', 'console.html'))) { statusOf(200); return; }
    }
    if (pathname.startsWith('/uploads/')) {
      const name = path.basename(pathname.slice('/uploads/'.length));
      if (serveStatic(res, path.join(config.uploadDir, name))) { statusOf(200); return; }
    }
    if (pathname === '/api/docs') {
      statusOf(200);
      return ok(res, routes.map(r => ({ method: r.method, path: r.path, auth: r.auth, roles: r.roles || [], summary: r.summary, params: r.params || {} })));
    }
    if (pathname === '/api/schema') {
      statusOf(200);
      return ok(res, {
        schema: require('./models/db').SCHEMA,
        tables: ['users', 'orders', 'take_records', 'uploads', 'notifications'],
        transitions: require('./services/orderService').TRANSITIONS,
      });
    }
    if (pathname === '/api/db-preview') {
      statusOf(200);
      return ok(res, {
        users: db.prepare('SELECT id, openid, role, nickname, created_at FROM users ORDER BY id').all(),
        orders: db.prepare('SELECT id, title, pickup, destination, reward, status, publisher_id, taker_id FROM orders ORDER BY id DESC LIMIT 10').all(),
        takeRecords: db.prepare('SELECT * FROM take_records ORDER BY id DESC LIMIT 10').all(),
        counts: {
          users: db.prepare('SELECT COUNT(*) AS n FROM users').get().n,
          orders: db.prepare('SELECT COUNT(*) AS n FROM orders').get().n,
          takeRecords: db.prepare('SELECT COUNT(*) AS n FROM take_records').get().n,
          notifications: db.prepare('SELECT COUNT(*) AS n FROM notifications').get().n,
          uploads: db.prepare('SELECT COUNT(*) AS n FROM uploads').get().n,
        },
      });
    }
    if (pathname === '/api/logs') {
      statusOf(200);
      return ok(res, requestLogs.slice(-30));
    }
    if (pathname === '/api/test-results') {
      statusOf(200);
      const file = path.join(config.root, 'tests', 'results.json');
      return ok(res, fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { cases: [], ranAt: null });
    }

    const found = matchRoute(req.method, pathname);
    if (!found) { statusOf(404); return fail(res, 404, '接口不存在', 404); }
    const { route, params } = found;
    const body = (req.method === 'POST' || req.method === 'PUT' || req.method === 'DELETE') ? await readBody(req) : {};
    let user = null;
    if (route.auth) user = auth.authenticate(db, req);
    auth.requireRoles(user, route.roles);
    const data = route.handler({ db, user, params, body, query: Object.fromEntries(url.searchParams) });
    statusOf(200);
    return ok(res, data);
  } catch (err) {
    const status = err instanceof AppError ? err.status : 500;
    const message = err instanceof AppError ? err.message : '服务器内部错误';
    if (status === 500) console.error('[ERROR]', err.message);
    statusOf(status);
    return fail(res, status, message);
  }
});

server.listen(config.port, config.host, () => {
  console.log('==================================================');
  console.log(' 校园跑腿小程序后端服务已启动 (Node.js + SQLite)');
  console.log(` 地址: http://${config.host}:${config.port}`);
  console.log(` 数据库: ${config.dbPath}`);
  console.log(` 健康检查: http://${config.host}:${config.port}/api/health`);
  console.log(` 接口文档面板: http://${config.host}:${config.port}/`);
  console.log('==================================================');
});
