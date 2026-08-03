import { z } from 'zod';
import { idParam, paginationQuery } from '../../shared/validators';

export const createPaymentSchema = z.object({
  body: z
    .object({
      bookingId: z.uuid({ message: 'bookingId must be a valid UUID' }),
      provider: z.enum(['STRIPE', 'SSLCOMMERZ'], {
        message: 'provider must be either STRIPE or SSLCOMMERZ',
      }),
    })
    .strict(),
});

export const confirmPaymentSchema = z.object({
  body: z
    .object({
      transactionId: z.string().trim().min(6, 'transactionId is required').max(64),
    })
    .strict(),
});

export const listPaymentSchema = z.object({
  query: paginationQuery.extend({
    status: z.enum(['PENDING', 'COMPLETED', 'FAILED', 'CANCELLED', 'REFUNDED']).optional(),
    provider: z.enum(['STRIPE', 'SSLCOMMERZ']).optional(),
    bookingId: z.uuid().optional(),
    from: z.iso.datetime().optional(),
    to: z.iso.datetime().optional(),
  }),
});

export const paymentIdSchema = z.object({ params: idParam() });

export const PaymentValidation = {
  createPaymentSchema,
  confirmPaymentSchema,
  listPaymentSchema,
  paymentIdSchema,
};
