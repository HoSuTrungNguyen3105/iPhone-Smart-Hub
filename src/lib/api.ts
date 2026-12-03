/**
 * API client — nói chuyện với server Express (dữ liệu lưu trên MongoDB,
 * hoặc FileStore khi dev chưa cấu hình MONGODB_URI).
 *
 * Mọi response của server đều theo envelope chuẩn:
 *   { status: true, code: 200, msg: "success", data: <payload> }
 *   { status: false, code: <mã lỗi>, msg: <thông báo>, data: [] }
 * Client tự unwrap: thành công trả `data`, lỗi ném ApiError(code, msg).
 * Phiên đăng nhập là cookie JWT (credentials: 'include').
 */
export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

let onUnauthorized: (() => void) | null = null;
export const setUnauthorizedHandler = (fn: () => void) => (onUnauthorized = fn);

const API_BASE = '/api';

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      credentials: 'include',
      headers: body !== undefined ? { 'content-type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'Cannot reach the server. Start it with `npm run dev` in the server folder (or check your connection).');
  }
  let env: any = null;
  try {
    env = await res.json();
  } catch {
    /* non-JSON response */
  }
  if (env && typeof env === 'object' && 'status' in env && 'data' in env) {
    if (env.status) return env.data as T;
    const err = new ApiError(Number(env.code) || res.status, String(env.msg || 'Request failed'));
    if (err.status === 401 && !path.startsWith('/auth/login')) onUnauthorized?.();
    throw err;
  }
  if (!res.ok) {
    const err = new ApiError(res.status, env?.error || `Request failed (${res.status})`);
    if (res.status === 401 && !path.startsWith('/auth/login')) onUnauthorized?.();
    throw err;
  }
  return env as T;
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body ?? {}),
  put: <T>(path: string, body?: unknown) => request<T>('PUT', path, body ?? {}),
  patch: <T>(path: string, body?: unknown) => request<T>('PATCH', path, body ?? {}),
  del: <T>(path: string) => request<T>('DELETE', path),
};

/* ------------------------- trigger URL (?run=) ------------------------ */
let runToken = '';
export const setRunToken = (t: string) => (runToken = t || '');

function appBase(): string {
  const p = location.pathname.replace(/[^/]*$/, '');
  return `${location.origin}${p || '/'}`;
}
export function triggerUrl(workflowId = '<WORKFLOW_ID>'): string {
  return `${appBase()}?run=${encodeURIComponent(workflowId)}&token=${runToken}`;
}
