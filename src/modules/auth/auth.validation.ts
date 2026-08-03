import { z } from 'zod';
import { emailSchema, passwordSchema, phoneSchema } from '../../shared/validators';

const registerBody = z
  .object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
    email: emailSchema,
    password: passwordSchema,
    // ADMIN is intentionally absent: admins are provisioned by seed, never self-registered.
    role: z.enum(['CUSTOMER', 'TECHNICIAN']).default('CUSTOMER'),
    phone: phoneSchema.optional(),
    address: z.string().trim().max(255).optional(),
    city: z.string().trim().max(80).optional(),

    // Technician-only onboarding fields.
    bio: z.string().trim().max(1000).optional(),
    experienceYears: z.number().int().min(0).max(70).optional(),
    hourlyRate: z.number().nonnegative().max(1_000_000).optional(),
    skills: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
  })
  .strict();

export const registerSchema = z.object({ body: registerBody });

export const loginSchema = z.object({
  body: z
    .object({
      email: emailSchema,
      password: z.string().min(1, 'Password is required'),
    })
    .strict(),
});

export const refreshTokenSchema = z.object({
  body: z.object({ refreshToken: z.string().min(10).optional() }).strict().optional(),
  cookies: z.object({ refreshToken: z.string().optional() }).loose().optional(),
});

export const changePasswordSchema = z.object({
  body: z
    .object({
      oldPassword: z.string().min(1, 'Current password is required'),
      newPassword: passwordSchema,
    })
    .strict()
    .refine((data) => data.oldPassword !== data.newPassword, {
      message: 'New password must be different from the current password',
      path: ['newPassword'],
    }),
});

export type RegisterPayload = z.infer<typeof registerBody>;
export type LoginPayload = z.infer<typeof loginSchema>['body'];

export const AuthValidation = {
  registerSchema,
  loginSchema,
  refreshTokenSchema,
  changePasswordSchema,
};
