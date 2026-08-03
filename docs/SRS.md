# Software Requirements Specification — FixItNow

**Version:** 1.0 · **Status:** Implemented · **Scope:** Backend REST API only

---

## 1. Purpose

FixItNow is a two-sided marketplace for home services. Customers discover and book
vetted technicians (plumbing, electrical, cleaning, painting, AC, appliance repair,
carpentry, pest control), pay online, and review the completed job. Technicians
publish services and availability and manage their job pipeline. Admins moderate
users and the service taxonomy.

This document records what the delivered API does, not an aspiration.

## 2. Actors

| Actor | Description | Provisioning |
|---|---|---|
| **Customer** | Books and pays for services | Self-registration (`role: CUSTOMER`) |
| **Technician** | Provides services | Self-registration (`role: TECHNICIAN`) — profile row is created in the same transaction |
| **Admin** | Platform moderator | Seed script only — **never** self-registered |
| **Payment gateway** | Stripe / SSLCommerz | External system, authenticated by signature or server-to-server validation |

## 3. Functional requirements

### 3.1 Authentication & accounts

| ID | Requirement |
|---|---|
| FR-1.1 | A visitor can register as CUSTOMER or TECHNICIAN. `ADMIN` is rejected by the request schema. |
| FR-1.2 | Passwords are stored as bcrypt hashes (configurable cost, default 12) and never returned by any endpoint. |
| FR-1.3 | Login returns a short-lived access token (JWT) and a long-lived refresh token, also set as an httpOnly cookie. |
| FR-1.4 | Login failures return one identical message for "unknown email" and "wrong password" (no user enumeration). |
| FR-1.5 | Every authenticated request re-loads the user, so a banned or deleted account loses access immediately. |
| FR-1.6 | Changing the password invalidates all previously issued tokens (`passwordChangedAt` vs. token `iat`). |
| FR-1.7 | A banned user cannot log in and existing tokens stop working. |

### 3.2 Discovery (public, no token)

| ID | Requirement |
|---|---|
| FR-2.1 | List categories, services and technicians with pagination, sorting and filtering. |
| FR-2.2 | Services filter by search term, category (id or slug), technician, city, price range, price unit and minimum technician rating. |
| FR-2.3 | Technicians filter by search term, city, category, rating, hourly-rate range, availability and verification. |
| FR-2.4 | A technician's public page returns their active services, weekly availability and 20 most recent reviews. |
| FR-2.5 | Banned technicians and inactive services never appear in public results. |
| FR-2.6 | Sorting is restricted to a per-endpoint whitelist; `limit` is capped at 100. |

### 3.3 Technician workspace (role: TECHNICIAN)

| ID | Requirement |
|---|---|
| FR-3.1 | Read and update own profile (bio, experience, rate, city/area, skills, availability toggle). |
| FR-3.2 | Publish, update and retire services. A service title is unique per technician. |
| FR-3.3 | Retiring a service that has bookings deactivates it instead of deleting it. |
| FR-3.4 | Replace the weekly availability in one call. Overlapping slots on the same day are rejected. |
| FR-3.5 | List assigned bookings; accept, decline (reason required), start and complete them. |
| FR-3.6 | A technician can only act on bookings assigned to them. |

### 3.4 Bookings

| ID | Requirement |
|---|---|
| FR-4.1 | A customer books a specific service at a future date-time with a service address. |
| FR-4.2 | The request is rejected if the technician is unavailable, the slot falls outside published availability, or it overlaps another live booking. |
| FR-4.3 | A user cannot book their own service. |
| FR-4.4 | The amount is captured at booking time: fixed price, or hourly rate pro-rated over the service duration. |
| FR-4.5 | Booking status follows the state machine in §5. Illegal transitions return 400 with an explanatory hint. |
| FR-4.6 | Work cannot start until payment is settled. |
| FR-4.7 | A customer may cancel while the booking is REQUESTED, ACCEPTED or PAID — never after work starts. |
| FR-4.8 | Cancelling a paid booking triggers a refund through the original gateway. |
| FR-4.9 | List results are scoped by role: customers see their own, technicians see assigned, admins see all. |

### 3.5 Payments

