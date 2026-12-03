/**
 * Chuẩn response cho toàn bộ API:
 *   thành công: { status: true,  code: <http>, msg: "success", data: <payload> }
 *   lỗi:        { status: false, code: <http>, msg: <message>,  data: [] }
 * Middleware này bọc res.json một lần duy nhất — mọi handler cứ res.json(payload)
 * như cũ, lỗi cứ res.json({ error }) như cũ, envelope sẽ tự chuẩn hoá.
 */
export function envelope(req, res, next) {
  const origJson = res.json.bind(res);
  res.json = (body) => {
    if (body && typeof body === 'object' && 'status' in body && 'code' in body && 'msg' in body && 'data' in body) {
      return origJson(body); // already an envelope
    }
    const code = res.statusCode || 200;
    if (code >= 400) {
      const msg = (body && typeof body === 'object' && (body.error || body.message)) || 'Request failed';
      return origJson({ status: false, code, msg: String(msg), data: [] });
    }
    return origJson({ status: true, code, msg: 'success', data: body ?? [] });
  };
  next();
}

/** Gửi lỗi theo envelope (dùng ở những chỗ không đi qua res.json đã bọc). */
export function sendError(res, code, msg) {
  return res.status(code).json({ status: false, code, msg, data: [] });
}
