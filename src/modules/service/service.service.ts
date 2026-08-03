import ApiError from '../../errors/ApiError';
import type { Prisma } from '../../generated/prisma/client';
import { httpStatus } from '../../shared/httpStatus';
import { buildMeta, calculatePagination, type PaginationOptions } from '../../shared/pagination';
import { prisma } from '../../shared/prisma';
import { TechnicianService } from '../technician/technician.service';

const SORTABLE = ['price', 'createdAt', 'title', 'durationMinutes'];

const publicInclude = {
  category: { select: { id: true, name: true, slug: true, icon: true } },
  technician: {
    select: {
      id: true,
      city: true,
      area: true,
      avgRating: true,
      totalReviews: true,
      totalJobs: true,
      isVerified: true,
      isAvailable: true,
      user: { select: { id: true, name: true, avatarUrl: true } },
    },
  },
} satisfies Prisma.ServiceInclude;

export interface ServiceFilters {
  searchTerm?: string;
  categoryId?: string;
  categorySlug?: string;
  technicianId?: string;
  city?: string;
  minPrice?: number;
  maxPrice?: number;
  minRating?: number;
  priceUnit?: 'FIXED' | 'HOURLY';
}

const list = async (filters: ServiceFilters, options: PaginationOptions) => {
  const { page, limit, skip, sortBy, sortOrder } = calculatePagination(
    options,
    SORTABLE,
    'createdAt',
  );

  const conditions: Prisma.ServiceWhereInput[] = [
    { isActive: true },
    { technician: { user: { status: 'ACTIVE' } } },
  ];

  if (filters.searchTerm) {
    conditions.push({
      OR: [
        { title: { contains: filters.searchTerm, mode: 'insensitive' } },
        { description: { contains: filters.searchTerm, mode: 'insensitive' } },
        { category: { name: { contains: filters.searchTerm, mode: 'insensitive' } } },
        { technician: { user: { name: { contains: filters.searchTerm, mode: 'insensitive' } } } },
      ],
    });
  }
  if (filters.categoryId) conditions.push({ categoryId: filters.categoryId });
  if (filters.categorySlug) conditions.push({ category: { slug: filters.categorySlug } });
  if (filters.technicianId) conditions.push({ technicianId: filters.technicianId });
  if (filters.city) {
    conditions.push({ technician: { city: { contains: filters.city, mode: 'insensitive' } } });
  }
  if (filters.minPrice !== undefined) conditions.push({ price: { gte: filters.minPrice } });
  if (filters.maxPrice !== undefined) conditions.push({ price: { lte: filters.maxPrice } });
  if (filters.minRating !== undefined) {
    conditions.push({ technician: { avgRating: { gte: filters.minRating } } });
  }
  if (filters.priceUnit) conditions.push({ priceUnit: filters.priceUnit });

  const where: Prisma.ServiceWhereInput = { AND: conditions };

  const [data, total] = await Promise.all([
    prisma.service.findMany({
      where,
      skip,
      take: limit,
      orderBy: { [sortBy]: sortOrder },
      include: publicInclude,
    }),
    prisma.service.count({ where }),
  ]);

  return { data, meta: buildMeta(page, limit, total) };
};

const getById = async (id: string) => {
  const service = await prisma.service.findUnique({
    where: { id },
    include: {
      ...publicInclude,
      technician: {
        select: {
          ...publicInclude.technician.select,
          bio: true,
          experienceYears: true,
          skills: true,
          availability: {
            where: { isActive: true },
            select: { dayOfWeek: true, startTime: true, endTime: true },
          },
        },
      },
    },
  });

  if (!service) throw new ApiError(httpStatus.NOT_FOUND, 'Service not found');
  return service;
};

const assertCategoryIsUsable = async (categoryId: string) => {
  const category = await prisma.category.findUnique({ where: { id: categoryId } });
  if (!category) {
    throw new ApiError(httpStatus.NOT_FOUND, 'Category not found', [
      { path: 'categoryId', message: 'No category exists with this id' },
    ]);
  }
  if (!category.isActive) {
    throw new ApiError(httpStatus.BAD_REQUEST, 'This category is no longer active', [
      { path: 'categoryId', message: 'Category is inactive' },
    ]);
  }
};

const create = async (
  userId: string,
  payload: {
    categoryId: string;
    title: string;
    description?: string;
    price: number;
    priceUnit: 'FIXED' | 'HOURLY';
    durationMinutes: number;
    isActive?: boolean;
  },
) => {
  const profile = await TechnicianService.getProfileByUserId(userId);
  await assertCategoryIsUsable(payload.categoryId);

  const duplicate = await prisma.service.findFirst({
    where: { technicianId: profile.id, title: payload.title },
  });
  if (duplicate) {
    throw new ApiError(httpStatus.CONFLICT, 'You already offer a service with this title', [
      { path: 'title', message: 'Service title must be unique per technician' },
    ]);
  }

  return prisma.service.create({
    data: { ...payload, technicianId: profile.id },
    include: publicInclude,
  });
};

/** Loads a service and asserts the caller owns it. */
const findOwnedService = async (userId: string, serviceId: string) => {
  const profile = await TechnicianService.getProfileByUserId(userId);
  const service = await prisma.service.findUnique({ where: { id: serviceId } });

  if (!service) throw new ApiError(httpStatus.NOT_FOUND, 'Service not found');
  if (service.technicianId !== profile.id) {
    throw new ApiError(httpStatus.FORBIDDEN, 'You can only manage your own services');
  }

  return service;
};

const update = async (userId: string, serviceId: string, payload: Record<string, unknown>) => {
  await findOwnedService(userId, serviceId);

  if (typeof payload.categoryId === 'string') {
    await assertCategoryIsUsable(payload.categoryId);
  }

  return prisma.service.update({
    where: { id: serviceId },
    data: payload as Prisma.ServiceUpdateInput,
    include: publicInclude,
  });
};

const remove = async (userId: string, serviceId: string) => {
  await findOwnedService(userId, serviceId);

  const activeBookings = await prisma.booking.count({
    where: {
      serviceId,
      status: { in: ['REQUESTED', 'ACCEPTED', 'PAID', 'IN_PROGRESS'] },
    },
  });

  // A service with work in flight is retired, not deleted, so those bookings
  // keep pointing at valid data.
  if (activeBookings > 0) {
    return prisma.service.update({ where: { id: serviceId }, data: { isActive: false } });
  }

  const historical = await prisma.booking.count({ where: { serviceId } });
  if (historical > 0) {
    return prisma.service.update({ where: { id: serviceId }, data: { isActive: false } });
  }

  return prisma.service.delete({ where: { id: serviceId } });
};

const listMine = async (userId: string, options: PaginationOptions) => {
  const profile = await TechnicianService.getProfileByUserId(userId);
  const { page, limit, skip, sortBy, sortOrder } = calculatePagination(
    options,
    SORTABLE,
    'createdAt',
  );

  const where: Prisma.ServiceWhereInput = { technicianId: profile.id };

  const [data, total] = await Promise.all([
    prisma.service.findMany({
      where,
      skip,
      take: limit,
      orderBy: { [sortBy]: sortOrder },
      include: { category: { select: { id: true, name: true, slug: true } } },
    }),
    prisma.service.count({ where }),
  ]);

  return { data, meta: buildMeta(page, limit, total) };
};

export const ServiceService = { list, getById, create, update, remove, listMine };
