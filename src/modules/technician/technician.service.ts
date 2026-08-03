import ApiError from '../../errors/ApiError';
import type { Prisma } from '../../generated/prisma/client';
import type { WeekDay } from '../../generated/prisma/enums';
import { httpStatus } from '../../shared/httpStatus';
import { buildMeta, calculatePagination, type PaginationOptions } from '../../shared/pagination';
import { prisma } from '../../shared/prisma';

const SORTABLE = ['avgRating', 'hourlyRate', 'experienceYears', 'totalJobs', 'createdAt'];

const listSelect = {
  id: true,
  bio: true,
  experienceYears: true,
  hourlyRate: true,
  city: true,
  area: true,
  skills: true,
  isVerified: true,
  isAvailable: true,
  avgRating: true,
  totalReviews: true,
  totalJobs: true,
  createdAt: true,
  user: { select: { id: true, name: true, avatarUrl: true, city: true } },
  _count: { select: { services: true } },
} satisfies Prisma.TechnicianProfileSelect;

export interface TechnicianFilters {
  searchTerm?: string;
  city?: string;
  categoryId?: string;
  minRating?: number;
  minRate?: number;
  maxRate?: number;
  isAvailable?: boolean;
  isVerified?: boolean;
}

const buildWhere = (filters: TechnicianFilters): Prisma.TechnicianProfileWhereInput => {
  const conditions: Prisma.TechnicianProfileWhereInput[] = [
    // Banned accounts disappear from public discovery.
    { user: { status: 'ACTIVE' } },
  ];

  if (filters.searchTerm) {
    conditions.push({
      OR: [
        { user: { name: { contains: filters.searchTerm, mode: 'insensitive' } } },
        { bio: { contains: filters.searchTerm, mode: 'insensitive' } },
        { skills: { has: filters.searchTerm } },
        { services: { some: { title: { contains: filters.searchTerm, mode: 'insensitive' } } } },
      ],
    });
  }
  if (filters.city) conditions.push({ city: { contains: filters.city, mode: 'insensitive' } });
  if (filters.categoryId) {
    conditions.push({ services: { some: { categoryId: filters.categoryId, isActive: true } } });
  }
  if (filters.minRating !== undefined) conditions.push({ avgRating: { gte: filters.minRating } });
  if (filters.minRate !== undefined) conditions.push({ hourlyRate: { gte: filters.minRate } });
  if (filters.maxRate !== undefined) conditions.push({ hourlyRate: { lte: filters.maxRate } });
  if (filters.isAvailable !== undefined) conditions.push({ isAvailable: filters.isAvailable });
  if (filters.isVerified !== undefined) conditions.push({ isVerified: filters.isVerified });

  return { AND: conditions };
};

const list = async (filters: TechnicianFilters, options: PaginationOptions) => {
  const { page, limit, skip, sortBy, sortOrder } = calculatePagination(
    options,
    SORTABLE,
    'avgRating',
  );
  const where = buildWhere(filters);

  const [data, total] = await Promise.all([
    prisma.technicianProfile.findMany({
      where,
      skip,
      take: limit,
      orderBy: { [sortBy]: sortOrder },
      select: listSelect,
    }),
    prisma.technicianProfile.count({ where }),
  ]);

  return { data, meta: buildMeta(page, limit, total) };
};

