import crypto from 'crypto';
import { config } from '../../config';
import ApiError from '../../errors/ApiError';
import type { Prisma } from '../../generated/prisma/client';
import type { PaymentMethod, PaymentProvider, PaymentStatus } from '../../generated/prisma/enums';
import { httpStatus } from '../../shared/httpStatus';
import { buildMeta, calculatePagination, type PaginationOptions } from '../../shared/pagination';
import { prisma } from '../../shared/prisma';
import { logger } from '../../shared/logger';
import type { AuthenticatedUser } from '../../types/express';
import { SslCommerzGateway } from './gateways/sslcommerz.gateway';
import { StripeGateway } from './gateways/stripe.gateway';

const SORTABLE = ['createdAt', 'amount', 'status', 'paidAt'];

const detailInclude = {
  booking: {
    select: {
      id: true,
      bookingCode: true,
      status: true,
      scheduledAt: true,
      address: true,
      service: { select: { id: true, title: true } },
      technician: { select: { id: true, user: { select: { id: true, name: true } } } },
    },
  },
  customer: { select: { id: true, name: true, email: true, phone: true } },
} satisfies Prisma.PaymentInclude;

/** Gateway-safe reference: uppercase alphanumeric, well under SSLCommerz's 30-char limit. */
const generateTransactionId = (): string =>
  `FIN${Date.now().toString(36).toUpperCase()}${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

const currencyFor = (provider: PaymentProvider): string =>
  provider === 'STRIPE' ? config.stripe.currency.toUpperCase() : config.sslcommerz.currency;

/**
 * Checked before any row is written: a server that is missing gateway
 * credentials should not leave abandoned PENDING/FAILED payments behind.
 */
const assertProviderConfigured = (provider: PaymentProvider) => {
  const configured =
    provider === 'STRIPE' ? config.stripe.isConfigured : config.sslcommerz.isConfigured;

  if (!configured) {
    throw new ApiError(
      httpStatus.SERVICE_UNAVAILABLE,
      `${provider} is not configured on this server`,
      [
        {
          path: 'provider',
          message:
            provider === 'STRIPE'
              ? 'Set STRIPE_SECRET_KEY, or use provider=SSLCOMMERZ'
              : 'Set SSLCOMMERZ_STORE_ID and SSLCOMMERZ_STORE_PASSWORD, or use provider=STRIPE',
        },
      ],
    );
  }
};

/**
 * Step 1 of the payment flow: create a PENDING payment row and a gateway
 * checkout session for it. Only the owning customer, and only on a booking the
 * technician has already accepted.
 */
const createPaymentSession = async (
  customerId: string,
  payload: { bookingId: string; provider: PaymentProvider },
) => {
  const booking = await prisma.booking.findUnique({
    where: { id: payload.bookingId },
    include: {
      customer: { select: { id: true, name: true, email: true, phone: true, address: true, city: true } },
      service: { select: { title: true } },
      category: { select: { name: true } },
      payments: true,
    },
  });

  if (!booking) throw new ApiError(httpStatus.NOT_FOUND, 'Booking not found');
  if (booking.customerId !== customerId) {
    throw new ApiError(httpStatus.FORBIDDEN, 'You can only pay for your own bookings');
  }

  if (booking.payments.some((payment) => payment.status === 'COMPLETED')) {
    throw new ApiError(httpStatus.CONFLICT, 'This booking has already been paid');
  }

  if (booking.status !== 'ACCEPTED') {
    const hint =
      booking.status === 'REQUESTED'
        ? 'The technician has not accepted this booking yet'
        : `A booking in ${booking.status} status cannot be paid`;
    throw new ApiError(httpStatus.BAD_REQUEST, 'This booking is not payable', [
      { path: 'bookingId', message: hint },
    ]);
  }

  // Checked after the booking-state rules, so a "this is already paid" answer
  // is never masked by a server configuration problem.
  assertProviderConfigured(payload.provider);

  const amount = Number(booking.amount);
  const transactionId = generateTransactionId();

  // The row is written first so a gateway callback can never arrive before the
  // payment it refers to exists.
  const payment = await prisma.payment.create({
    data: {
      transactionId,
      bookingId: booking.id,
      customerId,
      amount: booking.amount,
      currency: currencyFor(payload.provider),
      provider: payload.provider,
      status: 'PENDING',
    },
  });

  try {
    const session =
      payload.provider === 'STRIPE'
        ? await StripeGateway.createCheckoutSession({
            transactionId,
            amount,
            productName: booking.service.title,
            description: `FixItNow booking ${booking.bookingCode} - ${booking.category.name}`,
            customerEmail: booking.customer.email,
            bookingId: booking.id,
            paymentId: payment.id,
          })
        : await SslCommerzGateway.initSession({
            transactionId,
            amount,
            productName: booking.service.title,
            productCategory: booking.category.name,
            customerName: booking.customer.name,
            customerEmail: booking.customer.email,
            customerPhone: booking.customer.phone ?? '01700000000',
            customerAddress: booking.address,
            customerCity: booking.city ?? booking.customer.city ?? 'Dhaka',
          });

    const updated = await prisma.payment.update({
      where: { id: payment.id },
      data: {
        gatewaySessionId: session.sessionId,
        gatewayPayload: session.raw as Prisma.InputJsonValue,
      },
    });

    return {
      paymentId: updated.id,
      transactionId,
      provider: payload.provider,
      amount,
      currency: updated.currency,
      status: updated.status,
      checkoutUrl: session.checkoutUrl,
      sessionId: session.sessionId,
      bookingCode: booking.bookingCode,
    };
  } catch (error) {
    // A session that never opened must not linger as PENDING forever.
    await prisma.payment.update({
      where: { id: payment.id },
      data: {
        status: 'FAILED',
        failedAt: new Date(),
        failureReason: (error as Error).message.slice(0, 500),
      },
    });
    throw error;
  }
};

interface SettleInput {
  transactionId: string;
  gatewayReference?: string | null;
  method?: PaymentMethod | null;
  payload?: unknown;
  /** Amount reported by the gateway, cross-checked against our record. */
  verifiedAmount?: number;
}

/**
 * The single idempotent settlement path. The webhook, the IPN and the manual
 * confirm endpoint all funnel through here, so a payment can be reported any
 * number of times without double-crediting a booking.
 */
const settle = async (input: SettleInput) => {
  const payment = await prisma.payment.findUnique({
    where: { transactionId: input.transactionId },
    include: { booking: true },
  });

  if (!payment) {
    throw new ApiError(httpStatus.NOT_FOUND, 'Payment record not found for this transaction');
  }

  if (payment.status === 'COMPLETED') {
    return { payment, booking: payment.booking, alreadySettled: true };
  }

  if (input.verifiedAmount !== undefined) {
    const expected = Number(payment.amount);
    // Tolerate sub-cent formatting differences between gateways.
    if (Math.abs(expected - input.verifiedAmount) > 0.01) {
      await prisma.payment.update({
        where: { id: payment.id },
        data: {
          status: 'FAILED',
          failedAt: new Date(),
          failureReason: `Amount mismatch: expected ${expected}, gateway reported ${input.verifiedAmount}`,
        },
      });
      throw new ApiError(
        httpStatus.BAD_REQUEST,
        'Payment amount does not match the booking amount',
      );
    }
  }

  const now = new Date();

  const result = await prisma.$transaction(async (tx) => {
    const updatedPayment = await tx.payment.update({
      where: { id: payment.id },
      data: {
        status: 'COMPLETED',
        paidAt: now,
        method: input.method ?? payment.method,
        gatewayReference: input.gatewayReference ?? payment.gatewayReference,
        ...(input.payload ? { gatewayPayload: input.payload as Prisma.InputJsonValue } : {}),
      },
    });

    // A booking cancelled while the customer was on the gateway page keeps its
    // CANCELLED status; the payment is still recorded and can be refunded.
    const booking =
      payment.booking.status === 'ACCEPTED'
        ? await tx.booking.update({
            where: { id: payment.bookingId },
            data: { status: 'PAID', paidAt: now },
          })
        : payment.booking;

    return { payment: updatedPayment, booking };
  });

  logger.info(`Payment settled: ${input.transactionId} (${payment.provider})`);
  return { ...result, alreadySettled: false };
};

const markFailed = async (transactionId: string, reason: string, status: PaymentStatus = 'FAILED') => {
  const payment = await prisma.payment.findUnique({ where: { transactionId } });
  if (!payment) {
    throw new ApiError(httpStatus.NOT_FOUND, 'Payment record not found for this transaction');
  }
  if (payment.status === 'COMPLETED') return payment;

  return prisma.payment.update({
    where: { id: payment.id },
    data: { status, failedAt: new Date(), failureReason: reason.slice(0, 500) },
  });
};

/**
 * Step 2 of the payment flow, driven by the client after the gateway redirect.
 * The gateway is always re-queried server-side; the redirect itself proves
 * nothing.
 */
const confirmPayment = async (user: AuthenticatedUser, transactionId: string) => {
  const payment = await prisma.payment.findUnique({
    where: { transactionId },
    include: { booking: { select: { customerId: true } } },
  });

  if (!payment) throw new ApiError(httpStatus.NOT_FOUND, 'Payment not found');
  if (user.role !== 'ADMIN' && payment.customerId !== user.userId) {
    throw new ApiError(httpStatus.FORBIDDEN, 'You can only confirm your own payments');
  }

  if (payment.status === 'COMPLETED') {
    return { status: 'COMPLETED' as const, alreadySettled: true, payment };
  }

  if (payment.provider === 'STRIPE') {
    if (!payment.gatewaySessionId) {
      throw new ApiError(httpStatus.BAD_REQUEST, 'This payment has no Stripe session to verify');
    }

    const session = await StripeGateway.retrieveSession(payment.gatewaySessionId);

    if (session.payment_status !== 'paid') {
      await markFailed(
        transactionId,
        `Stripe reported payment_status=${session.payment_status}`,
        session.status === 'expired' ? 'CANCELLED' : 'PENDING',
      );
      throw new ApiError(
        httpStatus.PAYMENT_REQUIRED,
        `Payment is not completed (Stripe status: ${session.payment_status})`,
      );
    }

    const settled = await settle({
      transactionId,
      gatewayReference: StripeGateway.paymentIntentIdOf(session),
      method: 'CARD',
      payload: session as unknown,
      verifiedAmount: (session.amount_total ?? 0) / 100,
    });

    return { status: 'COMPLETED' as const, alreadySettled: settled.alreadySettled, payment: settled.payment };
  }

  const record = await SslCommerzGateway.queryByTransactionId(transactionId);

  if (!SslCommerzGateway.isSettled(record.status)) {
    await markFailed(transactionId, `SSLCommerz reported status=${record.status}`, 'PENDING');
    throw new ApiError(
      httpStatus.PAYMENT_REQUIRED,
      `Payment is not completed (SSLCommerz status: ${record.status})`,
    );
  }

  const settled = await settle({
    transactionId,
    gatewayReference: record.val_id ?? null,
    method: mapSslMethod(record.card_type),
    payload: record as unknown,
    verifiedAmount: Number(record.amount ?? 0),
  });

  return { status: 'COMPLETED' as const, alreadySettled: settled.alreadySettled, payment: settled.payment };
};

const mapSslMethod = (cardType?: string): PaymentMethod => {
  const value = (cardType ?? '').toUpperCase();
  if (value.includes('MOBILE') || /BKASH|NAGAD|ROCKET|UPAY/.test(value)) return 'MOBILE_BANKING';
  if (value.includes('INTERNET') || value.includes('BANK')) return 'NET_BANKING';
  return 'CARD';
};

/** Verified Stripe webhook events. */
const handleStripeEvent = async (event: {
  type: string;
  data: { object: Record<string, unknown> };
}) => {
  const object = event.data.object;
  const transactionId =
    (object.client_reference_id as string | undefined) ??
    ((object.metadata as Record<string, string> | undefined)?.transactionId ?? undefined);

  if (!transactionId) {
    logger.warn(`Stripe event ${event.type} carried no transaction reference - ignored`);
    return { handled: false, event: event.type };
  }

  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded': {
      if ((object.payment_status as string) !== 'paid') {
        return { handled: false, event: event.type };
      }
      await settle({
        transactionId,
        gatewayReference:
          typeof object.payment_intent === 'string' ? object.payment_intent : null,
        method: 'CARD',
        payload: object,
        verifiedAmount: ((object.amount_total as number | undefined) ?? 0) / 100,
      });
      return { handled: true, event: event.type };
    }

    case 'checkout.session.expired':
      await markFailed(transactionId, 'Stripe checkout session expired', 'CANCELLED');
      return { handled: true, event: event.type };

    case 'checkout.session.async_payment_failed':
      await markFailed(transactionId, 'Stripe reported the payment failed');
      return { handled: true, event: event.type };

    default:
      return { handled: false, event: event.type };
  }
};

/**
 * SSLCommerz IPN / redirect callback. `val_id` is validated server-to-server
 * before anything is settled, because the callback body is attacker-supplied.
 */
const handleSslNotification = async (body: Record<string, string>) => {
  const transactionId = body.tran_id;
  if (!transactionId) {
    throw new ApiError(httpStatus.BAD_REQUEST, 'tran_id is missing from the SSLCommerz payload');
  }

  if (body.status === 'FAILED') {
    await markFailed(transactionId, body.error ?? 'SSLCommerz reported the payment failed');
    return { settled: false, transactionId, status: 'FAILED' as const };
  }

  if (body.status === 'CANCELLED') {
    await markFailed(transactionId, 'Customer cancelled the payment', 'CANCELLED');
    return { settled: false, transactionId, status: 'CANCELLED' as const };
  }

  if (!body.val_id) {
    throw new ApiError(httpStatus.BAD_REQUEST, 'val_id is missing from the SSLCommerz payload');
  }

  const validation = await SslCommerzGateway.validateTransaction(body.val_id);

  if (!SslCommerzGateway.isSettled(validation.status)) {
    await markFailed(
      transactionId,
      `SSLCommerz validation returned status=${validation.status}`,
    );
    return { settled: false, transactionId, status: 'FAILED' as const };
  }

  if (validation.tran_id && validation.tran_id !== transactionId) {
    throw new ApiError(httpStatus.BAD_REQUEST, 'Transaction id mismatch during validation');
  }

  const settled = await settle({
    transactionId,
    gatewayReference: validation.val_id ?? body.val_id,
    method: mapSslMethod(validation.card_type ?? body.card_type),
    payload: validation as unknown,
    verifiedAmount: Number(validation.amount ?? body.amount ?? 0),
  });

  return {
    settled: true,
    transactionId,
    status: 'COMPLETED' as const,
    alreadySettled: settled.alreadySettled,
    bookingId: settled.booking.id,
  };
};

/** Refunds the settled payment of a cancelled booking through its own gateway. */
const refundForBooking = async (bookingId: string) => {
  const payment = await prisma.payment.findFirst({
    where: { bookingId, status: 'COMPLETED' },
    orderBy: { paidAt: 'desc' },
  });

  if (!payment) return null;

  const amount = Number(payment.amount);

  try {
    let gatewayResponse: unknown;

    if (payment.provider === 'STRIPE') {
      if (!payment.gatewayReference) {
        throw new Error('Stripe payment intent reference is missing');
      }
      gatewayResponse = await StripeGateway.refundPaymentIntent(
        payment.gatewayReference,
        amount,
        payment.transactionId,
      );
    } else {
      const payload = payment.gatewayPayload as { bank_tran_id?: string } | null;
      const bankTransactionId = payload?.bank_tran_id;
      if (!bankTransactionId) {
        throw new Error('SSLCommerz bank_tran_id is missing');
      }
      gatewayResponse = await SslCommerzGateway.refund(
        bankTransactionId,
        amount,
        'Booking cancelled by customer',
      );
    }

    const updated = await prisma.payment.update({
      where: { id: payment.id },
      data: { status: 'REFUNDED', gatewayPayload: gatewayResponse as Prisma.InputJsonValue },
    });

    return { refunded: true, paymentId: updated.id, amount, provider: payment.provider };
  } catch (error) {
    // The booking stays cancelled; the refund is flagged for manual follow-up
    // rather than silently marked as done.
    const reason = (error as Error).message.slice(0, 500);
    logger.error(`Refund failed for payment ${payment.transactionId}: ${reason}`);

    await prisma.payment.update({
      where: { id: payment.id },
      data: { failureReason: `Refund failed: ${reason}` },
    });

    return { refunded: false, paymentId: payment.id, amount, provider: payment.provider, reason };
  }
};

export interface PaymentFilters {
  status?: PaymentStatus;
  provider?: PaymentProvider;
  bookingId?: string;
  from?: string;
  to?: string;
}

const scopeForUser = async (user: AuthenticatedUser): Promise<Prisma.PaymentWhereInput> => {
  if (user.role === 'ADMIN') return {};
  if (user.role === 'CUSTOMER') return { customerId: user.userId };

  const profile = await prisma.technicianProfile.findUnique({
    where: { userId: user.userId },
    select: { id: true },
  });
  if (!profile) throw new ApiError(httpStatus.NOT_FOUND, 'Technician profile not found');
  return { booking: { technicianId: profile.id } };
};

const list = async (
  user: AuthenticatedUser,
  filters: PaymentFilters,
  options: PaginationOptions,
) => {
  const { page, limit, skip, sortBy, sortOrder } = calculatePagination(
    options,
    SORTABLE,
    'createdAt',
  );

  const conditions: Prisma.PaymentWhereInput[] = [await scopeForUser(user)];
  if (filters.status) conditions.push({ status: filters.status });
  if (filters.provider) conditions.push({ provider: filters.provider });
  if (filters.bookingId) conditions.push({ bookingId: filters.bookingId });
  if (filters.from) conditions.push({ createdAt: { gte: new Date(filters.from) } });
  if (filters.to) conditions.push({ createdAt: { lte: new Date(filters.to) } });

  const where: Prisma.PaymentWhereInput = { AND: conditions };

  const [data, total, totals] = await Promise.all([
    prisma.payment.findMany({
      where,
      skip,
      take: limit,
      orderBy: { [sortBy]: sortOrder },
      include: detailInclude,
    }),
    prisma.payment.count({ where }),
    prisma.payment.aggregate({
      where: { AND: [...conditions, { status: 'COMPLETED' }] },
      _sum: { amount: true },
    }),
  ]);

  return {
    data,
    meta: buildMeta(page, limit, total),
    summary: { totalPaid: totals._sum.amount ?? 0 },
  };
};

const getById = async (user: AuthenticatedUser, paymentId: string) => {
  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    include: { ...detailInclude, booking: { include: { technician: { select: { userId: true } } } } },
  });

  if (!payment) throw new ApiError(httpStatus.NOT_FOUND, 'Payment not found');

  const isOwner = payment.customerId === user.userId;
  const isTechnician = payment.booking.technician.userId === user.userId;

  if (user.role !== 'ADMIN' && !isOwner && !isTechnician) {
    throw new ApiError(httpStatus.FORBIDDEN, 'You do not have access to this payment');
  }

  return payment;
};

export const PaymentService = {
  createPaymentSession,
  confirmPayment,
  settle,
  markFailed,
  handleStripeEvent,
  handleSslNotification,
  refundForBooking,
  list,
  getById,
  generateTransactionId,
};
