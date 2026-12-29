const path = require('node:path');

const ROOT = path.join(__dirname, '..');

module.exports = {
  host: process.env.HOST || '127.0.0.1',
  port: Number(process.env.PORT || 38080),
  dbPath: process.env.DB_PATH || path.join(ROOT, 'data', 'campus.db'),
  uploadDir: process.env.UPLOAD_DIR || path.join(ROOT, 'uploads'),
  tokenSecret: process.env.TOKEN_SECRET || 'campus-errand-local-dev-secret-change-in-prod',
  tokenTtlSec: Number(process.env.TOKEN_TTL || 86400),
  maxUploadBytes: 2 * 1024 * 1024,
  maxBodyBytes: 3 * 1024 * 1024,
  rateLimit: { windowMs: 60000, max: 180 },
  root: ROOT,
};
