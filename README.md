# FixItNow 🔧

**Your Trusted Home Service Platform** — a production-grade REST API for a home
services marketplace. Customers book vetted technicians, pay online through
**Stripe** or **SSLCommerz**, and review the work. Technicians manage services,
availability and their job pipeline. Admins moderate the platform.

Built with **Node.js · Express · TypeScript · PostgreSQL · Prisma · JWT**.

---

## 📋 Submission

| Item | Value |
|---|---|
| **Backend repo** | _add your GitHub URL_ |
| **Live API** | _add your deployment URL_ |
| **API docs (Swagger)** | `{LIVE_URL}/api/docs` · local: http://localhost:5000/api/docs |
| **OpenAPI JSON** | `{LIVE_URL}/api/docs.json` (import straight into Postman) |
| **Postman collection** | [`postman/FixItNow.postman_collection.json`](./postman/FixItNow.postman_collection.json) — 60 requests |
| **Demo video** | _add your Loom / Drive link_ |
| **Admin email** | `admin@fixitnow.com` |
| **Admin password** | `Admin@1234` |

Demo accounts created by the seed (all share the password `Pass@1234`):

| Role | Email |
|---|---|
| Customer | `rahim@example.com` |
| Technician | `karim.plumber@fixitnow.com` |
| Admin | `admin@fixitnow.com` (password `Admin@1234`) |

---

## ✅ Mandatory requirements

| # | Requirement | Status |
|---|---|---|
| 1 | **API documentation** | OpenAPI 3 spec served as Swagger UI at `/api/docs`, raw JSON at `/api/docs.json`, plus a 60-request Postman collection |
| 2 | **Consistent error responses** | Every failure returns `{ success, statusCode, message, errorDetails }` from one global handler |
| 3 | **20+ meaningful commits** | Incremental history, one concern per commit |
| 4 | **Input validation** | Zod schemas on body/query/params for every endpoint, with field-level messages |
| 5 | **Admin credentials** | `admin@fixitnow.com` / `Admin@1234` (seeded, configurable via `.env`) |
| 6 | **Payment integration** | Real **Stripe** Checkout *and* **SSLCommerz** v4 — signed webhooks, IPN validation, refunds. No simulated payments. |

---

## 🛠 Tech stack

| Layer | Choice |
|---|---|
| Runtime | Node.js 20+ |
| Framework | Express 4 |
| Language | TypeScript 5 (strict) |
| Database | PostgreSQL |
| ORM | Prisma 7 (`pg` driver adapter) |
| Auth | JWT access + refresh tokens, bcrypt |
| Validation | Zod 4 |
| Payments | Stripe SDK · SSLCommerz v4 REST |
| Docs | OpenAPI 3 + Swagger UI |
| Tests | Jest + Supertest (75 tests) |
| Security | helmet, CORS allow-list, rate limiting |

---

## 🚀 Getting started

### 1. Prerequisites
Node.js ≥ 20 and a PostgreSQL database (local, Neon, Supabase, Render — anything
with a connection string).

### 2. Install

```bash
git clone <your-repo-url>
cd fixitnow-backend
npm install
```

### 3. Configure

```bash
cp .env.example .env
```

Fill in at minimum `DATABASE_URL`, `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET`.
The server validates the whole file at boot and **refuses to start** with an
invalid configuration, naming every offending variable.

> No Postgres handy? `npx prisma dev` starts a local one and prints a
> `DATABASE_URL` you can paste straight in.

### 4. Migrate and seed

Pointing at a fresh database (local or cloud) is one command:

```bash
npm run db:setup            # generate client + apply migrations + seed
```

Or step by step during development:

```bash
npm run prisma:migrate      # create/alter the schema, generating a new migration
npm run seed                # demo data + admin account
```

### 5. Run

```bash
npm run dev                 # http://localhost:5000
```

Open **http://localhost:5000/api/docs** for interactive documentation.

```bash
npm run build && npm start  # production build
npm test                    # 75 tests
npm run lint                # ESLint
npm run typecheck           # tsc --noEmit
```

---

## 📡 API reference

Base URL: `/api` · Auth: `Authorization: Bearer <accessToken>`

### Response format

Success:

```json
{
  "success": true,
  "statusCode": 200,
  "message": "Services retrieved successfully",
  "meta": { "page": 1, "limit": 10, "total": 42, "totalPages": 5 },
  "data": [ ... ]
}
```

Error:

```json
{
  "success": false,
  "statusCode": 400,
  "message": "Validation failed",
  "errorDetails": [
    { "path": "body.email", "message": "A valid email address is required" }
  ]
}
```

### Endpoints

