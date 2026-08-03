# Deployment — Supabase (database) + Vercel (API)

Follow top to bottom. Total time ≈ 15 minutes.

---

## 1. Create the Supabase database

1. Sign in at [supabase.com](https://supabase.com) → **New project**.
2. Name it `fixitnow`, pick a strong database password (**save it**) and the
   region closest to you (`Southeast Asia (Singapore)` for Bangladesh).
3. Wait for provisioning, then open **Project Settings → Database →
   Connection string**.

You need **two** URLs from that page:

| Purpose | Which one | Port |
|---|---|---|
| `DATABASE_URL` — used by the running API | **Transaction pooler** | `6543` |
| `DIRECT_URL` — used by Prisma migrations | **Direct connection** | `5432` |

```
DATABASE_URL="postgresql://postgres.abcdefgh:YOUR-PASSWORD@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres"
DIRECT_URL="postgresql://postgres:YOUR-PASSWORD@db.abcdefgh.supabase.co:5432/postgres"
```

Replace `YOUR-PASSWORD` with the password from step 2 (URL-encode special
characters: `@` → `%40`, `#` → `%23`).

> **Why two URLs?** A pooler cannot run `CREATE TABLE` or take advisory locks,
> so migrations need the direct connection. The serverless API needs the
> pooler, because hundreds of cold starts would otherwise exhaust Postgres's
> connection limit. `prisma.config.ts` already prefers `DIRECT_URL` for the CLI.

---

## 2. Create the schema and the admin account

Do this **from your machine**, not during the Vercel build — build-time
migrations fail the deploy if the database is briefly unreachable, and this way
you also get the seeded admin account.

Put both URLs in your local `.env`, then:

```bash
npm run db:setup
```

That generates the client, applies the migration and seeds the demo data. You
should see the account table printed with `admin@fixitnow.com`.

Verify in Supabase → **Table Editor**: 8 tables, `users` with 11 rows.

---

## 3. Push to GitHub

```bash
git remote add origin https://github.com/<you>/fixitnow-backend.git
git push -u origin main
```

`.env` is git-ignored — your Supabase password is not committed.

---

## 4. Deploy to Vercel

1. [vercel.com](https://vercel.com) → **Add New → Project** → import the repo.
2. Framework preset: **Other**. Leave build/output settings untouched —
   `vercel.json` and the `vercel-build` script handle it.
3. Add the environment variables below (**Settings → Environment Variables**),
   for *Production*, *Preview* and *Development*.
4. **Deploy**.

### Environment variables

| Variable | Value |
|---|---|
| `NODE_ENV` | `production` |
| `DATABASE_URL` | Supabase **transaction pooler** URL (port 6543) |
| `DIRECT_URL` | Supabase **direct** URL (port 5432) |
| `JWT_ACCESS_SECRET` | a long random string |
| `JWT_REFRESH_SECRET` | a *different* long random string |
| `JWT_ACCESS_EXPIRES_IN` | `1d` |
| `JWT_REFRESH_EXPIRES_IN` | `30d` |
| `BCRYPT_SALT_ROUNDS` | `12` |
| `SERVER_URL` | your Vercel URL, e.g. `https://fixitnow-api.vercel.app` |
| `CORS_ORIGINS` | `*` (or your frontend origin) |
| `CLIENT_SUCCESS_URL` | where the customer lands after paying |
| `CLIENT_FAIL_URL` | after a failed payment |
| `CLIENT_CANCEL_URL` | after a cancelled payment |
| `ADMIN_EMAIL` | `admin@fixitnow.com` |
| `ADMIN_PASSWORD` | `Admin@1234` |

Generate secrets with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

> `SERVER_URL` must be the real public URL — the SSLCommerz callback and IPN
> addresses are built from it.

### Verify

```bash
curl https://<your-app>.vercel.app/health
curl https://<your-app>.vercel.app/api/services?limit=2
```

Open `https://<your-app>.vercel.app/api/docs` for Swagger UI, and log in as the
seeded admin to confirm the database is wired up.

---

## 5. Payment gateways (when you have credentials)

Add these variables in Vercel and redeploy — no code changes are needed. Until
they exist, `POST /api/payments/create` returns `503` naming what is missing;
every other endpoint works normally.

### Stripe

| Variable | Where |
|---|---|
| `STRIPE_SECRET_KEY` | [dashboard.stripe.com/test/apikeys](https://dashboard.stripe.com/test/apikeys) |
| `STRIPE_WEBHOOK_SECRET` | created in the next step |
| `STRIPE_CURRENCY` | `usd` |

Then Stripe Dashboard → **Developers → Webhooks → Add endpoint**:

- URL: `https://<your-app>.vercel.app/api/payments/webhook/stripe`
- Events: `checkout.session.completed`, `checkout.session.expired`,
  `checkout.session.async_payment_succeeded`,
  `checkout.session.async_payment_failed`
- Copy the signing secret (`whsec_…`) into `STRIPE_WEBHOOK_SECRET`.

### SSLCommerz

| Variable | Value |
|---|---|
| `SSLCOMMERZ_STORE_ID` | from your [sandbox registration](https://developer.sslcommerz.com/registration/) |
| `SSLCOMMERZ_STORE_PASSWORD` | same email |
| `SSLCOMMERZ_IS_LIVE` | `false` for sandbox |
| `SSLCOMMERZ_CURRENCY` | `BDT` |

Set the IPN URL in the SSLCommerz merchant panel to
`https://<your-app>.vercel.app/api/payments/sslcommerz/ipn`. The success / fail
/ cancel URLs are sent with each session automatically, derived from
`SERVER_URL`.

---

## 6. Serverless notes

- **Cold starts** — the first request after idle takes a second or two while a
  new instance connects. Normal for the free tier.
- **Connection pool** — each instance opens **one** connection
  (`config.databasePoolMax`). Override with `DATABASE_POOL_MAX` if you move to
  a long-running host.
- **Rate limiting** is in-memory, so limits apply per instance rather than
  globally. Fine for this project; a shared store (Redis) would be the fix at
  scale.
- **Schema changes** — run `npm run prisma:migrate` locally, commit the
  generated migration, then `npm run prisma:deploy` against `DIRECT_URL` before
  or after pushing.

---

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `Invalid environment configuration` in the build log | a required variable is missing | The log names each one — add it in Vercel and redeploy |
| `Can't reach database server` | using the pooler URL for migrations | Migrations need `DIRECT_URL` (port 5432) |
| `prepared statement already exists` | session-mode pooler | Use the **transaction** pooler (6543) |
| 500 on every route, works locally | `NODE_ENV` not set to `production` | Add it in Vercel |
| Payment returns 503 | gateway keys absent | Expected — add the keys from §5 |
| SSLCommerz never confirms | `SERVER_URL` wrong or not public | Set it to the real HTTPS Vercel URL |
