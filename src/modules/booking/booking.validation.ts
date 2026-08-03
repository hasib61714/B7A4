import { z } from 'zod';
import { futureDateTime, idParam, paginationQuery, phoneSchema } from '../../shared/validators';

const bookingStatus = z.enum([
  'REQUESTED',
  'ACCEPTED',
  'DECLINED',
  'PAID',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELLED',
]);

export const createBookingSchema = z.object({
  body: z
    .object({
      serviceId: z.uuid({ message: 'serviceId must be a valid UUID' }),
      scheduledAt: futureDateTime,
      address: z.string().trim().min(5, 'Address must be at least 5 characters').max(255),
      city: z.string().trim().max(80).optional(),
      phone: phoneSchema.optional(),
      notes: z.string().trim().max(1000).optional(),
    })
    .strict(),
});

export const listBookingSchema = z.object({
  query: paginationQuery.extend({
    status: bookingStatus.optional(),
    categoryId: z.uuid().optional(),
    from: z.iso.datetime({ message: 'from must be an ISO 8601 date-time' }).optional(),
    to: z.iso.datetime({ message: 'to must be an ISO 8601 date-time' }).optional(),
    searchTerm: z.string().trim().max(120).optional(),
  }),
});

export const bookingIdSchema = z.object({ params: idParam() });

export const cancelBookingSchema = z.object({
  params: idParam(),
  body: z
    .object({ cancelReason: z.string().trim().min(3).max(255).optional() })
    .strict()
    .optional(),
});

/**
 * Technician-side transition. `DECLINED` is the only action that carries a
 * reason, and it is required so the customer gets an explanation.
 */
export const updateBookingStatusSchema = z.object({
  params: idParam(),
  body: z
    .object({
      status: z.enum(['ACCEPTED', 'DECLINED', 'IN_PROGRESS', 'COMPLETED']),
      declineReason: z.string().trim().min(3).max(255).optional(),
    })
    .strict()
    .refine((data) => data.status !== 'DECLINED' || Boolean(data.declineReason), {
      message: 'declineReason is required when declining a booking',
      path: ['declineReason'],
    }),
});

export const BookingValidation = {
  createBookingSchema,
  listBookingSchema,
  bookingIdSchema,
  cancelBookingSchema,
  updateBookingStatusSchema,
};