#### Auth
| Method | Endpoint | Access | Description |
|---|---|---|---|
| POST | `/api/auth/register` | Public | Register a customer or technician |
| POST | `/api/auth/login` | Public | Log in, returns access + refresh tokens |
| POST | `/api/auth/refresh-token` | Public | New access token from the refresh cookie/body |
| GET | `/api/auth/me` | Authenticated | Current user (with technician profile) |
| POST | `/api/auth/change-password` | Authenticated | Change password, revokes old tokens |
| POST | `/api/auth/logout` | Public | Clear the refresh cookie |

#### Users
| Method | Endpoint | Access | Description |
|---|---|---|---|
| PATCH | `/api/users/profile` | Authenticated | Update own profile |
| GET | `/api/users/stats` | Customer | Booking and spend summary |

#### Discovery (public)
| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/categories` | Categories, paginated + searchable |
| GET | `/api/categories/:id` | One category |
| GET | `/api/services` | Browse services — filter by `searchTerm`, `categoryId`, `categorySlug`, `technicianId`, `city`, `minPrice`, `maxPrice`, `minRating`, `priceUnit` |
| GET | `/api/services/:id` | Service with technician + availability |
| GET | `/api/technicians` | Browse technicians — filter by `searchTerm`, `city`, `categoryId`, `minRating`, `minRate`, `maxRate`, `isAvailable`, `isVerified` |
| GET | `/api/technicians/:id` | Profile with services and reviews |
| GET | `/api/technicians/:id/availability` | Weekly availability |

#### Bookings
| Method | Endpoint | Access | Description |
|---|---|---|---|
| POST | `/api/bookings` | Customer | Create a booking |
| GET | `/api/bookings` | Authenticated | Role-scoped list |
| GET | `/api/bookings/:id` | Owner / assigned / admin | Booking details |
| PATCH | `/api/bookings/:id/cancel` | Customer | Cancel (refunds a settled payment) |

#### Payments
| Method | Endpoint | Access | Description |
|---|---|---|---|
| POST | `/api/payments/create` | Customer | Checkout session for an ACCEPTED booking |
| POST | `/api/payments/confirm` | Customer | Verify with the gateway and settle |
| GET | `/api/payments` | Authenticated | Role-scoped history + settled total |
| GET | `/api/payments/:id` | Owner / technician / admin | Payment details |
| POST | `/api/payments/webhook/stripe` | Stripe | Signature-verified webhook |
| POST | `/api/payments/sslcommerz/ipn` | SSLCommerz | Validated IPN |
| GET/POST | `/api/payments/sslcommerz/{success,fail,cancel}` | SSLCommerz | Redirect handlers |

#### Technician workspace
| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/technician/profile` | My profile |
| PUT | `/api/technician/profile` | Update profile |
| PUT | `/api/technician/availability` | Replace weekly availability |
| GET | `/api/technician/services` | My services |
| POST | `/api/technician/services` | Publish a service |
| PATCH | `/api/technician/services/:id` | Update a service |
| DELETE | `/api/technician/services/:id` | Retire a service |
| GET | `/api/technician/bookings` | Assigned bookings |
| PATCH | `/api/technician/bookings/:id` | Accept / decline / start / complete |

#### Reviews
| Method | Endpoint | Access | Description |
|---|---|---|---|
| GET | `/api/reviews` | Public | Reviews + rating distribution |
| GET | `/api/reviews/:id` | Public | One review |
| POST | `/api/reviews` | Customer | Review a COMPLETED booking |
| PATCH | `/api/reviews/:id` | Owner | Edit (recomputes the average) |
| DELETE | `/api/reviews/:id` | Owner / admin | Delete |

#### Admin
| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/admin/users` | All users, filterable |
| GET | `/api/admin/users/:id` | User with recent bookings |
| PATCH | `/api/admin/users/:id` | Ban / reinstate |
| PATCH | `/api/admin/technicians/:id/verify` | Set the verified badge |
| GET | `/api/admin/bookings` | Every booking |
| GET/POST | `/api/admin/categories` | List / create categories |
| PATCH/DELETE | `/api/admin/categories/:id` | Update / remove a category |
| GET | `/api/admin/stats` | Platform dashboard |

---

## 🔄 Booking lifecycle

```
REQUESTED ──accept──► ACCEPTED ──pay──► PAID ──start──► IN_PROGRESS ──complete──► COMPLETED ──► review
    │
    └──decline──► DECLINED

CANCELLED ◄── customer cancels from REQUESTED | ACCEPTED | PAID (settled payment is refunded)
```

Rules the API enforces:

- A booking must be **ACCEPTED** before it can be paid.
- Work cannot start until payment is **settled**.
- A technician can only act on bookings assigned to them.
- Declining requires a reason.
- Cancelling is impossible once work has started.
- A review requires a **COMPLETED** booking, and only one per booking.

---

## 💳 Payments

Two real gateways, chosen per payment with `provider: "STRIPE" | "SSLCOMMERZ"`.

```
1. POST /api/payments/create   → PENDING payment row + hosted checkout session
2. Customer completes payment on the gateway's page
3. Settlement, whichever arrives first:
     • Stripe webhook            (signature verified against the raw body)
     • SSLCommerz IPN            (val_id re-validated server-to-server)
     • POST /api/payments/confirm (client-driven, re-queries the gateway)
