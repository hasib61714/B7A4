import type { ZodError } from 'zod';
import { httpStatus } from '../shared/httpStatus';
import type { ErrorDetail } from './ApiError';

export interface NormalisedError {
  statusCode: number;
  message: string;
  errorDetails: ErrorDetail[];
}

/**
 * Turns a Zod validation failure into the platform-wide error envelope.
 * The leading `body` / `query` / `params` segment is kept so the client knows
 * *where* the offending field lives.
 */
export const handleZodError = (error: ZodError): NormalisedError => {
  const errorDetails: ErrorDetail[] = error.issues.map((issue) => ({
    path: issue.path.join('.'),
    message: issue.message,
  }));

  return {
    statusCode: httpStatus.BAD_REQUEST,
    message: 'Validation failed',
    errorDetails,
  };
};
