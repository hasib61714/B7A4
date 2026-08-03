import 'dotenv/config';
import { defineConfig } from 'prisma/config';

/**
 * The CLI (migrate, studio, db pull) must talk to the database directly.
 * Poolers such as Supabase's PgBouncer endpoint cannot run DDL or advisory
 * locks, so `DIRECT_URL` takes precedence here while the application keeps
 * using the pooled `DATABASE_URL` at runtime.
 */
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    url: process.env['DIRECT_URL'] || process.env['DATABASE_URL'],
    // Only used by `prisma migrate dev`, and only when the connection user is
    // not allowed to create the temporary shadow database itself.
    ...(process.env['SHADOW_DATABASE_URL']
      ? { shadowDatabaseUrl: process.env['SHADOW_DATABASE_URL'] }
      : {}),
  },
});
