const { forbidden } = require('../utils/errors');

function list(db, user) {
  if (user.role === 'admin') throw forbidden('管理员站内通知视图未启用');
  const rows = db.prepare(`SELECT id, order_id, event, content, created_at
    FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 50`).all(user.id);
  return rows.map(r => ({
    id: r.id,
    orderId: r.order_id,
    event: r.event,
    content: r.content,
    createdAt: r.created_at,
  }));
}

module.exports = { list };