| ID | Requirement |
|---|---|
| FR-5.1 | Payments are processed by **Stripe** or **SSLCommerz**. There is no cash/simulated option. |
| FR-5.2 | Only the owning customer can pay, and only for an ACCEPTED booking. |
| FR-5.3 | A payment row is created before the gateway session, so a callback can never arrive before its record exists. |
| FR-5.4 | Settlement is idempotent: webhook, IPN and manual confirmation converge on one code path and one COMPLETED payment. |
| FR-5.5 | The gateway is always re-queried server-side. A browser redirect alone never settles a payment. |
| FR-5.6 | The gateway-reported amount is compared with the stored amount; a mismatch fails the payment. |
| FR-5.7 | Stripe webhooks are verified against the raw request body and `STRIPE_WEBHOOK_SECRET`. |
| FR-5.8 | SSLCommerz callbacks are verified by calling the validation API with `val_id`. |
| FR-5.9 | Payment history is scoped by role, with a settled-total summary. |
| FR-5.10 | A failed refund is recorded for manual follow-up rather than silently marked complete. |

### 3.6 Reviews

| ID | Requirement |
|---|---|
| FR-6.1 | Only the booking's customer may review it, and only after COMPLETED. |
| FR-6.2 | One review per booking. |
| FR-6.3 | Rating is an integer 1–5. |
| FR-6.4 | Creating, editing or deleting a review recalculates the technician's `avgRating` and `totalReviews` from source rows inside the same transaction. |
| FR-6.5 | Admins may delete any review (moderation); customers only their own. |

### 3.7 Administration

| ID | Requirement |
|---|---|
| FR-7.1 | List/inspect all users with search and filters. |
| FR-7.2 | Ban or reinstate a user. Banning invalidates their tokens and takes a technician off the market. |
| FR-7.3 | Admin accounts cannot be banned, and an admin cannot change their own status. |
| FR-7.4 | Full CRUD over service categories; a category in use is deactivated rather than deleted. |
| FR-7.5 | Set or clear a technician's verified badge. |
| FR-7.6 | Dashboard aggregates: users by role, technicians, catalogue size, bookings by status, revenue by gateway, review stats. |

## 4. Non-functional requirements

| ID | Requirement | How it is met |
|---|---|---|
| NFR-1 | Consistent responses | One success envelope and one error envelope, applied globally |
| NFR-2 | Input validation | Zod schemas on body/query/params for every endpoint; unknown fields rejected |
| NFR-3 | Security | helmet, CORS allow-list, rate limiting (tighter on auth), bcrypt, JWT, no secrets in responses |
| NFR-4 | Fail fast | Environment is schema-validated at boot; the process exits on invalid configuration |
| NFR-5 | Data integrity | Multi-row writes run in transactions; FK constraints with deliberate cascade/restrict rules |
| NFR-6 | Performance | Indexes on every filtered/sorted column; pagination mandatory; `limit` capped at 100 |
| NFR-7 | Observability | Structured JSON logs in production, request logging, `/health` endpoint |
| NFR-8 | Documentation | OpenAPI 3 served as Swagger UI + JSON; Postman collection with 60 requests |
| NFR-9 | Testability | 75 automated tests (unit + integration against a real PostgreSQL instance) |
| NFR-10 | Graceful shutdown | SIGINT/SIGTERM drain in-flight requests, then close the connection pool |

## 5. Booking state machine

```
                    ┌─────────────┐
                    │  REQUESTED  │ ── technician declines ──► DECLINED (terminal)
                    └──────┬──────┘
                 technician accepts
                           ▼
                    ┌─────────────┐
                    │  ACCEPTED   │
                    └──────┬──────┘
              customer pays (Stripe / SSLCommerz)
                           ▼
                    ┌─────────────┐
                    │    PAID     │
                    └──────┬──────┘
                  technician starts work
                           ▼
                    ┌─────────────┐
                    │ IN_PROGRESS │
                    └──────┬──────┘
                 technician completes
                           ▼
                    ┌─────────────┐
                    │  COMPLETED  │ ──► review may be written
                    └─────────────┘

CANCELLED ◄── customer cancels, allowed from REQUESTED | ACCEPTED | PAID
              (a settled payment is refunded)
```

Enforced centrally in `booking.service.ts`; any other transition returns
`400` with the reason in `errorDetails`.

## 6. Out of scope

Real-time notifications, chat, technician payouts/commission settlement,
multi-currency conversion, geo-radius search, and any frontend application.
