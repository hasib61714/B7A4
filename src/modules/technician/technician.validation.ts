import { z } from 'zod';
import { idParam, paginationQuery, phoneSchema, timeString } from '../../shared/validators';

const weekDay = z.enum([
  'SUNDAY',
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY',
]);

export const listTechniciansSchema = z.object({
  query: paginationQuery.extend({
    searchTerm: z.string().trim().max(120).optional(),
    city: z.string().trim().max(80).optional(),
    categoryId: z.uuid().optional(),
    minRating: z.coerce.number().min(0).max(5).optional(),
    maxRate: z.coerce.number().nonnegative().optional(),
    minRate: z.coerce.number().nonnegative().optional(),
    isAvailable: z
      .enum(['true', 'false'])
      .transform((value) => value === 'true')
      .optional(),
    isVerified: z
      .enum(['true', 'false'])
      .transform((value) => value === 'true')
      .optional(),
  }),
});

export const technicianIdSchema = z.object({ params: idParam() });

export const updateProfileSchema = z.object({
  body: z
    .object({
      name: z.string().trim().min(2).max(100).optional(),
      phone: phoneSchema.optional(),
      avatarUrl: z.url().optional(),
      bio: z.string().trim().max(1000).optional(),
      experienceYears: z.number().int().min(0).max(70).optional(),
      hourlyRate: z.number().nonnegative().max(1_000_000).optional(),
      city: z.string().trim().max(80).optional(),
      area: z.string().trim().max(120).optional(),
      address: z.string().trim().max(255).optional(),
      skills: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
      nationalIdNo: z.string().trim().max(50).optional(),
      isAvailable: z.boolean().optional(),
    })
    .strict()
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided',
    }),
});

const slot = z
  .object({
    dayOfWeek: weekDay,
    startTime: timeString,
    endTime: timeString,
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((data) => data.startTime < data.endTime, {
    message: 'startTime must be earlier than endTime',
    path: ['endTime'],
  });

export const updateAvailabilitySchema = z.object({
  body: z
    .object({
      // The full weekly schedule - this replaces any previously stored slots.
      slots: z.array(slot).max(50),
    })
    .strict(),
});

export const TechnicianValidation = {
  listTechniciansSchema,
  technicianIdSchema,
  updateProfileSchema,
  updateAvailabilitySchema,
};
