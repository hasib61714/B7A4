import { z } from 'zod';
import { idParam, paginationQuery } from '../../shared/validators';

export const listUsersSchema = z.object({
  query: paginationQuery.extend({
    searchTerm: z.string().trim().max(120).optional(),
    role: z.enum(['CUSTOMER', 'TECHNICIAN', 'ADMIN']).optional(),
    status: z.enum(['ACTIVE', 'BANNED']).optional(),
  }),
});

export const updateUserStatusSchema = z.object({
  params: idParam(),
  body: z
    .object({
      status: z.enum(['ACTIVE', 'BANNED'], { message: 'status must be ACTIVE or BANNED' }),
    })
    .strict(),
});

export const verifyTechnicianSchema = z.object({
  params: idParam(),
  body: z.object({ isVerified: z.boolean() }).strict(),
});

export const userIdSchema = z.object({ params: idParam() });

export const AdminValidation = {
  listUsersSchema,
  updateUserStatusSchema,
  verifyTechnicianSchema,
  userIdSchema,
};