/** Public technician page: profile + active services + availability + reviews. */
const getById = async (id: string) => {
  const technician = await prisma.technicianProfile.findFirst({
    where: { id, user: { status: 'ACTIVE' } },
    select: {
      ...listSelect,
      address: true,
      updatedAt: true,
      user: { select: { id: true, name: true, avatarUrl: true, city: true, email: true } },
      services: {
        where: { isActive: true },
        select: {
          id: true,
          title: true,
          description: true,
          price: true,
          priceUnit: true,
          durationMinutes: true,
          category: { select: { id: true, name: true, slug: true } },
        },
        orderBy: { price: 'asc' },
      },
      availability: {
        where: { isActive: true },
        select: { id: true, dayOfWeek: true, startTime: true, endTime: true },
        orderBy: { startTime: 'asc' },
      },
      reviews: {
        select: {
          id: true,
          rating: true,
          comment: true,
          createdAt: true,
          customer: { select: { id: true, name: true, avatarUrl: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 20,
      },
    },
  });

  if (!technician) throw new ApiError(httpStatus.NOT_FOUND, 'Technician not found');
  return technician;
};

/** Resolves the profile row owned by the authenticated technician user. */
const getProfileByUserId = async (userId: string) => {
  const profile = await prisma.technicianProfile.findUnique({ where: { userId } });
  if (!profile) {
    throw new ApiError(
      httpStatus.NOT_FOUND,
      'Technician profile not found for this account',
    );
  }
  return profile;
};

const getMyProfile = async (userId: string) => {
  const profile = await getProfileByUserId(userId);

  return prisma.technicianProfile.findUnique({
    where: { id: profile.id },
    include: {
      user: { select: { id: true, name: true, email: true, phone: true, avatarUrl: true } },
      services: { include: { category: { select: { id: true, name: true } } } },
      availability: { orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }] },
      _count: { select: { bookings: true, reviews: true } },
    },
  });
};

const updateMyProfile = async (
  userId: string,
  payload: Record<string, unknown> & { name?: string; phone?: string; avatarUrl?: string },
) => {
  const profile = await getProfileByUserId(userId);
  const { name, phone, avatarUrl, ...profileFields } = payload;

  return prisma.$transaction(async (tx) => {
    if (name || phone || avatarUrl) {
      await tx.user.update({
        where: { id: userId },
        data: {
          ...(name ? { name } : {}),
          ...(phone ? { phone } : {}),
          ...(avatarUrl ? { avatarUrl } : {}),
        },
      });
    }

    return tx.technicianProfile.update({
      where: { id: profile.id },
      data: profileFields as Prisma.TechnicianProfileUpdateInput,
      include: {
        user: { select: { id: true, name: true, email: true, phone: true, avatarUrl: true } },
      },
    });
  });
};

/**
 * Replaces the technician's weekly availability in one transaction.
 * Overlapping windows on the same day are rejected up front - two overlapping
 * slots would make "is this technician free?" ambiguous at booking time.
 */
const replaceAvailability = async (
  userId: string,
  slots: Array<{ dayOfWeek: WeekDay; startTime: string; endTime: string; isActive?: boolean }>,
) => {
  const profile = await getProfileByUserId(userId);

  const byDay = new Map<WeekDay, Array<{ startTime: string; endTime: string }>>();
  for (const slot of slots) {
    const existing = byDay.get(slot.dayOfWeek) ?? [];
    for (const other of existing) {
      if (slot.startTime < other.endTime && other.startTime < slot.endTime) {
        throw new ApiError(httpStatus.CONFLICT, 'Availability slots must not overlap', [
          {
            path: 'slots',
            message: `${slot.dayOfWeek} ${slot.startTime}-${slot.endTime} overlaps ${other.startTime}-${other.endTime}`,
          },
        ]);
      }
    }
    existing.push({ startTime: slot.startTime, endTime: slot.endTime });
    byDay.set(slot.dayOfWeek, existing);
  }

  await prisma.$transaction([
    prisma.availabilitySlot.deleteMany({ where: { technicianId: profile.id } }),
    prisma.availabilitySlot.createMany({
      data: slots.map((slot) => ({
        technicianId: profile.id,
        dayOfWeek: slot.dayOfWeek,
        startTime: slot.startTime,
        endTime: slot.endTime,
        isActive: slot.isActive ?? true,
      })),
    }),
  ]);

  return prisma.availabilitySlot.findMany({
    where: { technicianId: profile.id },
    orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
  });
};

const getAvailability = async (technicianId: string) => {
  const exists = await prisma.technicianProfile.findUnique({
    where: { id: technicianId },
    select: { id: true },
  });
  if (!exists) throw new ApiError(httpStatus.NOT_FOUND, 'Technician not found');

  return prisma.availabilitySlot.findMany({
    where: { technicianId, isActive: true },
    orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
  });
};

export const TechnicianService = {
  list,
  getById,
  getMyProfile,
  updateMyProfile,
  replaceAvailability,
  getAvailability,
  getProfileByUserId,
};
