import axios from 'axios';
import { config } from '../../../config';
import ApiError from '../../../errors/ApiError';
import { httpStatus } from '../../../shared/httpStatus';
import { logger } from '../../../shared/logger';

/**
 * Thin client over the SSLCommerz v4 hosted-checkout API.
 * @see https://developer.sslcommerz.com/doc/v4/
 */

const assertConfigured = () => {
  if (!config.sslcommerz.isConfigured) {
    throw new ApiError(
      httpStatus.SERVICE_UNAVAILABLE,
      'SSLCommerz is not configured on this server. Set SSLCOMMERZ_STORE_ID / SSLCOMMERZ_STORE_PASSWORD or use STRIPE.',
    );
  }
};

export interface SslSessionInput {
  transactionId: string;
  amount: number;
  productName: string;
  productCategory: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  customerAddress: string;
  customerCity: string;
}

export interface SslSessionResponse {
  status: string;
  failedreason?: string;
  sessionkey?: string;
  GatewayPageURL?: string;
  [key: string]: unknown;
}

export interface SslValidationResponse {
  status: string;
  tran_id?: string;
  val_id?: string;
  amount?: string;
  currency?: string;
  card_type?: string;
  bank_tran_id?: string;
  error?: string;
  [key: string]: unknown;
}

const initSession = async (input: SslSessionInput) => {
  assertConfigured();

  const payload = new URLSearchParams({
    store_id: config.sslcommerz.storeId as string,
    store_passwd: config.sslcommerz.storePassword as string,
    total_amount: input.amount.toFixed(2),
    currency: config.sslcommerz.currency,
    tran_id: input.transactionId,

    // The gateway redirects the browser back to the API, which then settles
    // the payment and forwards the user to the client application.
    success_url: `${config.serverUrl}${config.apiPrefix}/payments/sslcommerz/success`,
    fail_url: `${config.serverUrl}${config.apiPrefix}/payments/sslcommerz/fail`,
    cancel_url: `${config.serverUrl}${config.apiPrefix}/payments/sslcommerz/cancel`,
    ipn_url: `${config.serverUrl}${config.apiPrefix}/payments/sslcommerz/ipn`,

    shipping_method: 'NO',
    product_name: input.productName,
    product_category: input.productCategory,
    product_profile: 'service',

    cus_name: input.customerName,
    cus_email: input.customerEmail,
    cus_add1: input.customerAddress,
    cus_city: input.customerCity,
    cus_postcode: '1000',
    cus_country: 'Bangladesh',
    cus_phone: input.customerPhone,
  });

  const { data } = await axios.post<SslSessionResponse>(
    `${config.sslcommerz.baseUrl}/gwprocess/v4/api.php`,
    payload.toString(),
    {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      timeout: 20_000,
    },
  );

  if (data.status !== 'SUCCESS' || !data.GatewayPageURL) {
    logger.error('SSLCommerz session init failed', data);
    throw new ApiError(
      httpStatus.BAD_GATEWAY,
      `SSLCommerz refused the payment session: ${data.failedreason ?? data.status}`,
    );
  }

  return {
    sessionId: data.sessionkey as string,
    checkoutUrl: data.GatewayPageURL,
    raw: data as unknown,
  };
};

/**
 * Server-to-server verification. A callback or IPN payload is never trusted on
 * its own - the amount and transaction id are re-checked against this response.
 */
const validateTransaction = async (valId: string): Promise<SslValidationResponse> => {
  assertConfigured();

  const { data } = await axios.get<SslValidationResponse>(
    `${config.sslcommerz.baseUrl}/validator/api/validationserverAPI.php`,
    {
      params: {
        val_id: valId,
        store_id: config.sslcommerz.storeId,
        store_passwd: config.sslcommerz.storePassword,
        format: 'json',
      },
      timeout: 20_000,
    },
  );

  return data;
};

/** Looks a transaction up by our own reference - used by the confirm endpoint. */
const queryByTransactionId = async (transactionId: string): Promise<SslValidationResponse> => {
  assertConfigured();

  const { data } = await axios.get<{ APIConnect?: string; element?: SslValidationResponse[] }>(
    `${config.sslcommerz.baseUrl}/validator/api/merchantTransIDvalidationAPI.php`,
    {
      params: {
        tran_id: transactionId,
        store_id: config.sslcommerz.storeId,
        store_passwd: config.sslcommerz.storePassword,
        format: 'json',
        v: 1,
      },
      timeout: 20_000,
    },
  );

  const element = data.element?.[0];
  if (!element) {
    return { status: 'NOT_FOUND' };
  }
  return element;
};

const refund = async (bankTransactionId: string, amount: number, remarks: string) => {
  assertConfigured();

  const { data } = await axios.get<Record<string, unknown>>(
    `${config.sslcommerz.baseUrl}/validator/api/merchantTransIDvalidationAPI.php`,
    {
      params: {
        bank_tran_id: bankTransactionId,
        refund_amount: amount.toFixed(2),
        refund_remarks: remarks,
        store_id: config.sslcommerz.storeId,
        store_passwd: config.sslcommerz.storePassword,
        format: 'json',
        v: 1,
      },
      timeout: 20_000,
    },
  );

  return data;
};

const isSettled = (status?: string): boolean =>
  status === 'VALID' || status === 'VALIDATED';

export const SslCommerzGateway = {
  initSession,
  validateTransaction,
  queryByTransactionId,
  refund,
  isSettled,
};
