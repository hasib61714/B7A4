import path from 'path';
import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ path: path.join(process.cwd(), '.env') });

/**
 * Every environment variable the API depends on is declared (and typed) here.
 * The process refuses to boot with an invalid configuration - a misconfigured
 * gateway secret must fail loudly at startup, never silently at runtime.
 */
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  API_PREFIX: z.string().default('/api'),

  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  /** Direct (non-pooled) connection, used by the Prisma CLI for migrations. */
  DIRECT_URL: z.string().optional(),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).optional(),
  /** Set automatically by Vercel; used to detect a serverless environment. */
  VERCEL: z.string().optional(),

  JWT_ACCESS_SECRET: z.string().min(16, 'JWT_ACCESS_SECRET must be at least 16 characters'),
  JWT_ACCESS_EXPIRES_IN: z.string().default('1d'),
  JWT_REFRESH_SECRET: z.string().min(16, 'JWT_REFRESH_SECRET must be at least 16 characters'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('30d'),
  BCRYPT_SALT_ROUNDS: z.coerce.number().int().min(8).max(15).default(12),

  CORS_ORIGINS: z.string().default('*'),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(300),

  // Where the gateway sends the user back after a checkout attempt.
  CLIENT_SUCCESS_URL: z.string().url().default('http://localhost:3000/payment/success'),
  CLIENT_FAIL_URL: z.string().url().default('http://localhost:3000/payment/fail'),
  CLIENT_CANCEL_URL: z.string().url().default('http://localhost:3000/payment/cancel'),
  SERVER_URL: z.string().url().default('http://localhost:5000'),

  // ---- Stripe -----------------------------------------------------------
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  STRIPE_CURRENCY: z.string().length(3).default('usd'),

  // ---- SSLCommerz -------------------------------------------------------
  SSLCOMMERZ_STORE_ID: z.string().optional(),
  SSLCOMMERZ_STORE_PASSWORD: z.string().optional(),
  SSLCOMMERZ_IS_LIVE: z
    .string()
    .default('false')
    .transform((value) => value.toLowerCase() === 'true'),
  SSLCOMMERZ_CURRENCY: z.string().length(3).default('BDT'),

  ADMIN_EMAIL: z.string().email().default('admin@fixitnow.com'),
  ADMIN_PASSWORD: z.string().min(6).default('Admin@1234'),
  ADMIN_NAME: z.string().default('FixItNow Admin'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `  - ${issue.path.join('.') || 'env'}: ${issue.message}`)
    .join('\n');

  console.error(`❌ Invalid environment configuration:\n${details}\n`);
  process.exit(1);
}

const env = parsed.data;

export const config = {
  env: env.NODE_ENV,
  isProduction: env.NODE_ENV === 'production',
  isTest: env.NODE_ENV === 'test',
  port: env.PORT,
  apiPrefix: env.API_PREFIX,
  serverUrl: env.SERVER_URL.replace(/\/$/, ''),

  databaseUrl: env.DATABASE_URL,
  isServerless: Boolean(env.VERCEL),
  /**
   * A serverless instance handles one request at a time, so a single
   * connection per instance is enough - and it keeps hundreds of cold starts
   * from exhausting a pooler's connection budget.
   */
  databasePoolMax: env.DATABASE_POOL_MAX ?? (env.VERCEL ? 1 : 10),

  jwt: {
    accessSecret: env.JWT_ACCESS_SECRET,
    accessExpiresIn: env.JWT_ACCESS_EXPIRES_IN,
    refreshSecret: env.JWT_REFRESH_SECRET,
    refreshExpiresIn: env.JWT_REFRESH_EXPIRES_IN,
  },

  bcryptSaltRounds: env.BCRYPT_SALT_ROUNDS,

  cors: {
    origins: env.CORS_ORIGINS.split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
  },

  rateLimit: {
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    max: env.RATE_LIMIT_MAX,
  },

  client: {
    successUrl: env.CLIENT_SUCCESS_URL,
    failUrl: env.CLIENT_FAIL_URL,
    cancelUrl: env.CLIENT_CANCEL_URL,
  },

  stripe: {
    secretKey: env.STRIPE_SECRET_KEY,
    webhookSecret: env.STRIPE_WEBHOOK_SECRET,
    currency: env.STRIPE_CURRENCY.toLowerCase(),
    get isConfigured() {
      return Boolean(env.STRIPE_SECRET_KEY);
    },
  },

  sslcommerz: {
    storeId: env.SSLCOMMERZ_STORE_ID,
    storePassword: env.SSLCOMMERZ_STORE_PASSWORD,
    isLive: env.SSLCOMMERZ_IS_LIVE,
    currency: env.SSLCOMMERZ_CURRENCY.toUpperCase(),
    get baseUrl() {
      return env.SSLCOMMERZ_IS_LIVE
        ? 'https://securepay.sslcommerz.com'
        : 'https://sandbox.sslcommerz.com';
    },
    get isConfigured() {
      return Boolean(env.SSLCOMMERZ_STORE_ID && env.SSLCOMMERZ_STORE_PASSWORD);
    },
  },

  admin: {
    email: env.ADMIN_EMAIL,
    password: env.ADMIN_PASSWORD,
    name: env.ADMIN_NAME,
  },
} as const;

export type AppConfig = typeof config;
