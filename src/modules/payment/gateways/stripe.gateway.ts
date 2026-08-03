import Stripe from 'stripe';
import { config } from '../../../config';
import ApiError from '../../../errors/ApiError';
import { httpStatus } from '../../../shared/httpStatus';

let client: Stripe | null = null;

/**
 * Lazily constructed so the process still boots (and every non-Stripe route
 * keeps working) when Stripe credentials are absent.
 */
export const getStripe = (): Stripe => {
  if (!config.stripe.isConfigured) {
    throw new ApiError(
      httpStatus.SERVICE_UNAVAILABLE,
      'Stripe is not configured on this server. Set STRIPE_SECRET_KEY or use SSLCOMMERZ.',
    );
  }

  if (!client) {
    client = new Stripe(config.stripe.secretKey as string, { typescript: true });
  }

  return client;
};

export interface StripeSessionInput {
  transactionId: string;
  amount: number;
  productName: string;
  description: string;
  customerEmail: string;
  bookingId: string;
  paymentId: string;
}

export interface GatewaySession {
  sessionId: string;
  checkoutUrl: string;
  raw: unknown;
}

/** Stripe expects the amount in the smallest currency unit (e.g. cents). */
const toMinorUnits = (amount: number): number => Math.round(amount * 100);

export const createCheckoutSession = async (
  input: StripeSessionInput,
): Promise<GatewaySession> => {
  const stripe = getStripe();

  const session = await stripe.checkout.sessions.create(
    {
      mode: 'payment',
      payment_method_types: ['card'],
      client_reference_id: input.transactionId,
      customer_email: input.customerEmail,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: config.stripe.currency,
            unit_amount: toMinorUnits(input.amount),
            product_data: {
              name: input.productName,
              description: input.description.slice(0, 500),
            },
          },
        },
      ],
      metadata: {
        transactionId: input.transactionId,
        bookingId: input.bookingId,
        paymentId: input.paymentId,
      },
      success_url: `${config.client.successUrl}?transactionId=${input.transactionId}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${config.client.cancelUrl}?transactionId=${input.transactionId}`,
    },
    // Retrying the same transaction never creates a second Stripe session.
    { idempotencyKey: `checkout_${input.transactionId}` },
  );

  if (!session.url) {
    throw new ApiError(httpStatus.BAD_GATEWAY, 'Stripe did not return a checkout URL');
  }

  return { sessionId: session.id, checkoutUrl: session.url, raw: session };
};

export const retrieveSession = async (sessionId: string): Promise<Stripe.Checkout.Session> =>
  getStripe().checkout.sessions.retrieve(sessionId, { expand: ['payment_intent'] });

export const constructWebhookEvent = (payload: Buffer, signature: string): Stripe.Event => {
  if (!config.stripe.webhookSecret) {
    throw new ApiError(
      httpStatus.SERVICE_UNAVAILABLE,
      'STRIPE_WEBHOOK_SECRET is not configured - webhook cannot be verified',
    );
  }

  try {
    return getStripe().webhooks.constructEvent(payload, signature, config.stripe.webhookSecret);
  } catch (error) {
    throw new ApiError(
      httpStatus.BAD_REQUEST,
      `Stripe webhook signature verification failed: ${(error as Error).message}`,
    );
  }
};

/** Resolves the PaymentIntent id from a session regardless of expansion state. */
export const paymentIntentIdOf = (session: Stripe.Checkout.Session): string | null => {
  if (!session.payment_intent) return null;
  return typeof session.payment_intent === 'string'
    ? session.payment_intent
    : session.payment_intent.id;
};

export const refundPaymentIntent = async (
  paymentIntentId: string,
  amount: number,
  transactionId: string,
): Promise<Stripe.Refund> =>
  getStripe().refunds.create(
    {
      payment_intent: paymentIntentId,
      amount: toMinorUnits(amount),
      reason: 'requested_by_customer',
    },
    { idempotencyKey: `refund_${transactionId}` },
  );

export const StripeGateway = {
  createCheckoutSession,
  retrieveSession,
  constructWebhookEvent,
  paymentIntentIdOf,
  refundPaymentIntent,
};
