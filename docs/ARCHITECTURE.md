# Architecture — FixItNow API

## 1. Style

A modular monolith with a strict three-layer split per feature. Each module owns
its routes, validation, HTTP handling and business rules; nothing reaches across
into another module's internals except through its exported service.

```
Request
   │
   ▼
┌──────────────────────────────────────────────────────────────┐
│ App middleware                                               │
│ helmet → CORS → compression → cookies → morgan               │
│ → raw body (Stripe webhook only) → JSON / urlencoded         │
│ → rate limit                                                 │
└───────────────────────────┬──────────────────────────────────┘
                            ▼
┌──────────────────────────────────────────────────────────────┐
│ Route          auth(...roles) → validateRequest(zodSchema)   │
├──────────────────────────────────────────────────────────────┤
│ Controller     reads req, calls service, sendResponse()      │
│                — no business rules, no Prisma                │
├──────────────────────────────────────────────────────────────┤
│ Service        business rules, authorisation on the row,     │
│                transactions, Prisma queries                  │
├──────────────────────────────────────────────────────────────┤
│ Prisma Client (driver adapter) → PostgreSQL                  │
└──────────────────────────────────────────────────────────────┘
                            │ throws
                            ▼
              globalErrorHandler → single error envelope
```

## 2. Layout

```
src/
├── app.ts                  Express assembly (middleware order matters here)
├── server.ts               Bootstrap, signal handling, graceful shutdown
├── config/                 Zod-validated environment → typed config object
├── docs/                   OpenAPI 3 document (components, paths)
├── errors/                 ApiError + Zod/Prisma error normalisers
├── middlewares/            auth, validateRequest, rate limit, 404, error handler
├── modules/
│   ├── auth/               register, login, refresh, me, change password
│   ├── user/               self-service profile, customer stats
│   ├── category/           public reads, admin writes
│   ├── service/            public catalogue + technician-owned CRUD
│   ├── technician/         public discovery + authenticated workspace
│   ├── booking/            lifecycle state machine, clash detection
│   ├── payment/            orchestration + gateways/{stripe,sslcommerz}
│   ├── review/             reviews + rating aggregation
│   └── admin/              moderation, verification, dashboard
├── routes/index.ts         Mount table
├── shared/                 prisma, jwt, password, pagination, response, logger
└── generated/prisma/       Prisma 7 client (generated, git-ignored)
```

Every module follows the same four files: `*.route.ts`, `*.controller.ts`,
`*.service.ts`, `*.validation.ts`. Predictable structure over clever structure.

## 3. Key decisions

### 3.1 Authorisation is enforced in the service, not only the route

`auth('TECHNICIAN')` proves *a* technician is calling. It cannot prove this is
*their* booking. Ownership is therefore re-checked against the row inside the
service (`booking.technicianId !== profile.id → 403`). Route guards and row
guards answer different questions and both are required.

### 3.2 Tokens are verified against the database on every request

A stateless JWT check alone would let a banned user keep working until their
token expired. `auth()` re-loads the user and compares the token's `iat` against
`passwordChangedAt`, so ban and password-change take effect immediately. The cost
is one indexed primary-key lookup per request.

### 3.3 One settlement path for payments

Three things can report a successful payment: the Stripe webhook, the SSLCommerz
IPN, and the customer-driven confirm endpoint. All three funnel into
`PaymentService.settle()`, which is idempotent — it returns early if the payment
is already `COMPLETED`. This is what makes gateway retries and a customer
refreshing the success page harmless.

Verification is always server-to-server. A redirect back to the success URL is
treated as a hint, never as proof: Stripe sessions are re-retrieved, SSLCommerz
`val_id`s are re-validated, and the gateway-reported amount is compared with the
stored amount before anything is credited.

### 3.4 Money

Stored as `Decimal(10,2)` — never float. The booking amount is snapshotted at
creation time so a later price change cannot alter an existing booking. Stripe is
charged in minor units (`× 100`); SSLCommerz takes a decimal string.

### 3.5 Denormalised ratings

`avgRating`, `totalReviews` and `totalJobs` live on `TechnicianProfile` so search
and sort stay a single indexed query. They are recomputed with an aggregate over
the source rows inside the same transaction as the review write, so they cannot
drift from reality.

### 3.6 Deletion policy

Rows referenced by history are never hard-deleted. A category with services, or a
service with bookings, is deactivated (`isActive: false`) so past bookings keep
resolvable context. Hard deletion only happens when nothing references the row.

### 3.7 Availability and double-booking

Two independent checks guard the calendar:

1. **Availability** — the requested window must fit entirely inside a published
   slot for that weekday. A technician with no published slots accepts any time.
2. **Clash** — no other booking in `REQUESTED/ACCEPTED/PAID/IN_PROGRESS` may
   overlap. Because end-time is derived (`scheduledAt + durationMinutes`), the
   query narrows to a 24-hour window in SQL and the overlap test runs in memory
   on that small set.

### 3.8 Raw body for Stripe

Stripe signs the exact bytes it sends, so the webhook route is mounted with
`express.raw()` *before* `express.json()`. Everything else uses parsed JSON.
SSLCommerz posts `application/x-www-form-urlencoded`, which is why the urlencoded
parser is also registered.

### 3.9 Connection pooling

Prisma 7 requires a driver adapter. The `pg` pool is created explicitly rather
than delegated to the adapter, so `disconnectDatabase()` can close it on SIGTERM
and at the end of the test run — `prisma.$disconnect()` does not own a pool it
did not create.

## 4. Error handling

Everything thrown converges on `globalErrorHandler`, which recognises:

| Thrown | Status | Message source |
|---|---|---|
| `ZodError` | 400 | Field-level issues, path preserved (`body.email`) |
| `ApiError` | as thrown | Explicit domain message |
| `P2002` unique violation | 409 | Offending field names |
| `P2003` FK violation | 400 | Referenced record does not exist |
| `P2025` not found | 404 | Prisma cause |
| `PrismaClientInitializationError` | 503 | Database unreachable |
| `JsonWebTokenError` | 401 | Invalid token |
| malformed JSON body | 400 | Parser message |
| anything else | 500 | Generic message; stack logged, hidden in production |

Response shape, always:

```json
{ "success": false, "statusCode": 409, "message": "…", "errorDetails": [{ "path": "email", "message": "…" }] }
```

## 5. Security posture

- bcrypt password hashing; hashes never leave the service layer
- Access/refresh token split, refresh token in an httpOnly cookie
- Ban and password change revoke live tokens
- RBAC at the route, ownership checks at the row
- Zod `.strict()` on write schemas — unknown fields are rejected, so mass
  assignment (`role: "ADMIN"`, `status`, `avgRating`) is impossible
- Sort fields whitelisted per endpoint; `limit` capped at 100
- Rate limiting: 300 req / 15 min globally, 20 / 15 min on login and register
- helmet security headers; CORS origin allow-list
- Webhook signature verification and server-side payment re-validation
- Identical login failure message regardless of cause
- Stack traces suppressed in production responses
- Secrets only ever from environment; `.env` is git-ignored

## 6. Test strategy

| Layer | What is covered |
|---|---|
| Unit | pagination/sorting guards, every Zod schema, error normalisation, bcrypt, JWT |
| Integration | real HTTP through the full middleware stack against a live PostgreSQL: auth, RBAC, discovery, the whole booking lifecycle, payment settlement idempotency and amount-mismatch rejection, review aggregation, admin moderation, token revocation |

75 tests, run serially against one database, cleaning up the rows they create.
