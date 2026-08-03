import crypto from 'crypto';
import ApiError from '../../errors/ApiError';
import type { Prisma } from '../../generated/prisma/client';
import type { BookingStatus, WeekDay } from '../../generated/prisma/enums';
import { httpStatus } from '../../shared/httpStatus';
import { buildMeta, calculatePagination, type PaginationOptions } from '../../shared/pagination';
import { prisma } from '../../shared/prisma';
import type { AuthenticatedUser } from '../../types/express';

const SORTABLE = ['createdAt', 'scheduledAt', 'amount', 'status'];

/** Statuses that still occupy a technician's calendar slot. */
const BLOCKING_STATUSES: BookingStatus[] = ['REQUESTED', 'ACCEPTED', 'PAID', 'IN_PROGRESS'];

const WEEK_DAYS: WeekDay[] = [
  'SUNDAY',
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY',
];

const detailInclude = {
  customer: { select: { id: true, name: true, email: true, phone: true, avatarUrl: true } },
  technician: {
    select: {
      id: true,
      avgRating: true,
      totalReviews: true,
      isVerified: true,
      user: { select: { id: true, name: true, email: true, phone: true, avatarUrl: true } },
    },
  },
  service: {
    select: { id: true, title: true, price: true, priceUnit: true, durationMinutes: true },
  },
  category: { select: { id: true, name: true, slug: true } },
  payments: {
    select: {
      id: true,
      transactionId: true,
      amount: true,
      currency: true,
      provider: true,
      status: true,
      paidAt: true,
      createdAt: true,
    },
    orderBy: { createdAt: 'desc' as const },
  },
  review: { select: { id: true, rating: true, comment: true, createdAt: true } },
} satisfies Prisma.BookingInclude;

