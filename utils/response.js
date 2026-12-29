function send(res, status, code, message, data = null) {
  const body = JSON.stringify({ code, message, data });
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

const ok = (res, data = null, status = 200) => send(res, status, 0, 'ok', data);
const fail = (res, status, message, code = status) => send(res, status, code, message, null);

module.exports = { send, ok, fail };
