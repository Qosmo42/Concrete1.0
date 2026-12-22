export class ApiError extends Error {
  constructor(
    public readonly code: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export class RawResponseError extends Error {
  constructor(public readonly raw: unknown) {
    super("服务器返回异常");
    this.name = "RawResponseError";
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return "请求失败，请稍后重试";
}
