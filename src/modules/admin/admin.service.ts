import ApiError from '../../errors/ApiError';
import type { Prisma } from '../../generated/prisma/client';
import type { Role, UserStatus } from '../../generated/prisma/enums';
import { httpStatus } from '../../shared/httpStatus';
import { buildMeta, calculatePagination, type PaginationOptions } from '../../shared/pagination';
import { prisma } from '../../shared/prisma';

const SORTABLE = ['createdAt', 'name', 'email', 'role', 'status'];

const userSelect = {
  id: true,
  name: true,
  email: true,
  phone: true,
  city: true,
  role: true,
  status: true,
  avatarUrl: true,
  createdAt: true,
  technicianProfile: {
    select: {
      id: true,
      isVerified: true,
      isAvailable: true,
      avgRating: true,
      totalReviews: true,
      totalJobs: true,
    },
  },
  _count: { select: { customerBookings: true } },
} satisfies Prisma.UserSelect;

const listUsers = async (
  filters: { searchTerm?: string; role?: Role; status?: UserStatus },
  options: PaginationOptions,
) => {
  const { page, limit, skip, sortBy, sortOrder } = calculatePagination(
    options,
    SORTABLE,
    'createdAt',
  );

  const conditions: Prisma.UserWhereInput[] = [];
  if (filters.role) conditions.push({ role: filters.role });
  if (filters.status) conditions.push({ status: filters.status });
  if (filters.searchTerm) {
    conditions.push({
      OR: [
        { name: { contains: filters.searchTerm, mode: 'insensitive' } },
        { email: { contains: filters.searchTerm, mode: 'insensitive' } },
        { phone: { contains: filters.searchTerm, mode: 'insensitive' } },
      ],
    });
  }

  const where: Prisma.UserWhereInput = conditions.length ? { AND: conditions } : {};

  const [data, total] = await Promise.all([
    prisma.user.findMany({
      where,
      skip,
      take: limit,
      orderBy: { [sortBy]: sortOrder },
      select: userSelect,
    }),
    prisma.user.count({ where }),
  ]);

  return { data, meta: buildMeta(page, limit, total) };
};

const getUserById = async (id: string) => {
  const user = await prisma.user.findUnique({
    where: { id },
    select: {
      ...userSelect,
      address: true,
      updatedAt: true,
      customerBookings: {
        take: 10,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          bookingCode: true,
          status: true,
          amount: true,
          scheduledAt: true,
        },
      },
    },
  });

  if (!user) throw new ApiError(httpStatus.NOT_FOUND, 'User not found');
  return user;
};

/**
 * Ban / unban. Banning bumps `passwordChangedAt` so every access token the
 * account already holds stops working immediately.
 */
const updateUserStatus = async (adminId: string, userId: string, status: UserStatus) => {
  if (adminId === userId) {
    throw new ApiError(httpStatus.BAD_REQUEST, 'You cannot change your own account status');
  }

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new ApiError(httpStatus.NOT_FOUND, 'User not found');
  if (user.role === 'ADMIN') {
    throw new ApiError(httpStatus.FORBIDDEN, 'Admin accounts cannot be banned');
  }
  if (user.status === status) {
    throw new ApiError(httpStatus.BAD_REQUEST, `User is already ${status}`);
  }

  return prisma.$transaction(async (tx) => {
    const updated = await tx.user.update({
      where: { id: userId },
      data: {
        status,
        ...(status === 'BANNED' ? { passwordChangedAt: new Date() } : {}),
      },
      select: userSelect,
    });

    // A banned technician disappears from search and stops taking new work.
    if (status === 'BANNED' && user.role === 'TECHNICIAN') {
      await tx.technicianProfile.updateMany({
        where: { userId },
        data: { isAvailable: false },
      });
    }

    return updated;
  });
};

const setTechnicianVerification = async (technicianId: string, isVerified: boolean) => {
  const profile = await prisma.technicianProfile.findUnique({ where: { id: technicianId } });
  if (!profile) throw new ApiError(httpStatus.NOT_FOUND, 'Technician profile not found');

  return prisma.technicianProfile.update({
    where: { id: technicianId },
    data: { isVerified },
    include: { user: { select: { id: true, name: true, email: true } } },
  });
};

/** Platform overview for the admin dashboard. */
const getDashboardStats = async () => {
  const [
    totalUsers,
    usersByRole,
    bannedUsers,
    totalTechnicians,
    verifiedTechnicians,
    totalCategories,
    totalServices,
    totalBookings,
    bookingsByStatus,
    paymentAggregate,
    paymentsByProvider,
    reviewAggregate,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.user.groupBy({ by: ['role'], _count: { _all: true } }),
    prisma.user.count({ where: { status: 'BANNED' } }),
    prisma.technicianProfile.count(),
    prisma.technicianProfile.count({ where: { isVerified: true } }),
    prisma.category.count(),
    prisma.service.count(),
    prisma.booking.count(),
    prisma.booking.groupBy({ by: ['status'], _count: { _all: true } }),
    prisma.payment.aggregate({
      where: { status: 'COMPLETED' },
      _sum: { amount: true },
      _count: { _all: true },
    }),
    prisma.payment.groupBy({
      by: ['provider'],
      where: { status: 'COMPLETED' },
      _sum: { amount: true },
      _count: { _all: true },
    }),
    prisma.review.aggregate({ _avg: { rating: true }, _count: { _all: true } }),
  ]);

  const countByKey = <T extends { _count: { _all: number } }>(
    rows: T[],
    key: keyof T,
  ): Record<string, number> =>
    rows.reduce<Record<string, number>>((acc, row) => {
      acc[String(row[key])] = row._count._all;
      return acc;
    }, {});

  return {
    users: {
      total: totalUsers,
      banned: bannedUsers,
      byRole: countByKey(usersByRole, 'role'),
    },
    technicians: { total: totalTechnicians, verified: verifiedTechnicians },
    catalogue: { categories: totalCategories, services: totalServices },
    bookings: { total: totalBookings, byStatus: countByKey(bookingsByStatus, 'status') },
    revenue: {
      totalCollected: paymentAggregate._sum.amount ?? 0,
      settledPayments: paymentAggregate._count._all,
      byProvider: paymentsByProvider.map((row) => ({
        provider: row.provider,
        amount: row._sum.amount ?? 0,
        count: row._count._all,
      })),
    },
    reviews: {
      total: reviewAggregate._count._all,
      averageRating: Number((reviewAggregate._avg.rating ?? 0).toFixed(2)),
    },
  };
};

export const AdminService = {
  listUsers,
  getUserById,
  updateUserStatus,
  setTechnicianVerification,
  getDashboardStats,
};
