const config = require('../config');
const { publicUser } = require('../models/db');
const { sign, verify } = require('../utils/token');
const { badRequest, unauthorized, forbidden } = require('../utils/errors');

const ROLES = ['user', 'courier', 'admin'];

function login(db, body = {}) {
  const openid = String(body.openid || '').trim();
  const role = String(body.role || 'user').trim();
  const nickname = String(body.nickname || '校园同学').trim();
  if (!openid || openid.length < 4) throw badRequest('openid 不能为空且至少 4 个字符');
  if (!ROLES.includes(role)) throw badRequest('role 必须为 user、courier 或 admin');
  if (!nickname || nickname.length > 30) throw badRequest('nickname 长度须在 1 至 30 之间');

  const found = db.prepare('SELECT * FROM users WHERE openid = ?').get(openid);
  let user;
  if (found) {
    db.prepare('UPDATE users SET role = ?, nickname = ? WHERE id = ?').run(role, nickname, found.id);
    user = db.prepare('SELECT * FROM users WHERE id = ?').get(found.id);
  } else {
    const info = db.prepare('INSERT INTO users (openid, role, nickname) VALUES (?, ?, ?)').run(openid, role, nickname);
    user = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(info.lastInsertRowid));
  }
  const token = sign({ uid: user.id, role: user.role, openid: user.openid }, config.tokenSecret, config.tokenTtlSec);
  return { token, tokenType: 'Bearer', expiresIn: config.tokenTtlSec, user: publicUser(user) };
}

function authenticate(db, req) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) throw unauthorized();
  const payload = verify(header.slice(7).trim(), config.tokenSecret);
  if (!payload || !payload.uid) throw unauthorized();
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.uid);
  if (!user || user.role !== payload.role) throw unauthorized();
  return user;
}

function requireRoles(user, roles) {
  if (roles && !roles.includes(user.role)) throw forbidden('当前角色无权访问该接口');
}

module.exports = { login, authenticate, requireRoles, ROLES };
