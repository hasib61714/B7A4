import { z } from 'zod';
import { idParam, paginationQuery } from '../../shared/validators';

const nameField = z.string().trim().min(2, 'Category name must be at least 2 characters').max(80);

export const createCategorySchema = z.object({
  body: z
    .object({
      name: nameField,
      description: z.string().trim().max(500).optional(),
      icon: z.string().trim().max(80).optional(),
      isActive: z.boolean().optional(),
    })
    .strict(),
});

export const updateCategorySchema = z.object({
  params: idParam(),
  body: z
    .object({
      name: nameField.optional(),
      description: z.string().trim().max(500).optional(),
      icon: z.string().trim().max(80).optional(),
      isActive: z.boolean().optional(),
    })
    .strict()
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided',
    }),
});

export const listCategorySchema = z.object({
  query: paginationQuery.extend({
    searchTerm: z.string().trim().max(80).optional(),
    isActive: z
      .enum(['true', 'false'])
      .transform((value) => value === 'true')
      .optional(),
  }),
});

export const categoryIdSchema = z.object({ params: idParam() });

export const CategoryValidation = {
  createCategorySchema,
  updateCategorySchema,
  listCategorySchema,
  categoryIdSchema,
};
