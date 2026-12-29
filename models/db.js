const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const SCHEMA = `
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  openid TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK(role IN ('user','courier','admin')),
  nickname TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  publisher_id INTEGER NOT NULL REFERENCES users(id),
  title TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL,
  pickup TEXT NOT NULL,
  destination TEXT NOT NULL,
  reward REAL NOT NULL CHECK(reward > 0),
  contact TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  images TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL CHECK(status IN ('PENDING','ONGOING','COMPLETED','CANCELLED')),
  taker_id INTEGER REFERENCES users(id),
  rating INTEGER CHECK(rating IS NULL OR rating BETWEEN 1 AND 5),
  comment TEXT NOT NULL DEFAULT '',
  cancel_reason TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS take_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  taker_id INTEGER NOT NULL REFERENCES users(id),
  taken_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  finished_at TEXT,
  released_at TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_take_records_active
  ON take_records(order_id) WHERE released_at IS NULL AND finished_at IS NULL;
CREATE TABLE IF NOT EXISTS uploads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  file_id TEXT NOT NULL UNIQUE,
  owner_id INTEGER NOT NULL REFERENCES users(id),
  original_name TEXT NOT NULL,
  stored_name TEXT NOT NULL UNIQUE,
  mime_type TEXT NOT NULL,
  size INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  order_id INTEGER NOT NULL REFERENCES orders(id),
  event TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_orders_status_created ON orders(status, created_at);
CREATE INDEX IF NOT EXISTS idx_orders_publisher ON orders(publisher_id);
CREATE INDEX IF NOT EXISTS idx_take_records_taker ON take_records(taker_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, created_at);
`;

function seed(db) {
  const total = db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
  if (total > 0) return;
  db.exec('BEGIN IMMEDIATE');
  try {
    const addUser = db.prepare('INSERT INTO users (openid, role, nickname) VALUES (?, ?, ?)');
    addUser.run('wx-openid-publisher-001', 'user', '校园同学');
    addUser.run('wx-openid-publisher-002', 'user', '测试同学');
    addUser.run('wx-openid-courier-001', 'courier', '跑腿小王');
    addUser.run('wx-openid-admin-001', 'admin', '系统管理员');
    const addOrder = db.prepare(`INSERT INTO orders
      (publisher_id, title, type, pickup, destination, reward, contact, note, status, taker_id, rating, comment, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now','localtime'), datetime('now','localtime'))`);
    addOrder.run(1, '取中通快递', '快递', '菜鸟驿站', '三号宿舍楼', 6.0, '13800000001', '一个中通包裹', 'PENDING', null, null, '');
    addOrder.run(2, '午餐带饭', '外卖', '南门食堂', '图书馆', 5.0, '13800000002', '不要辣', 'ONGOING', 3, null, '');
    addOrder.run(1, '代买矿泉水', '代买', '校园超市', '一号宿舍楼', 8.5, '13800000001', '两瓶矿泉水', 'COMPLETED', 3, 5, '送达及时，谢谢');
    db.prepare('INSERT INTO take_records (order_id, taker_id, taken_at) VALUES (?, ?, datetime(\'now\',\'localtime\'))').run(2, 3);
    db.prepare('INSERT INTO take_records (order_id, taker_id, taken_at, finished_at) VALUES (?, ?, datetime(\'now\',\'localtime\'), datetime(\'now\',\'localtime\'))').run(3, 3);
    db.prepare('INSERT INTO notifications (user_id, order_id, event, content) VALUES (?, ?, ?, ?)')
      .run(2, 2, 'TAKEN', '订单 #2 已被跑腿小王接单');
    db.prepare('INSERT INTO notifications (user_id, order_id, event, content) VALUES (?, ?, ?, ?)')
      .run(1, 3, 'DONE', '订单 #3 已完成，请及时确认并评价');
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function initDb(dbPath) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec(SCHEMA);
  seed(db);
  return db;
}

function publicUser(row) {
  if (!row) return null;
  return { id: row.id, role: row.role, nickname: row.nickname, createdAt: row.created_at };
}

module.exports = { initDb, publicUser, SCHEMA };
