/** 业务错误：由 Hono onError 统一转换为 { error } JSON 响应 */
export class AppError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'AppError';
  }

  static badRequest(message = '请求参数不合法') {
    return new AppError(400, message);
  }

  static unauthorized(message = '未登录或登录已过期') {
    return new AppError(401, message);
  }

  static forbidden(message = '无权访问') {
    return new AppError(403, message);
  }

  static notFound(message = '资源不存在') {
    return new AppError(404, message);
  }
}