4. Payment → COMPLETED, Booking → PAID
```

Settlement is **idempotent** — all three routes converge on one function that
returns early if the payment is already settled, so gateway retries and page
refreshes cannot double-credit a booking. The amount reported by the gateway is
compared against the stored amount before anything is credited; a mismatch fails
the payment.

### Stripe setup

1. Get a test key from the [Stripe dashboard](https://dashboard.stripe.com/test/apikeys) → `STRIPE_SECRET_KEY`.
2. Forward webhooks locally and copy the printed signing secret into `STRIPE_WEBHOOK_SECRET`:

   ```bash
   stripe listen --forward-to localhost:5000/api/payments/webhook/stripe
   ```

3. Test card `4242 4242 4242 4242`, any future expiry, any CVC.

### SSLCommerz setup

1. Register for [sandbox credentials](https://developer.sslcommerz.com/registration/) → `SSLCOMMERZ_STORE_ID`, `SSLCOMMERZ_STORE_PASSWORD`.
2. Keep `SSLCOMMERZ_IS_LIVE=false` for the sandbox.
3. `SERVER_URL` must be publicly reachable for IPN — use `ngrok http 5000` locally.

If a gateway is not configured, `/api/payments/create` returns **503** with a
message naming the missing variables, and no orphan payment row is written.

---

## 🔐 Security

- bcrypt password hashing; hashes never leave the service layer
- Access/refresh token split, refresh token in an httpOnly cookie
- Banning a user or changing a password revokes tokens **immediately**
- Role guards on routes **plus** ownership checks on the row
- `.strict()` schemas reject unknown fields — no mass assignment of `role`, `status` or `avgRating`
- Sort fields whitelisted per endpoint; `limit` capped at 100
- Rate limiting: 300 req/15 min globally, 20/15 min on login and register
- helmet headers, CORS allow-list, identical login-failure messages
- Stack traces never returned in production

---

## 🧪 Tests

```bash
npm test              # 75 tests
npm run test:coverage
```

| Suite | Covers |
|---|---|
| Unit | pagination/sort guards, every Zod schema, error normalisation, bcrypt, JWT |
| Integration | real HTTP through the full stack against PostgreSQL: auth, RBAC, discovery, the complete booking lifecycle, payment settlement idempotency, amount-mismatch rejection, review aggregation, admin moderation, token revocation |

---

## 🚢 Deployment

**➡️ Step-by-step guide: [`docs/DEPLOYMENT.md`](./docs/DEPLOYMENT.md)** (Supabase + Vercel, ~15 min)

| Target | File | Notes |
|---|---|---|
| **Vercel** | `vercel.json`, `api/index.ts` | Serverless — every route goes to one Express function |
| **Render** | `render.yaml` | Blueprint provisions the API + managed Postgres |
| **Docker** | `Dockerfile` | Multi-stage, non-root, health-checked |

Short version for Supabase + Vercel:

1. Create the Supabase project; take **two** connection strings — the
   **transaction pooler** (port 6543) as `DATABASE_URL`, and the **direct**
   connection (port 5432) as `DIRECT_URL`. A pooler cannot run migrations.
2. Locally, with both in `.env`: `npm run db:setup` — migrates and seeds the admin.
3. Push to GitHub, import the repo on Vercel, framework preset **Other**.
4. Add the environment variables from `.env.example`; `SERVER_URL` must be the
   real Vercel HTTPS URL, since gateway callbacks are built from it.
5. Deploy, then check `/health` and `/api/docs`.
6. Add gateway keys whenever you're ready — no code changes, no redeploy of
   anything but the environment.

---

## 📚 Documentation

| Document | Contents |
|---|---|
| [`docs/SRS.md`](./docs/SRS.md) | Requirements, actors, state machine |
| [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) | Layering, design decisions, error handling, security |
| [`docs/DATABASE.md`](./docs/DATABASE.md) | ERD, table notes, indexes, referential actions |
| `/api/docs` | Interactive Swagger UI |

---

## 📁 Project structure

```
src/
├── app.ts              Express assembly
├── server.ts           Bootstrap + graceful shutdown
├── config/             Zod-validated environment
├── docs/               OpenAPI document
├── errors/             ApiError + Zod/Prisma normalisers
├── middlewares/        auth, validation, rate limit, 404, error handler
├── modules/            auth · user · category · service · technician
│                       booking · payment · review · admin
├── routes/             Mount table
└── shared/             prisma, jwt, password, pagination, response, logger

prisma/                 schema.prisma · migrations · seed.ts
tests/                  unit + integration
postman/                Postman collection
docs/                   SRS · architecture · database
```

---

## 📄 License

MIT
