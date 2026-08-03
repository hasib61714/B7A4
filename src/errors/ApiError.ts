export interface ErrorDetail {
  path: string;
  message: string;
}

/**
 * Every error deliberately thrown by the application layer is an ApiError.
 * Anything else that reaches the global handler is treated as a 500.
 */
export class ApiError extends Error {
  public readonly statusCode: number;
  public readonly errorDetails: ErrorDetail[];
  public readonly isOperational: boolean;

  constructor(
    statusCode: number,
    message: string,
    errorDetails: ErrorDetail[] = [],
    stack = '',
  ) {
    super(message);
    this.statusCode = statusCode;
    this.errorDetails = errorDetails;
    this.isOperational = true;

    if (stack) {
      this.stack = stack;
    } else {
      Error.captureStackTrace(this, this.constructor);
    }

    Object.setPrototypeOf(this, ApiError.prototype);
  }
}

export default ApiError;
