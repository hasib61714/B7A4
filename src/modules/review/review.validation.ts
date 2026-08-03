import { z } from 'zod';
import { idParam, paginationQuery } from '../../shared/validators';

export const createReviewSchema = z.object({
  body: z
    .object({
      bookingId: z.uuid({ message: 'bookingId must be a valid UUID' }),
      rating: z
        .number()
        .int('Rating must be a whole number')
        .min(1, 'Rating must be between 1 and 5')
        .max(5, 'Rating must be between 1 and 5'),
      comment: z.string().trim().max(1000).optional(),
    })
    .strict(),
});

export const updateReviewSchema = z.object({
  params: idParam(),
  body: z
    .object({
      rating: z.number().int().min(1).max(5).optional(),
      comment: z.string().trim().max(1000).optional(),
    })
    .strict()
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided',
    }),
});

export const listReviewSchema = z.object({
  query: paginationQuery.extend({
    technicianId: z.uuid().optional(),
    rating: z.coerce.number().int().min(1).max(5).optional(),
  }),
});

export const reviewIdSchema = z.object({ params: idParam() });

export const ReviewValidation = {
  createReviewSchema,
  updateReviewSchema,
  listReviewSchema,
  reviewIdSchema,
};
