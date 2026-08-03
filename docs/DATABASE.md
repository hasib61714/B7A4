# Database design — FixItNow

PostgreSQL 15+, accessed through Prisma 7 with the `pg` driver adapter.
Source of truth: [`prisma/schema.prisma`](../prisma/schema.prisma).

## 1. Entity relationship diagram

```mermaid
erDiagram
    User ||--o| TechnicianProfile : "has (if TECHNICIAN)"
    User ||--o{ Booking : "places (customer)"
    User ||--o{ Payment : "pays"
    User ||--o{ Review : "writes"

    TechnicianProfile ||--o{ Service : offers
    TechnicianProfile ||--o{ AvailabilitySlot : publishes
    TechnicianProfile ||--o{ Booking : "assigned"
    TechnicianProfile ||--o{ Review : receives

    Category ||--o{ Service : groups
    Category ||--o{ Booking : classifies

    Service ||--o{ Booking : "booked as"

    Booking ||--o{ Payment : "settled by"
    Booking ||--o| Review : "rated by"

    User {
        uuid id PK
        string name
        string email UK
        string password "bcrypt hash"
        string phone
        string address
        string city
        enum role "CUSTOMER|TECHNICIAN|ADMIN"
        enum status "ACTIVE|BANNED"
        datetime passwordChangedAt "revokes older tokens"
    }

    TechnicianProfile {
        uuid id PK
        uuid userId FK,UK
        string bio
        int experienceYears
        decimal hourlyRate
        string city
        string area
        string[] skills
        boolean isVerified
        boolean isAvailable
        float avgRating "denormalised"
        int totalReviews "denormalised"
        int totalJobs "denormalised"
    }

    Category {
        uuid id PK
        string name UK
        string slug UK
        string description
        string icon
        boolean isActive
    }

    Service {
        uuid id PK
        uuid technicianId FK
        uuid categoryId FK
        string title
        decimal price
        enum priceUnit "FIXED|HOURLY"
        int durationMinutes
        boolean isActive
    }

    AvailabilitySlot {
        uuid id PK
        uuid technicianId FK
        enum dayOfWeek
        string startTime "HH:mm"
        string endTime "HH:mm"
        boolean isActive
    }

    Booking {
        uuid id PK
        string bookingCode UK
        uuid customerId FK
        uuid technicianId FK
        uuid serviceId FK
        uuid categoryId FK
        datetime scheduledAt
        int durationMinutes
        string address
        decimal amount "snapshot at booking time"
        enum status
        datetime acceptedAt
        datetime paidAt
        datetime startedAt
        datetime completedAt
        datetime cancelledAt
    }

    Payment {
        uuid id PK
        string transactionId UK
        uuid bookingId FK
        uuid customerId FK
        decimal amount
        string currency
        enum provider "STRIPE|SSLCOMMERZ"
        enum method
        enum status "PENDING|COMPLETED|FAILED|CANCELLED|REFUNDED"
        string gatewaySessionId
        string gatewayReference
        json gatewayPayload
        datetime paidAt
    }

    Review {
        uuid id PK
        uuid bookingId FK,UK
        uuid customerId FK
        uuid technicianId FK
        smallint rating "1-5"
        string comment
    }
```

## 2. Table notes

### users
One table for all three roles, discriminated by `role`. A single identity table
keeps authentication in one place; the technician-specific columns live in
`technician_profiles` so customer rows stay narrow.

`passwordChangedAt` is the token-revocation clock: any JWT whose `iat` predates
it is rejected. It is also stamped when an account is banned.

### technician_profiles
1:1 with a `TECHNICIAN` user, created in the same transaction as registration.
`avgRating` / `totalReviews` / `totalJobs` are denormalised so listing and
sorting by rating is one indexed query; they are recomputed from the source rows
inside every review write.

### services
`@@unique([technicianId, title])` — one technician cannot list the same service
twice, while different technicians can. `price` + `priceUnit` describe the
charge; a booking multiplies out `HOURLY` prices at creation.

### availability_slots
Weekday + `HH:mm` strings rather than timestamps: availability is a recurring
weekly rule, not a set of dated events. Uniqueness on
`(technicianId, dayOfWeek, startTime, endTime)` blocks exact duplicates; the API
additionally rejects *overlapping* windows, which the database cannot express.

### bookings
Carries its own `amount` and `durationMinutes` rather than reading them from
`services` at query time, so a later price or duration change never rewrites
history. Every state change has its own timestamp column, which makes the
lifecycle auditable. `bookingCode` is the human-quotable reference
(`FIN-M2K9X1-A3F7B2`).

### payments
Many-per-booking by design: a customer may abandon a checkout and retry. Only one
may be `COMPLETED`, enforced in the service layer. `transactionId` is our own
reference and doubles as the SSLCommerz `tran_id`. `gatewayPayload` keeps the raw
gateway response for reconciliation and refunds (SSLCommerz refunds need
`bank_tran_id`).

### reviews
`bookingId` is unique — one review per completed job, which also prevents
review-bombing since a review requires a paid, completed booking.

## 3. Indexes

| Table | Index | Serves |
|---|---|---|
| users | `email` (unique) | login |
| users | `(role, status)` | admin user filters |
| technician_profiles | `userId` (unique) | resolve "my profile" from JWT |
| technician_profiles | `(city, isAvailable)` | location search |
| technician_profiles | `avgRating` | sort by rating |
| categories | `name`, `slug` (unique) | lookup by slug, duplicate prevention |
| services | `(categoryId, isActive)` | browse by category |
| services | `price` | price sort/range filter |
| services | `(technicianId, title)` (unique) | duplicate prevention |
| availability_slots | `(technicianId, dayOfWeek)` | availability check on booking |
| bookings | `bookingCode` (unique) | reference lookup |
| bookings | `(customerId, status)` | customer dashboard |
| bookings | `(technicianId, status)` | technician pipeline + clash detection |
| bookings | `scheduledAt` | calendar range queries |
| payments | `transactionId` (unique) | webhook/IPN lookup — the hot path |
| payments | `(bookingId, status)` | "is this booking paid?" |
| payments | `(customerId, status)`, `gatewaySessionId` | history, callback lookup |
| reviews | `bookingId` (unique) | one review per booking |
| reviews | `(technicianId, rating)` | rating aggregation and filters |

## 4. Referential actions

| Relation | On delete | Why |
|---|---|---|
| TechnicianProfile → User | `Cascade` | The profile has no meaning without its user |
| Service → TechnicianProfile | `Cascade` | Same |
| AvailabilitySlot → TechnicianProfile | `Cascade` | Same |
| Service → Category | `Restrict` | A category in use must not disappear under live services |
| Booking → User / TechnicianProfile / Service / Category | `Restrict` | Financial history must never be orphaned |
| Payment → Booking | `Cascade` | A payment is meaningless without its booking |
| Review → Booking / User / TechnicianProfile | `Cascade` | Reviews follow the reviewed entity |

`Restrict` on bookings is deliberate: it forces the deactivate-instead-of-delete
policy at the database level, not just in application code.

## 5. Migrations & seed

```bash
npm run prisma:migrate      # create + apply (development)
npm run prisma:deploy       # apply committed migrations (production)
npm run seed                # idempotent demo dataset
```

The seed produces 1 admin, 4 customers, 6 technicians (12 services, weekly
availability), 8 categories, 12 bookings covering every status, 7 settled
payments across both gateways, and 5 reviews.
