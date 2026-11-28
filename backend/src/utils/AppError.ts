// A predictable, throwable error for expected failure cases (validation,
// not-found, forbidden, etc). Anything thrown as AppError is treated as
// "operational" - safe to show its message to the client. Anything else
// (a bug, a DB driver error, etc) is NOT an AppError, gets logged in full,
// and the client only ever sees a generic message (see errorHandler.ts).

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly isOperational = true;

  constructor(message: string, statusCode: number) {
    super(message);
    this.statusCode = statusCode;
    Object.setPrototypeOf(this, AppError.prototype);
    Error.captureStackTrace(this, this.constructor);
  }

  static badRequest(message = "Bad request") {
    return new AppError(message, 400);
  }

  static unauthorized(message = "Unauthorized") {
    return new AppError(message, 401);
  }

  static forbidden(message = "Forbidden") {
    return new AppError(message, 403);
  }

  static notFound(message = "Resource not found") {
    return new AppError(message, 404);
  }

  static conflict(message = "Conflict") {
    return new AppError(message, 409);
  }

  static tooManyRequests(message = "Too many requests") {
    return new AppError(message, 429);
  }

  static badGateway(message = "Bad gateway") {
    return new AppError(message, 502);
  }

  static serviceUnavailable(message = "Service temporarily unavailable") {
    return new AppError(message, 503);
  }
}
