import { ZodError } from 'zod';

export class HttpError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/** 校验请求体/查询参数，失败时抛出 400 */
export const validate = (schema, source = 'body') => (req, _res, next) => {
  const result = schema.safeParse(req[source]);
  if (!result.success) {
    return next(
      new HttpError(400, 'VALIDATION_ERROR', '参数校验失败', result.error.issues.map((i) => ({
        path: i.path.join('.'),
        message: i.message,
      }))),
    );
  }
  req.valid = { ...(req.valid || {}), [source]: result.data };
  next();
};

export function notFound(req, _res, next) {
  next(new HttpError(404, 'NOT_FOUND', `接口不存在：${req.method} ${req.path}`));
}

export function errorHandler(err, _req, res, _next) {
  if (err instanceof ZodError) {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: '参数校验失败' } });
  }
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: { code: 'BAD_JSON', message: '请求体不是合法 JSON' } });
  }
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ error: { code: 'PAYLOAD_TOO_LARGE', message: '请求体过大' } });
  }
  const status = err instanceof HttpError ? err.status : 500;
  if (status >= 500) console.error(err);
  res.status(status).json({
    error: {
      code: err.code || 'INTERNAL_ERROR',
      // 生产环境不向客户端泄露内部异常栈
      message: status >= 500 ? '服务器内部错误' : err.message,
      details: err.details,
    },
  });
}
