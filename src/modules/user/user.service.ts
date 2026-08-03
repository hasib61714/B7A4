import ApiError from '../../errors/ApiError';
import { httpStatus } from '../../shared/httpStatus';
import { prisma } from '../../shared/prisma';
import { AuthService } from '../auth/auth.service';

const updateProfile = async (
  userId: string,
  payload: {
    name?: string;
    phone?: string;
    address?: string;
    city?: string;
    avatarUrl?: string;
  },
) => {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
  if (!user) throw new ApiError(httpStatus.NOT_FOUND, 'User not found');

  return prisma.user.update({
    where: { id: userId },
    data: payload,
    select: AuthService.publicUserSelect,
  });
};

/** Booking / spend snapshot shown on the customer's own dashboard. */
const getMyStats = async (userId: string) => {
  const [bookings, byStatus, spend, reviews] = await Promise.all([
    prisma.booking.count({ where: { customerId: userId } }),
    prisma.booking.groupBy({
      by: ['status'],
      where: { customerId: userId },
      _count: { _all: true },
    }),
    prisma.payment.aggregate({
      where: { customerId: userId, status: 'COMPLETED' },
      _sum: { amount: true },
    }),
    prisma.review.count({ where: { customerId: userId } }),
  ]);

  return {
    totalBookings: bookings,
    bookingsByStatus: byStatus.reduce<Record<string, number>>((acc, row) => {
      acc[row.status] = row._count._all;
      return acc;
    }, {}),
    totalSpent: spend._sum.amount ?? 0,
    reviewsWritten: reviews,
  };
};

export const UserService = { updateProfile, getMyStats };
