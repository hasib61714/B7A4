import type { Request, Response } from 'express';
import { config } from '../../config';
import ApiError from '../../errors/ApiError';
import catchAsync from '../../shared/catchAsync';
import { httpStatus } from '../../shared/httpStatus';
import { logger } from '../../shared/logger';
import { pick } from '../../shared/pagination';
import sendResponse from '../../shared/sendResponse';
import { StripeGateway } from './gateways/stripe.gateway';
import { PaymentService } from './payment.service';

const create = catchAsync(async (req: Request, res: Response) => {
  const result = await PaymentService.createPaymentSession(req.user!.userId, req.body);

  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    message: 'Payment session created. Redirect the customer to checkoutUrl.',
    data: result,
  });
});

const confirm = catchAsync(async (req: Request, res: Response) => {
  const result = await PaymentService.confirmPayment(req.user!, req.body.transactionId);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    message: result.alreadySettled
      ? 'Payment was already confirmed'
      : 'Payment confirmed successfully',
    data: result,
  });
});

const list = catchAsync(async (req: Request, res: Response) => {
  const filters = pick(req.query, ['status', 'provider', 'bookingId', 'from', 'to']);
  const options = pick(req.query, ['page', 'limit', 'sortBy', 'sortOrder']);
  const result = await PaymentService.list(req.user!, filters, options);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    message: 'Payment history retrieved successfully',
    meta: result.meta,
    data: { payments: result.data, summary: result.summary },
  });
});

const getById = catchAsync(async (req: Request, res: Response) => {
  const result = await PaymentService.getById(req.user!, req.params.id);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    message: 'Payment retrieved successfully',
    data: result,
  });
});

/**
 * Stripe webhook. Mounted before the JSON body parser so `req.body` is the raw
 * buffer Stripe's signature check requires.
 */
const stripeWebhook = catchAsync(async (req: Request, res: Response) => {
  const signature = req.headers['stripe-signature'];
  if (typeof signature !== 'string') {
    throw new ApiError(httpStatus.BAD_REQUEST, 'Missing stripe-signature header');
  }

  const payload = Buffer.isBuffer(req.body) ? req.body : Buffer.from(JSON.stringify(req.body));
  const event = StripeGateway.constructWebhookEvent(payload, signature);

  const result = await PaymentService.handleStripeEvent(
    event as unknown as { type: string; data: { object: Record<string, unknown> } },
  );

  // Stripe retries on any non-2xx, so acknowledge even unhandled event types.
  res.status(httpStatus.OK).json({ received: true, ...result });
});

/** SSLCommerz server-to-server IPN. */
const sslIpn = catchAsync(async (req: Request, res: Response) => {
  const body = { ...req.body, ...req.query } as Record<string, string>;
  const result = await PaymentService.handleSslNotification(body);

  res.status(httpStatus.OK).json({ received: true, ...result });
});

/**
 * Browser redirect targets for SSLCommerz. The gateway POSTs the customer here;
 * the payment is settled and the browser is forwarded to the client app.
 */
const sslRedirect = (outcome: 'success' | 'fail' | 'cancel') =>
  catchAsync(async (req: Request, res: Response) => {
    const body = { ...req.body, ...req.query } as Record<string, string>;
    const transactionId = body.tran_id ?? '';

    if (outcome === 'success') {
      try {
        await PaymentService.handleSslNotification(body);
        return res.redirect(
          `${config.client.successUrl}?transactionId=${encodeURIComponent(transactionId)}&status=COMPLETED`,
        );
      } catch (error) {
        logger.error(`SSLCommerz success callback failed: ${(error as Error).message}`);
        return res.redirect(
          `${config.client.failUrl}?transactionId=${encodeURIComponent(transactionId)}&status=VALIDATION_FAILED`,
        );
      }
    }

    if (transactionId) {
      await PaymentService.markFailed(
        transactionId,
        outcome === 'cancel' ? 'Customer cancelled the payment' : 'Payment failed at the gateway',
        outcome === 'cancel' ? 'CANCELLED' : 'FAILED',
      ).catch(() => undefined);
    }

    return res.redirect(
      `${outcome === 'cancel' ? config.client.cancelUrl : config.client.failUrl}?transactionId=${encodeURIComponent(transactionId)}&status=${outcome.toUpperCase()}`,
    );
  });

export const PaymentController = {
  create,
  confirm,
  list,
  getById,
  stripeWebhook,
  sslIpn,
  sslSuccess: sslRedirect('success'),
  sslFail: sslRedirect('fail'),
  sslCancel: sslRedirect('cancel'),
};
