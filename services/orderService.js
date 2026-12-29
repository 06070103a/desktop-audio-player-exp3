const { badRequest, forbidden, notFound } = require('../utils/errors');

const STATUSES = ['PENDING', 'ONGOING', 'COMPLETED', 'CANCELLED'];
const TRANSITIONS = {
  PENDING: { take: 'ONGOING', cancel: 'CANCELLED' },
  ONGOING: { done: 'COMPLETED', cancel: 'CANCELLED', giveup: 'PENDING' },
  COMPLETED: {},
  CANCELLED: {},
};

function formatOrder(row) {
  if (!row) return null;
  let images = [];
  try { images = JSON.parse(row.images || '[]'); } catch { images = []; }
  return {
    id: row.id,
    title: row.title,
    type: row.type,
    publisherId: row.publisher_id,
    pickup: row.pickup,
    destination: row.destination,
    reward: row.reward,
    contact: row.contact,
    note: row.note,
    images,
    status: row.status,
    takerId: row.taker_id,
    rating: row.rating,
    comment: row.comment,
    cancelReason: row.cancel_reason,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function parseImages(db, images) {
  if (images === undefined || images === null) return [];
  if (!Array.isArray(images)) throw badRequest('images 必须为文件标识数组');
  if (images.length > 3) throw badRequest('最多上传 3 张图片');
  for (const fileId of images) {
    const found = db.prepare('SELECT id FROM uploads WHERE file_id = ?').get(String(fileId));
    if (!found) throw badRequest('图片标识不合法，禁止写入任意外部链接');
  }
  return images;
}

function validateOrderInput(db, body) {
  const title = String(body.title || body.type || '').trim();
  const type = String(body.type || '其他').trim();
  const pickup = String(body.pickup || body.from || '').trim();
  const destination = String(body.destination || body.to || '').trim();
  const reward = Number(body.reward);
  const contact = String(body.contact || '').trim();
  const note = String(body.note || '').trim();
  if (!title || title.length > 80) throw badRequest('任务标题不能为空且不超过 80 字');
  if (!pickup || !destination) throw badRequest('取件地点与送达地点为必填项');
  if (!Number.isFinite(reward) || reward <= 0 || reward > 1000) throw badRequest('酬劳须为 0 至 1000 之间的数字');
  if (contact.length > 30 || note.length > 300) throw badRequest('联系方式或备注超长');
  return { title, type, pickup, destination, reward, contact, note, images: parseImages(db, body.images) };
}

function publish(db, user, body) {
  const d = validateOrderInput(db, body);
  const info = db.prepare(`INSERT INTO orders
    (publisher_id, title, type, pickup, destination, reward, contact, note, images, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING')`)
    .run(user.id, d.title, d.type, d.pickup, d.destination, d.reward, d.contact, d.note, JSON.stringify(d.images));
  return formatOrder(db.prepare('SELECT * FROM orders WHERE id = ?').get(Number(info.lastInsertRowid)));
}

function list(db, user, query = {}) {
  const where = [];
  const args = [];
  const status = String(query.status || '').trim();
  const role = String(query.role || '').trim();
  const page = Math.max(1, Number(query.page) || 1);
  const pageSize = Math.min(50, Math.max(1, Number(query.pageSize) || 10));
  if (status) {
    if (!STATUSES.includes(status)) throw badRequest('status 取值不合法');
    where.push('o.status = ?'); args.push(status);
  }
  if (role === 'published') { where.push('o.publisher_id = ?'); args.push(user.id); }
  else if (role === 'taken') { where.push('o.taker_id = ?'); args.push(user.id); }
  else if (user.role !== 'admin') {
    where.push('(o.publisher_id = ? OR o.taker_id = ? OR o.status = ?)');
    args.push(user.id, user.id, 'PENDING');
  }
  const clause = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const total = db.prepare(`SELECT COUNT(*) AS n FROM orders o ${clause}`).get(...args).n;
  const rows = db.prepare(`SELECT o.* FROM orders o ${clause} ORDER BY o.created_at DESC, o.id DESC LIMIT ? OFFSET ?`)
    .all(...args, pageSize, (page - 1) * pageSize);
  return { items: rows.map(formatOrder), page, pageSize, total };
}

function getOrderOrThrow(db, id) {
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
  if (!order) throw notFound('订单不存在');
  return order;
}

function canView(user, order) {
  return user.role === 'admin' || order.publisher_id === user.id || order.taker_id === user.id;
}

function detail(db, user, id) {
  const order = getOrderOrThrow(db, id);
  if (!canView(user, order)) throw forbidden('只能查看自己发布或接单的订单');
  const records = db.prepare('SELECT * FROM take_records WHERE order_id = ? ORDER BY id DESC').all(id);
  const notes = db.prepare('SELECT id, event, content, created_at FROM notifications WHERE user_id = ? AND order_id = ? ORDER BY id DESC')
    .all(user.id, id);
  return { order: formatOrder(order), takeRecords: records, notifications: notes };
}

function transition(db, user, id, action, check, mutate) {
  const order = getOrderOrThrow(db, id);
  check(user, order);
  const target = (TRANSITIONS[order.status] || {})[action];
  if (!target) throw badRequest(`状态 ${order.status} 不允许执行 ${action} 操作`);
  db.exec('BEGIN IMMEDIATE');
  try {
    const current = getOrderOrThrow(db, id);
    if (current.status !== order.status) throw badRequest('订单状态已被其他请求变更，请重试');
    mutate(db, user, current, target);
    db.prepare("UPDATE orders SET status = ?, updated_at = datetime('now','localtime') WHERE id = ?").run(target, id);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return formatOrder(getOrderOrThrow(db, id));
}

function notify(db, userId, orderId, event, content) {
  db.prepare('INSERT INTO notifications (user_id, order_id, event, content) VALUES (?, ?, ?, ?)')
    .run(userId, orderId, event, content);
}

function take(db, user, id) {
  return transition(db, user, id, 'take',
    (u, o) => {
      if (u.role !== 'courier') throw forbidden('仅跑腿员可接单');
      if (o.publisher_id === u.id) throw forbidden('不能接自己发布的订单');
    },
    (d, u, o) => {
      d.prepare("UPDATE orders SET taker_id = ? WHERE id = ?").run(u.id, o.id);
      d.prepare("INSERT INTO take_records (order_id, taker_id) VALUES (?, ?)").run(o.id, u.id);
      notify(d, o.publisher_id, o.id, 'TAKEN', `订单 #${o.id} 已被 ${u.nickname} 接单`);
    });
}

function done(db, user, id) {
  return transition(db, user, id, 'done',
    (u, o) => { if (o.taker_id !== u.id && u.role !== 'admin') throw forbidden('仅接单人或管理员可标记完成'); },
    (d, u, o) => {
      d.prepare("UPDATE take_records SET finished_at = datetime('now','localtime') WHERE order_id = ?").run(o.id);
      notify(d, o.publisher_id, o.id, 'DONE', `订单 #${o.id} 已完成，请及时确认并评价`);
    });
}

function cancel(db, user, id, reason = '') {
  return transition(db, user, id, 'cancel',
    (u, o) => {
      if (o.publisher_id !== u.id && u.role !== 'admin') throw forbidden('仅发布者本人或管理员可取消订单');
      if (o.status === 'ONGOING' && !String(reason || '').trim()) throw badRequest('已接单订单取消须说明理由');
    },
    (d, u, o) => {
      d.prepare("UPDATE orders SET cancel_reason = ? WHERE id = ?").run(String(reason || '').trim(), o.id);
      d.prepare("UPDATE take_records SET released_at = datetime('now','localtime') WHERE order_id = ?").run(o.id);
      if (o.taker_id) notify(d, o.taker_id, o.id, 'CANCELLED', `订单 #${o.id} 已取消，请留意接单状态`);
    });
}

function giveup(db, user, id) {
  return transition(db, user, id, 'giveup',
    (u, o) => { if (o.taker_id !== u.id && u.role !== 'admin') throw forbidden('仅接单人可放弃接单'); },
    (d, u, o) => {
      d.prepare("UPDATE orders SET taker_id = NULL WHERE id = ?").run(o.id);
      d.prepare("UPDATE take_records SET released_at = datetime('now','localtime') WHERE order_id = ?").run(o.id);
      notify(d, o.publisher_id, o.id, 'GIVEUP', `订单 #${o.id} 的跑腿员已放弃接单，重新进入待接单`);
    });
}

function rate(db, user, id, body = {}) {
  const order = getOrderOrThrow(db, id);
  if (order.publisher_id !== user.id) throw forbidden('仅发布者本人可评价订单');
  if (order.status !== 'COMPLETED') throw badRequest('仅已完成订单可评价');
  const rating = Number(body.rating);
  const comment = String(body.comment || '').trim();
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw badRequest('评分须为 1 至 5 的整数');
  if (comment.length > 200) throw badRequest('评语不超过 200 字');
  db.prepare("UPDATE orders SET rating = ?, comment = ?, updated_at = datetime('now','localtime') WHERE id = ?")
    .run(rating, comment, id);
  return formatOrder(getOrderOrThrow(db, id));
}

function remove(db, user, id) {
  const order = getOrderOrThrow(db, id);
  if (order.publisher_id !== user.id && user.role !== 'admin') throw forbidden('仅发布者或管理员可删除订单');
  if (!['COMPLETED', 'CANCELLED'].includes(order.status)) throw badRequest('仅已完成或已取消订单可删除');
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('DELETE FROM notifications WHERE order_id = ?').run(id);
    db.prepare('DELETE FROM take_records WHERE order_id = ?').run(id);
    db.prepare('DELETE FROM orders WHERE id = ?').run(id);
    db.exec('COMMIT');
  } catch (err) { db.exec('ROLLBACK'); throw err; }
  return { id: Number(id), deleted: true };
}

function stats(db, user) {
  if (user.role !== 'admin') throw forbidden('统计接口仅管理员可访问');
  const rows = db.prepare('SELECT status, COUNT(*) AS n FROM orders GROUP BY status').all();
  const byStatus = { PENDING: 0, ONGOING: 0, COMPLETED: 0, CANCELLED: 0 };
  rows.forEach(r => { byStatus[r.status] = r.n; });
  return { users: db.prepare('SELECT COUNT(*) AS n FROM users').get().n, orders: byStatus,
    takeRecords: db.prepare('SELECT COUNT(*) AS n FROM take_records').get().n };
}

module.exports = { STATUSES, TRANSITIONS, formatOrder, publish, list, detail, take, done, cancel, giveup, rate, remove, stats, notify };
