import { z } from 'zod';

/** Reusable primitives so validation messages stay consistent API-wide. */

export const idParam = (name = 'id') =>
  z.object({
    [name]: z.uuid({ message: `${name} must be a valid UUID` }),
  });

export const passwordSchema = z
  .string()
  .min(6, 'Password must be at least 6 characters')
  .max(64, 'Password must be at most 64 characters')
  .regex(/[A-Za-z]/, 'Password must contain at least one letter')
  .regex(/\d/, 'Password must contain at least one number');

/**
 * Trims and lower-cases *before* validating, so a stray leading space or a
 * capitalised domain is normalised rather than rejected.
 */
export const emailSchema = z
  .string({ message: 'Email is required' })
  .trim()
  .toLowerCase()
  .pipe(z.email({ message: 'A valid email address is required' }));

export const phoneSchema = z
  .string()
  .trim()
  .regex(/^\+?[0-9\-\s]{7,20}$/, 'Phone number format is invalid');

export const paginationQuery = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  sortBy: z.string().optional(),
  sortOrder: z.enum(['asc', 'desc']).optional(),
});

/** "HH:mm" in 24-hour format. */
export const timeString = z
  .string()
  .regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'Time must be in HH:mm 24-hour format');

export const futureDateTime = z
  .string()
  .refine((value) => !Number.isNaN(Date.parse(value)), 'Must be a valid ISO 8601 date-time')
  .refine((value) => new Date(value).getTime() > Date.now(), 'Date must be in the future');
