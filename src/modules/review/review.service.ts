import ApiError from '../../errors/ApiError';
import type { Prisma } from '../../generated/prisma/client';
import { httpStatus } from '../../shared/httpStatus';
import { buildMeta, calculatePagination, type PaginationOptions } from '../../shared/pagination';
import { prisma } from '../../shared/prisma';
import type { AuthenticatedUser } from '../../types/express';

const SORTABLE = ['createdAt', 'rating'];

const listInclude = {
  customer: { select: { id: true, name: true, avatarUrl: true } },
  technician: { select: { id: true, user: { select: { id: true, name: true } } } },
  booking: { select: { id: true, bookingCode: true, service: { select: { title: true } } } },
} satisfies Prisma.ReviewInclude;

/**
 * Recomputes the technician's rating aggregates from the source rows inside the
 * caller's transaction, so the denormalised values can never drift.
 */
const recalculateRating = async (tx: Prisma.TransactionClient, technicianId: string) => {
  const aggregate = await tx.review.aggregate({
    where: { technicianId },
    _avg: { rating: true },
    _count: { _all: true },
  });

  await tx.technicianProfile.update({
    where: { id: technicianId },
    data: {
      avgRating: Number((aggregate._avg.rating ?? 0).toFixed(2)),
      totalReviews: aggregate._count._all,
    },
  });
};

const create = async (
  customerId: string,
  payload: { bookingId: string; rating: number; comment?: string },
) => {
  const booking = await prisma.booking.findUnique({
    where: { id: payload.bookingId },
    include: { review: { select: { id: true } } },
  });

  if (!booking) throw new ApiError(httpStatus.NOT_FOUND, 'Booking not found');
  if (booking.customerId !== customerId) {
    throw new ApiError(httpStatus.FORBIDDEN, 'You can only review your own bookings');
  }
  if (booking.status !== 'COMPLETED') {
    throw new ApiError(httpStatus.BAD_REQUEST, 'You can only review a completed job', [
      { path: 'bookingId', message: `Booking is currently ${booking.status}` },
    ]);
  }
  if (booking.review) {
    throw new ApiError(httpStatus.CONFLICT, 'This booking has already been reviewed');
  }

  return prisma.$transaction(async (tx) => {
    const review = await tx.review.create({
      data: {
        bookingId: booking.id,
        customerId,
        technicianId: booking.technicianId,
        rating: payload.rating,
        comment: payload.comment ?? null,
      },
      include: listInclude,
    });

    await recalculateRating(tx, booking.technicianId);
    return review;
  });
};

const list = async (
  filters: { technicianId?: string; rating?: number },
  options: PaginationOptions,
) => {
  const { page, limit, skip, sortBy, sortOrder } = calculatePagination(
    options,
    SORTABLE,
    'createdAt',
  );

  const where: Prisma.ReviewWhereInput = {
    ...(filters.technicianId ? { technicianId: filters.technicianId } : {}),
    ...(filters.rating ? { rating: filters.rating } : {}),
  };

  const [data, total, distribution] = await Promise.all([
    prisma.review.findMany({
      where,
      skip,
      take: limit,
      orderBy: { [sortBy]: sortOrder },
      include: listInclude,
    }),
    prisma.review.count({ where }),
    prisma.review.groupBy({ by: ['rating'], where, _count: { _all: true } }),
  ]);

  return {
    data,
    meta: buildMeta(page, limit, total),
    summary: {
      distribution: distribution.reduce<Record<string, number>>((acc, row) => {
        acc[String(row.rating)] = row._count._all;
        return acc;
      }, {}),
    },
  };
};

const getById = async (id: string) => {
  const review = await prisma.review.findUnique({ where: { id }, include: listInclude });
  if (!review) throw new ApiError(httpStatus.NOT_FOUND, 'Review not found');
  return review;
};

const update = async (
  customerId: string,
  reviewId: string,
  payload: { rating?: number; comment?: string },
) => {
  const review = await prisma.review.findUnique({ where: { id: reviewId } });
  if (!review) throw new ApiError(httpStatus.NOT_FOUND, 'Review not found');
  if (review.customerId !== customerId) {
    throw new ApiError(httpStatus.FORBIDDEN, 'You can only edit your own review');
  }

  return prisma.$transaction(async (tx) => {
    const updated = await tx.review.update({
      where: { id: reviewId },
      data: payload,
      include: listInclude,
    });

    if (payload.rating !== undefined) {
      await recalculateRating(tx, review.technicianId);
    }

    return updated;
  });
};

/** Customers may delete their own review; admins may moderate any review. */
const remove = async (user: AuthenticatedUser, reviewId: string) => {
  const review = await prisma.review.findUnique({ where: { id: reviewId } });
  if (!review) throw new ApiError(httpStatus.NOT_FOUND, 'Review not found');

  if (user.role !== 'ADMIN' && review.customerId !== user.userId) {
    throw new ApiError(httpStatus.FORBIDDEN, 'You can only delete your own review');
  }

  return prisma.$transaction(async (tx) => {
    const deleted = await tx.review.delete({ where: { id: reviewId } });
    await recalculateRating(tx, review.technicianId);
    return deleted;
  });
};

export const ReviewService = { create, list, getById, update, remove };
