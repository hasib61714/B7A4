import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';
import { config } from '../config';

/**
 * Prisma 7 requires an explicit driver adapter. The `pg` pool is created here
 * rather than inside the adapter so it can be closed deliberately on shutdown -
 * Prisma's `$disconnect()` does not own a pool it did not create.
 *
 * A single client is reused across the process; in development it is cached on
 * `globalThis` so hot reloads do not exhaust the connection pool.
 */
type PrismaGlobal = typeof globalThis & {
  __fixitnowPrisma?: PrismaClient;
  __fixitnowPool?: Pool;
};

const globalForPrisma = globalThis as PrismaGlobal;

const pool =
  globalForPrisma.__fixitnowPool ??
  new Pool({
    connectionString: config.databaseUrl,
    // On serverless this is 1 (see config.databasePoolMax): each instance
    // serves one request at a time, and hundreds of cold starts would
    // otherwise exhaust a pooler's connection budget.
    max: config.databasePoolMax,
    idleTimeoutMillis: config.isServerless ? 10_000 : 30_000,
    connectionTimeoutMillis: 10_000,
  });

const createPrismaClient = (): PrismaClient =>
  new PrismaClient({
    adapter: new PrismaPg(pool),
    log: ['error', 'warn'],
  });

export const prisma: PrismaClient = globalForPrisma.__fixitnowPrisma ?? createPrismaClient();

if (!config.isProduction) {
  globalForPrisma.__fixitnowPrisma = prisma;
  globalForPrisma.__fixitnowPool = pool;
}

/** Releases the Prisma client and the underlying connection pool. */
export const disconnectDatabase = async (): Promise<void> => {
  await prisma.$disconnect();
  await pool.end();
};

export default prisma;
