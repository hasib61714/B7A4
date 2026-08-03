import type { ErrorRequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import { ZodError } from 'zod';
import { config } from '../config';
import ApiError, { type ErrorDetail } from '../errors/ApiError';
import {
  handlePrismaKnownError,
  handlePrismaValidationError,
} from '../errors/handlePrismaError';
import { handleZodError } from '../errors/handleZodError';
import { Prisma } from '../generated/prisma/client';
import { httpStatus } from '../shared/httpStatus';
import { logger } from '../shared/logger';

/**
 * The single exit point for every failure in the API. Whatever is thrown, the
 * client always receives the same JSON envelope:
 *   { success: false, message, errorDetails, stack? }
 */
export const globalErrorHandler: ErrorRequestHandler = (error, req, res, _next) => {
  let statusCode: number = httpStatus.INTERNAL_SERVER_ERROR;
  let message = 'Something went wrong';
  let errorDetails: ErrorDetail[] = [];

  if (error instanceof ZodError) {
    ({ statusCode, message, errorDetails } = handleZodError(error));
  } else if (error instanceof Prisma.PrismaClientKnownRequestError) {
    ({ statusCode, message, errorDetails } = handlePrismaKnownError(error));
  } else if (error instanceof Prisma.PrismaClientValidationError) {
    ({ statusCode, message, errorDetails } = handlePrismaValidationError(error));
  } else if (error instanceof Prisma.PrismaClientInitializationError) {
    statusCode = httpStatus.SERVICE_UNAVAILABLE;
    message = 'Database connection could not be established';
    errorDetails = [{ path: '', message: error.message }];
  } else if (error instanceof ApiError) {
    statusCode = error.statusCode;
    message = error.message;
    errorDetails = error.errorDetails.length
      ? error.errorDetails
      : [{ path: '', message: error.message }];
  } else if (error instanceof jwt.JsonWebTokenError) {
    statusCode = httpStatus.UNAUTHORIZED;
    message = 'Invalid authentication token';
    errorDetails = [{ path: '', message: error.message }];
  } else if (error instanceof SyntaxError && 'body' in error) {
    statusCode = httpStatus.BAD_REQUEST;
    message = 'Request body contains malformed JSON';
    errorDetails = [{ path: 'body', message: error.message }];
  } else if (error instanceof Error) {
    message = error.message || message;
    errorDetails = [{ path: '', message: error.message }];
  }

  if (statusCode >= httpStatus.INTERNAL_SERVER_ERROR) {
    logger.error(`${req.method} ${req.originalUrl} -> ${message}`, {
      stack: error instanceof Error ? error.stack : undefined,
    });
  }

  res.status(statusCode).json({
    success: false,
    statusCode,
    message,
    errorDetails,
    ...(config.isProduction ? {} : { stack: error instanceof Error ? error.stack : undefined }),
  });
};

export default globalErrorHandler;
