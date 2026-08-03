import { z } from 'zod';
import { idParam, paginationQuery } from '../../shared/validators';

export const createServiceSchema = z.object({
  body: z
    .object({
      categoryId: z.uuid({ message: 'categoryId must be a valid UUID' }),
      title: z.string().trim().min(3, 'Title must be at least 3 characters').max(120),
      description: z.string().trim().max(1000).optional(),
      price: z.number().positive('Price must be greater than 0').max(1_000_000),
      priceUnit: z.enum(['FIXED', 'HOURLY']).default('FIXED'),
      durationMinutes: z.number().int().min(15).max(1440).default(60),
      isActive: z.boolean().optional(),
    })
    .strict(),
});

export const updateServiceSchema = z.object({
  params: idParam(),
  body: z
    .object({
      categoryId: z.uuid().optional(),
      title: z.string().trim().min(3).max(120).optional(),
      description: z.string().trim().max(1000).optional(),
      price: z.number().positive().max(1_000_000).optional(),
      priceUnit: z.enum(['FIXED', 'HOURLY']).optional(),
      durationMinutes: z.number().int().min(15).max(1440).optional(),
      isActive: z.boolean().optional(),
    })
    .strict()
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided',
    }),
});

export const listServiceSchema = z.object({
  query: paginationQuery.extend({
    searchTerm: z.string().trim().max(120).optional(),
    categoryId: z.uuid().optional(),
    categorySlug: z.string().trim().max(80).optional(),
    technicianId: z.uuid().optional(),
    city: z.string().trim().max(80).optional(),
    minPrice: z.coerce.number().nonnegative().optional(),
    maxPrice: z.coerce.number().nonnegative().optional(),
    minRating: z.coerce.number().min(0).max(5).optional(),
    priceUnit: z.enum(['FIXED', 'HOURLY']).optional(),
  }),
});

export const serviceIdSchema = z.object({ params: idParam() });

export const ServiceValidation = {
  createServiceSchema,
  updateServiceSchema,
  listServiceSchema,
  serviceIdSchema,
};