const generateBookingCode = (): string =>
  `FIN-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

const toMinutes = (time: string): number => {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
};

/**
 * The technician must have published a slot that fully contains the requested
 * window. A technician with no published availability accepts any time.
 */
const assertWithinAvailability = async (
  technicianId: string,
  scheduledAt: Date,
  durationMinutes: number,
) => {
  const slots = await prisma.availabilitySlot.findMany({
    where: { technicianId, isActive: true, dayOfWeek: WEEK_DAYS[scheduledAt.getDay()] },
  });

  if (slots.length === 0) return;

  const startMinutes = scheduledAt.getHours() * 60 + scheduledAt.getMinutes();
  const endMinutes = startMinutes + durationMinutes;

  const fits = slots.some(
    (slot) => toMinutes(slot.startTime) <= startMinutes && endMinutes <= toMinutes(slot.endTime),
  );

  if (!fits) {
    const windows = slots.map((slot) => `${slot.startTime}-${slot.endTime}`).join(', ');
    throw new ApiError(
      httpStatus.CONFLICT,
      'The technician is not available at the requested time',
      [
        {
          path: 'scheduledAt',
          message: `Available on ${WEEK_DAYS[scheduledAt.getDay()]}: ${windows}`,
        },
      ],
    );
  }
};

/** Rejects a booking that would overlap another live booking of the same technician. */
const assertNoDoubleBooking = async (
  technicianId: string,
  scheduledAt: Date,
  durationMinutes: number,
) => {
  const requestedEnd = new Date(scheduledAt.getTime() + durationMinutes * 60_000);

  // A generous window around the request keeps the scan small but complete:
  // no single job is longer than 24h.
  const existing = await prisma.booking.findMany({
    where: {
      technicianId,
      status: { in: BLOCKING_STATUSES },
      scheduledAt: {
        gte: new Date(scheduledAt.getTime() - 24 * 60 * 60_000),
        lte: requestedEnd,
      },
    },
    select: { id: true, scheduledAt: true, durationMinutes: true, bookingCode: true },
  });

  const clash = existing.find((booking) => {
    const start = booking.scheduledAt.getTime();
    const end = start + booking.durationMinutes * 60_000;
    return start < requestedEnd.getTime() && scheduledAt.getTime() < end;
  });

  if (clash) {
    throw new ApiError(
      httpStatus.CONFLICT,
      'The technician already has a booking that overlaps this time slot',
      [{ path: 'scheduledAt', message: `Conflicts with booking ${clash.bookingCode}` }],
    );
  }
};

const create = async (
  customerId: string,
  payload: {
    serviceId: string;
    scheduledAt: string;
    address: string;
    city?: string;
    phone?: string;
    notes?: string;
  },
) => {
  const service = await prisma.service.findUnique({
    where: { id: payload.serviceId },
    include: {
      technician: { include: { user: { select: { id: true, status: true } } } },
      category: { select: { id: true, isActive: true } },
    },
  });

  if (!service) {
    throw new ApiError(httpStatus.NOT_FOUND, 'Service not found', [
      { path: 'serviceId', message: 'No service exists with this id' },
    ]);
  }
  if (!service.isActive) {
    throw new ApiError(httpStatus.BAD_REQUEST, 'This service is no longer offered');
  }
  if (service.technician.user.id === customerId) {
    throw new ApiError(httpStatus.BAD_REQUEST, 'You cannot book your own service');
  }
  if (service.technician.user.status !== 'ACTIVE') {
    throw new ApiError(httpStatus.BAD_REQUEST, 'This technician is not accepting bookings');
  }
  if (!service.technician.isAvailable) {
    throw new ApiError(
      httpStatus.CONFLICT,
      'This technician is currently not accepting new bookings',
    );
  }

  const scheduledAt = new Date(payload.scheduledAt);
  const durationMinutes = service.durationMinutes;

  await assertWithinAvailability(service.technicianId, scheduledAt, durationMinutes);
  await assertNoDoubleBooking(service.technicianId, scheduledAt, durationMinutes);

  // HOURLY services are billed pro-rata against the service duration.
  const unitPrice = Number(service.price);
  const amount =
    service.priceUnit === 'HOURLY' ? (unitPrice * durationMinutes) / 60 : unitPrice;

  return prisma.booking.create({
    data: {
      bookingCode: generateBookingCode(),
      customerId,
      technicianId: service.technicianId,
      serviceId: service.id,
      categoryId: service.categoryId,
      scheduledAt,
      durationMinutes,
      address: payload.address,
      city: payload.city ?? null,
      phone: payload.phone ?? null,
      notes: payload.notes ?? null,
      amount: amount.toFixed(2),
      status: 'REQUESTED',
    },
    include: detailInclude,
  });
};

export interface BookingFilters {
  status?: BookingStatus;
  categoryId?: string;
  from?: string;
  to?: string;
  searchTerm?: string;
}

/** Restricts a query to whatever the caller is allowed to see. */
const scopeForUser = async (user: AuthenticatedUser): Promise<Prisma.BookingWhereInput> => {
  if (user.role === 'ADMIN') return {};
  if (user.role === 'CUSTOMER') return { customerId: user.userId };

  const profile = await prisma.technicianProfile.findUnique({
    where: { userId: user.userId },
    select: { id: true },
  });
  if (!profile) throw new ApiError(httpStatus.NOT_FOUND, 'Technician profile not found');
  return { technicianId: profile.id };
};

const buildFilterWhere = (filters: BookingFilters): Prisma.BookingWhereInput => {
  const conditions: Prisma.BookingWhereInput[] = [];

  if (filters.status) conditions.push({ status: filters.status });
  if (filters.categoryId) conditions.push({ categoryId: filters.categoryId });
  if (filters.from) conditions.push({ scheduledAt: { gte: new Date(filters.from) } });
  if (filters.to) conditions.push({ scheduledAt: { lte: new Date(filters.to) } });
  if (filters.searchTerm) {
    conditions.push({
      OR: [
        { bookingCode: { contains: filters.searchTerm, mode: 'insensitive' } },
        { address: { contains: filters.searchTerm, mode: 'insensitive' } },
        { service: { title: { contains: filters.searchTerm, mode: 'insensitive' } } },
        { customer: { name: { contains: filters.searchTerm, mode: 'insensitive' } } },
      ],
    });
  }

  return conditions.length ? { AND: conditions } : {};
};

const list = async (
  user: AuthenticatedUser,
  filters: BookingFilters,
  options: PaginationOptions,
) => {
  const { page, limit, skip, sortBy, sortOrder } = calculatePagination(
    options,
    SORTABLE,
    'createdAt',
  );

  const where: Prisma.BookingWhereInput = {
    AND: [await scopeForUser(user), buildFilterWhere(filters)],
  };

  const [data, total] = await Promise.all([
    prisma.booking.findMany({
      where,
      skip,
      take: limit,
      orderBy: { [sortBy]: sortOrder },
      include: detailInclude,
    }),
    prisma.booking.count({ where }),
  ]);

  return { data, meta: buildMeta(page, limit, total) };
};

const getById = async (user: AuthenticatedUser, bookingId: string) => {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: detailInclude,
  });

  if (!booking) throw new ApiError(httpStatus.NOT_FOUND, 'Booking not found');

  const isCustomer = booking.customerId === user.userId;
  const isTechnician = booking.technician.user.id === user.userId;

  if (user.role !== 'ADMIN' && !isCustomer && !isTechnician) {
    throw new ApiError(httpStatus.FORBIDDEN, 'You do not have access to this booking');
  }

  return booking;
};

/** Only these transitions are legal; anything else is a 400. */
const ALLOWED_TRANSITIONS: Record<string, BookingStatus[]> = {
  ACCEPTED: ['REQUESTED'],
  DECLINED: ['REQUESTED'],
  IN_PROGRESS: ['PAID'],
  COMPLETED: ['IN_PROGRESS'],
};

const TRANSITION_HINTS: Record<string, string> = {
  ACCEPTED: 'Only a booking in REQUESTED status can be accepted',
  DECLINED: 'Only a booking in REQUESTED status can be declined',
  IN_PROGRESS: 'The customer must complete payment before the job can start',
  COMPLETED: 'Only a booking that is IN_PROGRESS can be completed',
};

const updateStatusByTechnician = async (
  technicianUserId: string,
  bookingId: string,
  nextStatus: 'ACCEPTED' | 'DECLINED' | 'IN_PROGRESS' | 'COMPLETED',
  declineReason?: string,
) => {
  const profile = await prisma.technicianProfile.findUnique({
    where: { userId: technicianUserId },
    select: { id: true },
  });
  if (!profile) throw new ApiError(httpStatus.NOT_FOUND, 'Technician profile not found');

  const booking = await prisma.booking.findUnique({ where: { id: bookingId } });
  if (!booking) throw new ApiError(httpStatus.NOT_FOUND, 'Booking not found');
  if (booking.technicianId !== profile.id) {
    throw new ApiError(httpStatus.FORBIDDEN, 'You can only manage bookings assigned to you');
  }

  if (!ALLOWED_TRANSITIONS[nextStatus].includes(booking.status)) {
    throw new ApiError(
      httpStatus.BAD_REQUEST,
      `Cannot change a booking from ${booking.status} to ${nextStatus}`,
      [{ path: 'status', message: TRANSITION_HINTS[nextStatus] }],
    );
  }

  const now = new Date();
  const data: Prisma.BookingUpdateInput = { status: nextStatus };

  if (nextStatus === 'ACCEPTED') data.acceptedAt = now;
  if (nextStatus === 'DECLINED') {
    data.declinedAt = now;
    data.declineReason = declineReason ?? null;
  }
  if (nextStatus === 'IN_PROGRESS') data.startedAt = now;
  if (nextStatus === 'COMPLETED') data.completedAt = now;

  return prisma.$transaction(async (tx) => {
    const updated = await tx.booking.update({
      where: { id: bookingId },
      data,
      include: detailInclude,
    });

    if (nextStatus === 'COMPLETED') {
      await tx.technicianProfile.update({
        where: { id: profile.id },
        data: { totalJobs: { increment: 1 } },
      });
    }

    return updated;
  });
};

/**
 * Customer-initiated cancellation. Allowed any time before work starts.
 * A settled payment is flagged for refund - the money movement itself is
 * handled by `PaymentService.refund`, which the caller invokes.
 */
const cancel = async (customerId: string, bookingId: string, cancelReason?: string) => {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: { payments: { where: { status: 'COMPLETED' }, select: { id: true } } },
  });

  if (!booking) throw new ApiError(httpStatus.NOT_FOUND, 'Booking not found');
  if (booking.customerId !== customerId) {
    throw new ApiError(httpStatus.FORBIDDEN, 'You can only cancel your own bookings');
  }

  const cancellable: BookingStatus[] = ['REQUESTED', 'ACCEPTED', 'PAID'];
  if (!cancellable.includes(booking.status)) {
    throw new ApiError(
      httpStatus.BAD_REQUEST,
      `A booking in ${booking.status} status can no longer be cancelled`,
      [{ path: 'status', message: 'Cancellation is only possible before the job starts' }],
    );
  }

  const updated = await prisma.booking.update({
    where: { id: bookingId },
    data: { status: 'CANCELLED', cancelledAt: new Date(), cancelReason: cancelReason ?? null },
    include: detailInclude,
  });

  return { booking: updated, hasSettledPayment: booking.payments.length > 0 };
};

const stats = async () => {
  const [byStatus, totals, revenue] = await Promise.all([
    prisma.booking.groupBy({ by: ['status'], _count: { _all: true } }),
    prisma.booking.count(),
    prisma.payment.aggregate({ where: { status: 'COMPLETED' }, _sum: { amount: true } }),
  ]);

  return {
    totalBookings: totals,
    totalRevenue: revenue._sum.amount ?? 0,
    byStatus: byStatus.reduce<Record<string, number>>((acc, row) => {
      acc[row.status] = row._count._all;
      return acc;
    }, {}),
  };
};

export const BookingService = {
  create,
  list,
  getById,
  updateStatusByTechnician,
  cancel,
  stats,
  detailInclude,
  generateBookingCode,
};
