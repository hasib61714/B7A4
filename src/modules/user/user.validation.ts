import { z } from 'zod';
import { phoneSchema } from '../../shared/validators';

export const updateProfileSchema = z.object({
  body: z
    .object({
      name: z.string().trim().min(2).max(100).optional(),
      phone: phoneSchema.optional(),
      address: z.string().trim().max(255).optional(),
      city: z.string().trim().max(80).optional(),
      avatarUrl: z.url({ message: 'avatarUrl must be a valid URL' }).optional(),
    })
    .strict()
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided',
    }),
});

export const UserValidation = { updateProfileSchema };
