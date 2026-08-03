import { Prisma } from '../generated/prisma/client';
import { httpStatus } from '../shared/httpStatus';
import type { NormalisedError } from './handleZodError';

const targetFields = (meta: unknown): string[] => {
  const target = (meta as { target?: unknown } | undefined)?.target;
  if (Array.isArray(target)) return target.map(String);
  if (typeof target === 'string') return [target];
  return [];
};

/**
 * Maps Prisma's error codes onto meaningful HTTP responses instead of leaking
 * database internals to the client.
 * @see https://www.prisma.io/docs/orm/reference/error-reference
 */
export const handlePrismaKnownError = (
  error: Prisma.PrismaClientKnownRequestError,
): NormalisedError => {
  switch (error.code) {
    case 'P2000':
      return {
        statusCode: httpStatus.BAD_REQUEST,
        message: 'The provided value is too long for this field',
        errorDetails: [{ path: '', message: error.message }],
      };

    case 'P2002': {
      const fields = targetFields(error.meta);
      const label = fields.length ? fields.join(', ') : 'field';
      return {
        statusCode: httpStatus.CONFLICT,
        message: `A record with this ${label} already exists`,
        errorDetails: fields.length
          ? fields.map((field) => ({ path: field, message: `${field} must be unique` }))
          : [{ path: '', message: 'Duplicate value' }],
      };
    }

    case 'P2003':
      return {
        statusCode: httpStatus.BAD_REQUEST,
        message: 'Related record not found - foreign key constraint failed',
        errorDetails: [
          {
            path: String((error.meta as { field_name?: string } | undefined)?.field_name ?? ''),
            message: 'Referenced record does not exist',
          },
        ],
      };

    case 'P2014':
      return {
        statusCode: httpStatus.CONFLICT,
        message: 'This change would break a required relation between records',
        errorDetails: [{ path: '', message: error.message }],
      };

    case 'P2025':
      return {
        statusCode: httpStatus.NOT_FOUND,
        message:
          (error.meta as { cause?: string } | undefined)?.cause ?? 'Requested record was not found',
        errorDetails: [{ path: '', message: 'Record not found' }],
      };

    default:
      return {
        statusCode: httpStatus.BAD_REQUEST,
        message: 'Database request failed',
        errorDetails: [{ path: '', message: `${error.code}: ${error.message}` }],
      };
  }
};

export const handlePrismaValidationError = (
  error: Prisma.PrismaClientValidationError,
): NormalisedError => ({
  statusCode: httpStatus.BAD_REQUEST,
  message: 'Invalid data was sent to the database layer',
  errorDetails: [{ path: '', message: error.message.split('\n').filter(Boolean).pop() ?? '' }],
});
