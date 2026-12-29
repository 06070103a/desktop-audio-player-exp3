const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const config = require('../config');
const { badRequest } = require('../utils/errors');

const ALLOWED = {
  'image/png': { ext: 'png', magic: (b) => b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) },
  'image/jpeg': { ext: 'jpg', magic: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  'image/gif': { ext: 'gif', magic: (b) => b.subarray(0, 6).toString('ascii').startsWith('GIF8') },
  'image/webp': { ext: 'webp', magic: (b) => b.subarray(0, 4).toString('ascii') === 'RIFF' && b.subarray(8, 12).toString('ascii') === 'WEBP' },
};

function upload(db, user, body = {}) {
  const mimeType = String(body.mimeType || '').toLowerCase();
  const rule = ALLOWED[mimeType];
  if (!rule) throw badRequest('仅支持 png、jpeg、gif、webp 图片格式');
  const data = Buffer.from(String(body.dataBase64 || ''), 'base64');
  if (data.length === 0) throw badRequest('文件内容为空');
  if (data.length > config.maxUploadBytes) throw badRequest('单张图片不能超过 2MB');
  if (!rule.magic(data)) throw badRequest('文件内容与声明的图片类型不一致');

  const fileId = crypto.randomUUID();
  const storedName = `${fileId}.${rule.ext}`;
  fs.mkdirSync(config.uploadDir, { recursive: true });
  fs.writeFileSync(path.join(config.uploadDir, storedName), data);
  db.prepare(`INSERT INTO uploads (file_id, owner_id, original_name, stored_name, mime_type, size)
    VALUES (?, ?, ?, ?, ?, ?)`)
    .run(fileId, user.id, String(body.filename || storedName).slice(0, 120), storedName, mimeType, data.length);
  return { fileId, url: '/uploads/' + storedName, mimeType, size: data.length };
}

function isValidFileId(db, fileId) {
  return !!db.prepare('SELECT id FROM uploads WHERE file_id = ?').get(fileId);
}

module.exports = { upload, isValidFileId, ALLOWED };
