class AppError extends Error {
  constructor(status, message, code) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code || status;
  }
}

const badRequest = (msg) => new AppError(400, msg, 400);
const unauthorized = (msg = '未登录或凭证已失效') => new AppError(401, msg, 401);
const forbidden = (msg = '无权限执行该操作') => new AppError(403, msg, 403);
const notFound = (msg = '资源不存在') => new AppError(404, msg, 404);

module.exports = { AppError, badRequest, unauthorized, forbidden, notFound };
