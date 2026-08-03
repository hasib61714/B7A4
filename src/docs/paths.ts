/* eslint-disable @typescript-eslint/no-explicit-any */

/** Every documented endpoint. Kept separate from `openapi.ts` for readability. */

const jsonBody = (schema: unknown, example?: unknown) => ({
  required: true,
  content: { 'application/json': { schema, ...(example ? { example } : {}) } },
});

const ok = (description: string, dataSchema: unknown, withMeta = false) => ({
  description,
  content: {
    'application/json': {
      schema: {
        allOf: [
          { $ref: '#/components/schemas/SuccessEnvelope' },
          {
            type: 'object',
            properties: {
              ...(withMeta ? { meta: { $ref: '#/components/schemas/PaginationMeta' } } : {}),
              data: dataSchema,
            },
          },
        ],
      },
    },
  },
});

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const arrayOf = (name: string) => ({ type: 'array', items: ref(name) });

const errors = (...names: Array<'BadRequest' | 'Unauthorized' | 'Forbidden' | 'NotFound' | 'Conflict'>) =>
  names.reduce<Record<string, unknown>>((acc, name) => {
    const code = {
      BadRequest: '400',
      Unauthorized: '401',
      Forbidden: '403',
      NotFound: '404',
      Conflict: '409',
    }[name];
    acc[code] = { $ref: `#/components/responses/${name}` };
    return acc;
  }, {});

const pagination = [
  { $ref: '#/components/parameters/PageParam' },
  { $ref: '#/components/parameters/LimitParam' },
  { $ref: '#/components/parameters/SortByParam' },
  { $ref: '#/components/parameters/SortOrderParam' },
];

const idPath = [{ $ref: '#/components/parameters/IdParam' }];
const secured = [{ bearerAuth: [] }];

const query = (name: string, schema: unknown, description?: string) => ({
  name,
  in: 'query',
  schema,
  ...(description ? { description } : {}),
});

export const paths: Record<string, any> = {
  // =========================================================================
  // Auth
  // =========================================================================
  '/auth/register': {
    post: {
      tags: ['Auth'],
      summary: 'Register a customer or technician',
      description:
        'Creates the account and, for `TECHNICIAN`, its technician profile in the same transaction. Admin accounts cannot be self-registered.',
      requestBody: jsonBody(
        {
          type: 'object',
          required: ['name', 'email', 'password'],
          properties: {
            name: { type: 'string', minLength: 2, maxLength: 100 },
            email: { type: 'string', format: 'email' },
            password: {
              type: 'string',
              minLength: 6,
              description: 'At least 6 characters, containing a letter and a number',
            },
            role: { type: 'string', enum: ['CUSTOMER', 'TECHNICIAN'], default: 'CUSTOMER' },
            phone: { type: 'string' },
            address: { type: 'string' },
            city: { type: 'string' },
            bio: { type: 'string', description: 'Technician only' },
            experienceYears: { type: 'integer', description: 'Technician only' },
            hourlyRate: { type: 'number', description: 'Technician only' },
            skills: { type: 'array', items: { type: 'string' }, description: 'Technician only' },
          },
        },
        {
          name: 'Karim Mia',
          email: 'karim.plumber@example.com',
          password: 'Tech@1234',
          role: 'TECHNICIAN',
          phone: '+8801711000010',
          city: 'Dhaka',
          bio: '10 years of residential plumbing experience',
          experienceYears: 10,
          hourlyRate: 800,
          skills: ['Pipe fitting', 'Leak repair'],
        },
      ),
      responses: {
        201: ok('Account created', ref('AuthResult')),
        ...errors('BadRequest', 'Conflict'),
      },
    },
  },

  '/auth/login': {
    post: {
      tags: ['Auth'],
      summary: 'Log in and receive tokens',
      requestBody: jsonBody(
        {
          type: 'object',
          required: ['email', 'password'],
          properties: {
            email: { type: 'string', format: 'email' },
            password: { type: 'string' },
          },
        },
        { email: 'admin@fixitnow.com', password: 'Admin@1234' },
      ),
      responses: {
        200: ok('Login successful', ref('AuthResult')),
        ...errors('BadRequest', 'Unauthorized', 'Forbidden'),
      },
    },
  },

  '/auth/refresh-token': {
    post: {
      tags: ['Auth'],
      summary: 'Exchange a refresh token for a new access token',
      description:
        'Reads the refresh token from the httpOnly `refreshToken` cookie, or from the request body.',
      requestBody: {
        required: false,
        content: {
          'application/json': {
            schema: { type: 'object', properties: { refreshToken: { type: 'string' } } },
          },
        },
      },
      responses: {
        200: ok('New access token issued', {
          type: 'object',
          properties: { user: ref('User'), accessToken: { type: 'string' } },
        }),
        ...errors('Unauthorized', 'Forbidden'),
      },
    },
  },

  '/auth/me': {
    get: {
      tags: ['Auth'],
      summary: 'Get the authenticated user',
      security: secured,
      responses: {
        200: ok('Current user', ref('User')),
        ...errors('Unauthorized'),
      },
    },
  },

  '/auth/change-password': {
    post: {
      tags: ['Auth'],
      summary: 'Change the current password',
      description: 'Invalidates every previously issued token for this account.',
      security: secured,
      requestBody: jsonBody({
        type: 'object',
        required: ['oldPassword', 'newPassword'],
        properties: {
          oldPassword: { type: 'string' },
          newPassword: { type: 'string', minLength: 6 },
        },
      }),
      responses: {
        200: ok('Password changed', { nullable: true }),
        ...errors('BadRequest', 'Unauthorized'),
      },
    },
  },

  '/auth/logout': {
    post: {
      tags: ['Auth'],
      summary: 'Clear the refresh token cookie',
      responses: { 200: ok('Logged out', { nullable: true }) },
    },
  },

  // =========================================================================
  // Users
  // =========================================================================
  '/users/profile': {
    patch: {
      tags: ['Users'],
      summary: 'Update your own profile',
      security: secured,
      requestBody: jsonBody({
        type: 'object',
        properties: {
          name: { type: 'string' },
          phone: { type: 'string' },
          address: { type: 'string' },
          city: { type: 'string' },
          avatarUrl: { type: 'string', format: 'uri' },
        },
      }),
      responses: {
        200: ok('Profile updated', ref('User')),
        ...errors('BadRequest', 'Unauthorized', 'NotFound'),
      },
    },
  },

  '/users/stats': {
    get: {
      tags: ['Users'],
      summary: 'Booking and spend summary for the logged-in customer',
      security: secured,
      responses: {
        200: ok('Statistics', {
          type: 'object',
          properties: {
            totalBookings: { type: 'integer' },
            bookingsByStatus: { type: 'object', additionalProperties: { type: 'integer' } },
            totalSpent: { type: 'string' },
            reviewsWritten: { type: 'integer' },
          },
        }),
        ...errors('Unauthorized', 'Forbidden'),
      },
    },
  },

  // =========================================================================
  // Categories
  // =========================================================================
  '/categories': {
    get: {
      tags: ['Categories'],
      summary: 'List service categories',
      parameters: [
        ...pagination,
        query('searchTerm', { type: 'string' }),
        query('isActive', { type: 'string', enum: ['true', 'false'] }),
      ],
      responses: { 200: ok('Categories', arrayOf('Category'), true) },
    },
    post: {
      tags: ['Categories'],
      summary: 'Create a category (admin)',
      security: secured,
      requestBody: jsonBody(
        {
          type: 'object',
          required: ['name'],
          properties: {
            name: { type: 'string' },
            description: { type: 'string' },
            icon: { type: 'string' },
            isActive: { type: 'boolean' },
          },
        },
        { name: 'Air Conditioning', description: 'AC servicing, gas refill and repair', icon: 'snowflake' },
      ),
      responses: {
        201: ok('Category created', ref('Category')),
        ...errors('BadRequest', 'Unauthorized', 'Forbidden', 'Conflict'),
      },
    },
  },

  '/categories/{id}': {
    get: {
      tags: ['Categories'],
      summary: 'Get a category',
      parameters: idPath,
      responses: { 200: ok('Category', ref('Category')), ...errors('BadRequest', 'NotFound') },
    },
    patch: {
      tags: ['Categories'],
      summary: 'Update a category (admin)',
      security: secured,
      parameters: idPath,
      requestBody: jsonBody({
        type: 'object',
        properties: {
          name: { type: 'string' },
          description: { type: 'string' },
          icon: { type: 'string' },
          isActive: { type: 'boolean' },
        },
      }),
      responses: {
        200: ok('Category updated', ref('Category')),
        ...errors('BadRequest', 'Unauthorized', 'Forbidden', 'NotFound', 'Conflict'),
      },
    },
    delete: {
      tags: ['Categories'],
      summary: 'Delete a category (admin)',
      description: 'A category still referenced by services or bookings is deactivated instead of deleted.',
      security: secured,
      parameters: idPath,
      responses: {
        200: ok('Category removed', ref('Category')),
        ...errors('BadRequest', 'Unauthorized', 'Forbidden', 'NotFound'),
      },
    },
  },

  // =========================================================================
  // Services (public catalogue)
  // =========================================================================
  '/services': {
    get: {
      tags: ['Services'],
      summary: 'Browse services',
      description: 'Filter by category, city, price range and technician rating.',
      parameters: [
        ...pagination,
        query('searchTerm', { type: 'string' }, 'Matches title, description, category or technician name'),
        query('categoryId', { type: 'string', format: 'uuid' }),
        query('categorySlug', { type: 'string' }, 'e.g. `plumbing`'),
        query('technicianId', { type: 'string', format: 'uuid' }),
        query('city', { type: 'string' }),
        query('minPrice', { type: 'number' }),
        query('maxPrice', { type: 'number' }),
        query('minRating', { type: 'number', minimum: 0, maximum: 5 }),
        query('priceUnit', { type: 'string', enum: ['FIXED', 'HOURLY'] }),
      ],
      responses: { 200: ok('Services', arrayOf('Service'), true), ...errors('BadRequest') },
    },
  },

  '/services/{id}': {
    get: {
      tags: ['Services'],
      summary: 'Get a service with its technician and availability',
      parameters: idPath,
      responses: { 200: ok('Service', ref('Service')), ...errors('BadRequest', 'NotFound') },
    },
  },

  // =========================================================================
  // Technicians (public)
  // =========================================================================
  '/technicians': {
    get: {
      tags: ['Technicians'],
      summary: 'Browse technicians',
      parameters: [
        ...pagination,
        query('searchTerm', { type: 'string' }),
        query('city', { type: 'string' }),
        query('categoryId', { type: 'string', format: 'uuid' }),
        query('minRating', { type: 'number', minimum: 0, maximum: 5 }),
        query('minRate', { type: 'number' }),
        query('maxRate', { type: 'number' }),
        query('isAvailable', { type: 'string', enum: ['true', 'false'] }),
        query('isVerified', { type: 'string', enum: ['true', 'false'] }),
      ],
      responses: { 200: ok('Technicians', arrayOf('TechnicianProfile'), true), ...errors('BadRequest') },
    },
  },

  '/technicians/{id}': {
    get: {
      tags: ['Technicians'],
      summary: 'Get a technician profile with services and reviews',
      parameters: idPath,
      responses: {
        200: ok('Technician profile', ref('TechnicianProfile')),
        ...errors('BadRequest', 'NotFound'),
      },
    },
  },

  '/technicians/{id}/availability': {
    get: {
      tags: ['Technicians'],
      summary: 'Get a technician weekly availability',
      parameters: idPath,
      responses: {
        200: ok('Availability slots', arrayOf('AvailabilitySlot')),
        ...errors('BadRequest', 'NotFound'),
      },
    },
  },

  // =========================================================================
  // Technician workspace
  // =========================================================================
  '/technician/profile': {
    get: {
      tags: ['Technician Workspace'],
      summary: 'Get my technician profile',
      security: secured,
      responses: {
        200: ok('Profile', ref('TechnicianProfile')),
        ...errors('Unauthorized', 'Forbidden', 'NotFound'),
      },
    },
    put: {
      tags: ['Technician Workspace'],
      summary: 'Update my technician profile',
      security: secured,
      requestBody: jsonBody(
        {
          type: 'object',
          properties: {
            name: { type: 'string' },
            phone: { type: 'string' },
            avatarUrl: { type: 'string', format: 'uri' },
            bio: { type: 'string' },
            experienceYears: { type: 'integer' },
            hourlyRate: { type: 'number' },
            city: { type: 'string' },
            area: { type: 'string' },
            address: { type: 'string' },
            skills: { type: 'array', items: { type: 'string' } },
            nationalIdNo: { type: 'string' },
            isAvailable: { type: 'boolean' },
          },
        },
        { bio: 'Certified plumber serving Dhanmondi and Mohammadpur', hourlyRate: 900, isAvailable: true },
      ),
      responses: {
        200: ok('Profile updated', ref('TechnicianProfile')),
        ...errors('BadRequest', 'Unauthorized', 'Forbidden', 'NotFound'),
      },
    },
  },

  '/technician/availability': {
    put: {
      tags: ['Technician Workspace'],
      summary: 'Replace my weekly availability',
      description: 'Sends the complete schedule; existing slots are replaced. Overlapping slots are rejected.',
      security: secured,
      requestBody: jsonBody(
        {
          type: 'object',
          required: ['slots'],
          properties: {
            slots: {
              type: 'array',
              items: {
                type: 'object',
                required: ['dayOfWeek', 'startTime', 'endTime'],
                properties: {
                  dayOfWeek: { $ref: '#/components/schemas/WeekDay' },
                  startTime: { type: 'string', example: '09:00' },
                  endTime: { type: 'string', example: '18:00' },
                  isActive: { type: 'boolean' },
                },
              },
            },
          },
        },
        {
          slots: [
            { dayOfWeek: 'SATURDAY', startTime: '09:00', endTime: '18:00' },
            { dayOfWeek: 'SUNDAY', startTime: '09:00', endTime: '18:00' },
          ],
        },
      ),
      responses: {
        200: ok('Availability replaced', arrayOf('AvailabilitySlot')),
        ...errors('BadRequest', 'Unauthorized', 'Forbidden', 'Conflict'),
      },
    },
  },

  '/technician/services': {
    get: {
      tags: ['Technician Workspace'],
      summary: 'List my services',
      security: secured,
      parameters: pagination,
      responses: { 200: ok('Services', arrayOf('Service'), true), ...errors('Unauthorized', 'Forbidden') },
    },
    post: {
      tags: ['Technician Workspace'],
      summary: 'Publish a new service',
      security: secured,
      requestBody: jsonBody(
        {
          type: 'object',
          required: ['categoryId', 'title', 'price'],
          properties: {
            categoryId: { type: 'string', format: 'uuid' },
            title: { type: 'string' },
            description: { type: 'string' },
            price: { type: 'number' },
            priceUnit: { $ref: '#/components/schemas/PriceUnit' },
            durationMinutes: { type: 'integer', minimum: 15, maximum: 1440 },
            isActive: { type: 'boolean' },
          },
        },
        {
          categoryId: '00000000-0000-0000-0000-000000000000',
          title: 'Emergency pipe leak repair',
          description: 'Same-day leak diagnosis and repair, parts billed separately',
          price: 1200,
          priceUnit: 'FIXED',
          durationMinutes: 90,
        },
      ),
      responses: {
        201: ok('Service created', ref('Service')),
        ...errors('BadRequest', 'Unauthorized', 'Forbidden', 'NotFound', 'Conflict'),
      },
    },
  },

  '/technician/services/{id}': {
    patch: {
      tags: ['Technician Workspace'],
      summary: 'Update one of my services',
      security: secured,
      parameters: idPath,
      requestBody: jsonBody({
        type: 'object',
        properties: {
          categoryId: { type: 'string', format: 'uuid' },
          title: { type: 'string' },
          description: { type: 'string' },
          price: { type: 'number' },
          priceUnit: { $ref: '#/components/schemas/PriceUnit' },
          durationMinutes: { type: 'integer' },
          isActive: { type: 'boolean' },
        },
      }),
      responses: {
        200: ok('Service updated', ref('Service')),
        ...errors('BadRequest', 'Unauthorized', 'Forbidden', 'NotFound'),
      },
    },
    delete: {
      tags: ['Technician Workspace'],
      summary: 'Remove one of my services',
      description: 'A service with bookings is deactivated instead of deleted.',
      security: secured,
      parameters: idPath,
      responses: {
        200: ok('Service removed', ref('Service')),
        ...errors('BadRequest', 'Unauthorized', 'Forbidden', 'NotFound'),
      },
    },
  },

  '/technician/bookings': {
    get: {
      tags: ['Technician Workspace'],
      summary: 'List bookings assigned to me',
      security: secured,
      parameters: [
        ...pagination,
        query('status', { $ref: '#/components/schemas/BookingStatus' }),
        query('from', { type: 'string', format: 'date-time' }),
        query('to', { type: 'string', format: 'date-time' }),
        query('searchTerm', { type: 'string' }),
      ],
      responses: { 200: ok('Bookings', arrayOf('Booking'), true), ...errors('Unauthorized', 'Forbidden') },
    },
  },

  '/technician/bookings/{id}': {
    patch: {
      tags: ['Technician Workspace'],
      summary: 'Accept, decline, start or complete a booking',
      description:
        'Legal transitions: `REQUESTED→ACCEPTED`, `REQUESTED→DECLINED`, `PAID→IN_PROGRESS`, `IN_PROGRESS→COMPLETED`. A booking must be paid before work starts.',
      security: secured,
      parameters: idPath,
      requestBody: jsonBody(
        {
          type: 'object',
          required: ['status'],
          properties: {
            status: { type: 'string', enum: ['ACCEPTED', 'DECLINED', 'IN_PROGRESS', 'COMPLETED'] },
            declineReason: { type: 'string', description: 'Required when status is DECLINED' },
          },
        },
        { status: 'ACCEPTED' },
      ),
      responses: {
        200: ok('Booking updated', ref('Booking')),
        ...errors('BadRequest', 'Unauthorized', 'Forbidden', 'NotFound'),
      },
    },
  },

  // =========================================================================
  // Bookings
  // =========================================================================
  '/bookings': {
    post: {
      tags: ['Bookings'],
      summary: 'Create a booking (customer)',
      description:
        'Validates the technician is available, the slot is inside their published availability and does not overlap an existing job.',
      security: secured,
      requestBody: jsonBody(
        {
          type: 'object',
          required: ['serviceId', 'scheduledAt', 'address'],
          properties: {
            serviceId: { type: 'string', format: 'uuid' },
            scheduledAt: { type: 'string', format: 'date-time', description: 'Must be in the future' },
            address: { type: 'string', minLength: 5 },
            city: { type: 'string' },
            phone: { type: 'string' },
            notes: { type: 'string' },
          },
        },
        {
          serviceId: '00000000-0000-0000-0000-000000000000',
          scheduledAt: '2026-08-20T10:00:00.000Z',
          address: 'House 12, Road 5, Dhanmondi, Dhaka',
          city: 'Dhaka',
          phone: '+8801711000001',
          notes: 'Kitchen sink is leaking badly',
        },
      ),
      responses: {
        201: ok('Booking created', ref('Booking')),
        ...errors('BadRequest', 'Unauthorized', 'Forbidden', 'NotFound', 'Conflict'),
      },
    },
    get: {
      tags: ['Bookings'],
      summary: 'List bookings visible to me',
      description:
        'Scope is derived from the token: customers see their own bookings, technicians see assigned ones, admins see all.',
      security: secured,
      parameters: [
        ...pagination,
        query('status', { $ref: '#/components/schemas/BookingStatus' }),
        query('categoryId', { type: 'string', format: 'uuid' }),
        query('from', { type: 'string', format: 'date-time' }),
        query('to', { type: 'string', format: 'date-time' }),
        query('searchTerm', { type: 'string' }),
      ],
      responses: { 200: ok('Bookings', arrayOf('Booking'), true), ...errors('BadRequest', 'Unauthorized') },
    },
  },

  '/bookings/{id}': {
    get: {
      tags: ['Bookings'],
      summary: 'Get booking details',
      security: secured,
      parameters: idPath,
      responses: {
        200: ok('Booking', ref('Booking')),
        ...errors('BadRequest', 'Unauthorized', 'Forbidden', 'NotFound'),
      },
    },
  },

  '/bookings/{id}/cancel': {
    patch: {
      tags: ['Bookings'],
      summary: 'Cancel a booking (customer)',
      description:
        'Allowed while the booking is REQUESTED, ACCEPTED or PAID. A settled payment is refunded through its original gateway.',
      security: secured,
      parameters: idPath,
      requestBody: {
        required: false,
        content: {
          'application/json': {
            schema: { type: 'object', properties: { cancelReason: { type: 'string' } } },
            example: { cancelReason: 'Issue resolved on its own' },
          },
        },
      },
      responses: {
        200: ok('Booking cancelled', {
          type: 'object',
          properties: {
            booking: ref('Booking'),
            refund: {
              type: 'object',
              nullable: true,
              properties: {
                refunded: { type: 'boolean' },
                paymentId: { type: 'string', format: 'uuid' },
                amount: { type: 'number' },
                provider: ref('PaymentProvider'),
              },
            },
          },
        }),
        ...errors('BadRequest', 'Unauthorized', 'Forbidden', 'NotFound'),
      },
    },
  },

  // =========================================================================
  // Payments
  // =========================================================================
  '/payments/create': {
    post: {
      tags: ['Payments'],
      summary: 'Create a payment session for an accepted booking',
      description:
        'Creates a PENDING payment and a hosted checkout session. Redirect the customer to `checkoutUrl`.',
      security: secured,
      requestBody: jsonBody(
        {
          type: 'object',
          required: ['bookingId', 'provider'],
          properties: {
            bookingId: { type: 'string', format: 'uuid' },
            provider: { $ref: '#/components/schemas/PaymentProvider' },
          },
        },
        { bookingId: '00000000-0000-0000-0000-000000000000', provider: 'SSLCOMMERZ' },
      ),
      responses: {
        201: ok('Checkout session created', ref('PaymentSession')),
        ...errors('BadRequest', 'Unauthorized', 'Forbidden', 'NotFound', 'Conflict'),
      },
    },
  },

  '/payments/confirm': {
    post: {
      tags: ['Payments'],
      summary: 'Confirm / verify a payment',
      description:
        'Re-queries the gateway server-to-server and settles the payment. Idempotent - safe to call repeatedly. Webhooks and IPN reach the same settlement path.',
      security: secured,
      requestBody: jsonBody(
        {
          type: 'object',
          required: ['transactionId'],
          properties: { transactionId: { type: 'string' } },
        },
        { transactionId: 'FINM2K9X1A3F7B2C4' },
      ),
      responses: {
        200: ok('Payment confirmed', {
          type: 'object',
          properties: {
            status: { type: 'string', example: 'COMPLETED' },
            alreadySettled: { type: 'boolean' },
            payment: ref('Payment'),
          },
        }),
        402: {
          description: 'The gateway has not settled this payment yet',
          content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorEnvelope' } } },
        },
        ...errors('BadRequest', 'Unauthorized', 'Forbidden', 'NotFound'),
      },
    },
  },

  '/payments': {
    get: {
      tags: ['Payments'],
      summary: 'Payment history',
      description: 'Customers see their own payments, technicians see payments for their jobs, admins see all.',
      security: secured,
      parameters: [
        ...pagination,
        query('status', { $ref: '#/components/schemas/PaymentStatus' }),
        query('provider', { $ref: '#/components/schemas/PaymentProvider' }),
        query('bookingId', { type: 'string', format: 'uuid' }),
        query('from', { type: 'string', format: 'date-time' }),
        query('to', { type: 'string', format: 'date-time' }),
      ],
      responses: {
        200: ok(
          'Payments',
          {
            type: 'object',
            properties: {
              payments: arrayOf('Payment'),
              summary: { type: 'object', properties: { totalPaid: { type: 'string' } } },
            },
          },
          true,
        ),
        ...errors('BadRequest', 'Unauthorized'),
      },
    },
  },

  '/payments/{id}': {
    get: {
      tags: ['Payments'],
      summary: 'Get payment details',
      security: secured,
      parameters: idPath,
      responses: {
        200: ok('Payment', ref('Payment')),
        ...errors('BadRequest', 'Unauthorized', 'Forbidden', 'NotFound'),
      },
    },
  },

  '/payments/webhook/stripe': {
    post: {
      tags: ['Payments'],
      summary: 'Stripe webhook (called by Stripe)',
      description:
        'Requires the `stripe-signature` header; the raw request body is verified against `STRIPE_WEBHOOK_SECRET`. Handles `checkout.session.completed`, `checkout.session.expired` and async payment events.',
      requestBody: {
        required: true,
        content: { 'application/json': { schema: { type: 'object' } } },
      },
      responses: {
        200: {
          description: 'Event acknowledged',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  received: { type: 'boolean' },
                  handled: { type: 'boolean' },
                  event: { type: 'string' },
                },
              },
            },
          },
        },
        ...errors('BadRequest'),
      },
    },
  },

  '/payments/sslcommerz/ipn': {
    post: {
      tags: ['Payments'],
      summary: 'SSLCommerz IPN (called by SSLCommerz)',
      description:
        'Form-encoded notification. `val_id` is verified against the SSLCommerz validation API before anything is settled.',
      requestBody: {
        required: true,
        content: {
          'application/x-www-form-urlencoded': {
            schema: {
              type: 'object',
              properties: {
                tran_id: { type: 'string' },
                val_id: { type: 'string' },
                status: { type: 'string' },
                amount: { type: 'string' },
              },
            },
          },
        },
      },
      responses: { 200: { description: 'Notification processed' }, ...errors('BadRequest', 'NotFound') },
    },
  },

  '/payments/sslcommerz/success': {
    post: {
      tags: ['Payments'],
      summary: 'SSLCommerz success redirect',
      description: 'Settles the payment, then 302-redirects the browser to `CLIENT_SUCCESS_URL`.',
      responses: { 302: { description: 'Redirect to the client application' } },
    },
  },

  '/payments/sslcommerz/fail': {
    post: {
      tags: ['Payments'],
      summary: 'SSLCommerz failure redirect',
      responses: { 302: { description: 'Redirect to the client application' } },
    },
  },

  '/payments/sslcommerz/cancel': {
    post: {
      tags: ['Payments'],
      summary: 'SSLCommerz cancellation redirect',
      responses: { 302: { description: 'Redirect to the client application' } },
    },
  },

  // =========================================================================
  // Reviews
  // =========================================================================
  '/reviews': {
    get: {
      tags: ['Reviews'],
      summary: 'List reviews',
      parameters: [
        ...pagination,
        query('technicianId', { type: 'string', format: 'uuid' }),
        query('rating', { type: 'integer', minimum: 1, maximum: 5 }),
      ],
      responses: {
        200: ok(
          'Reviews',
          {
            type: 'object',
            properties: {
              reviews: arrayOf('Review'),
              summary: {
                type: 'object',
                properties: { distribution: { type: 'object', additionalProperties: { type: 'integer' } } },
              },
            },
          },
          true,
        ),
        ...errors('BadRequest'),
      },
    },
    post: {
      tags: ['Reviews'],
      summary: 'Review a completed booking (customer)',
      security: secured,
      requestBody: jsonBody(
        {
          type: 'object',
          required: ['bookingId', 'rating'],
          properties: {
            bookingId: { type: 'string', format: 'uuid' },
            rating: { type: 'integer', minimum: 1, maximum: 5 },
            comment: { type: 'string' },
          },
        },
        {
          bookingId: '00000000-0000-0000-0000-000000000000',
          rating: 5,
          comment: 'Arrived on time and fixed the leak in 30 minutes.',
        },
      ),
      responses: {
        201: ok('Review created', ref('Review')),
        ...errors('BadRequest', 'Unauthorized', 'Forbidden', 'NotFound', 'Conflict'),
      },
    },
  },

  '/reviews/{id}': {
    get: {
      tags: ['Reviews'],
      summary: 'Get a review',
      parameters: idPath,
      responses: { 200: ok('Review', ref('Review')), ...errors('BadRequest', 'NotFound') },
    },
    patch: {
      tags: ['Reviews'],
      summary: 'Edit my review',
      security: secured,
      parameters: idPath,
      requestBody: jsonBody({
        type: 'object',
        properties: {
          rating: { type: 'integer', minimum: 1, maximum: 5 },
          comment: { type: 'string' },
        },
      }),
      responses: {
        200: ok('Review updated', ref('Review')),
        ...errors('BadRequest', 'Unauthorized', 'Forbidden', 'NotFound'),
      },
    },
    delete: {
      tags: ['Reviews'],
      summary: 'Delete a review (owner or admin)',
      security: secured,
      parameters: idPath,
      responses: {
        200: ok('Review deleted', ref('Review')),
        ...errors('BadRequest', 'Unauthorized', 'Forbidden', 'NotFound'),
      },
    },
  },

  // =========================================================================
  // Admin
  // =========================================================================
  '/admin/users': {
    get: {
      tags: ['Admin'],
      summary: 'List all users',
      security: secured,
      parameters: [
        ...pagination,
        query('searchTerm', { type: 'string' }),
        query('role', { $ref: '#/components/schemas/Role' }),
        query('status', { $ref: '#/components/schemas/UserStatus' }),
      ],
      responses: { 200: ok('Users', arrayOf('User'), true), ...errors('Unauthorized', 'Forbidden') },
    },
  },

  '/admin/users/{id}': {
    get: {
      tags: ['Admin'],
      summary: 'Get a user with recent bookings',
      security: secured,
      parameters: idPath,
      responses: {
        200: ok('User', ref('User')),
        ...errors('BadRequest', 'Unauthorized', 'Forbidden', 'NotFound'),
      },
    },
    patch: {
      tags: ['Admin'],
      summary: 'Ban or reinstate a user',
      description: 'Banning immediately invalidates the account existing tokens.',
      security: secured,
      parameters: idPath,
      requestBody: jsonBody(
        {
          type: 'object',
          required: ['status'],
          properties: { status: { $ref: '#/components/schemas/UserStatus' } },
        },
        { status: 'BANNED' },
      ),
      responses: {
        200: ok('User status updated', ref('User')),
        ...errors('BadRequest', 'Unauthorized', 'Forbidden', 'NotFound'),
      },
    },
  },

  '/admin/technicians/{id}/verify': {
    patch: {
      tags: ['Admin'],
      summary: 'Set the verified badge on a technician',
      security: secured,
      parameters: idPath,
      requestBody: jsonBody(
        { type: 'object', required: ['isVerified'], properties: { isVerified: { type: 'boolean' } } },
        { isVerified: true },
      ),
      responses: {
        200: ok('Verification updated', ref('TechnicianProfile')),
        ...errors('BadRequest', 'Unauthorized', 'Forbidden', 'NotFound'),
      },
    },
  },

  '/admin/bookings': {
    get: {
      tags: ['Admin'],
      summary: 'List every booking on the platform',
      security: secured,
      parameters: [
        ...pagination,
        query('status', { $ref: '#/components/schemas/BookingStatus' }),
        query('categoryId', { type: 'string', format: 'uuid' }),
        query('from', { type: 'string', format: 'date-time' }),
        query('to', { type: 'string', format: 'date-time' }),
        query('searchTerm', { type: 'string' }),
      ],
      responses: { 200: ok('Bookings', arrayOf('Booking'), true), ...errors('Unauthorized', 'Forbidden') },
    },
  },

  '/admin/categories': {
    get: {
      tags: ['Admin'],
      summary: 'List categories (including inactive)',
      security: secured,
      parameters: [...pagination, query('searchTerm', { type: 'string' })],
      responses: { 200: ok('Categories', arrayOf('Category'), true), ...errors('Unauthorized', 'Forbidden') },
    },
    post: {
      tags: ['Admin'],
      summary: 'Create a service category',
      security: secured,
      requestBody: jsonBody(
        {
          type: 'object',
          required: ['name'],
          properties: {
            name: { type: 'string' },
            description: { type: 'string' },
            icon: { type: 'string' },
            isActive: { type: 'boolean' },
          },
        },
        { name: 'Pest Control', description: 'Termite, cockroach and rodent treatment' },
      ),
      responses: {
        201: ok('Category created', ref('Category')),
        ...errors('BadRequest', 'Unauthorized', 'Forbidden', 'Conflict'),
      },
    },
  },

  '/admin/categories/{id}': {
    patch: {
      tags: ['Admin'],
      summary: 'Update a category',
      security: secured,
      parameters: idPath,
      requestBody: jsonBody({
        type: 'object',
        properties: {
          name: { type: 'string' },
          description: { type: 'string' },
          icon: { type: 'string' },
          isActive: { type: 'boolean' },
        },
      }),
      responses: {
        200: ok('Category updated', ref('Category')),
        ...errors('BadRequest', 'Unauthorized', 'Forbidden', 'NotFound', 'Conflict'),
      },
    },
    delete: {
      tags: ['Admin'],
      summary: 'Delete or deactivate a category',
      security: secured,
      parameters: idPath,
      responses: {
        200: ok('Category removed', ref('Category')),
        ...errors('BadRequest', 'Unauthorized', 'Forbidden', 'NotFound'),
      },
    },
  },

  '/admin/stats': {
    get: {
      tags: ['Admin'],
      summary: 'Platform dashboard statistics',
      security: secured,
      responses: {
        200: ok('Statistics', {
          type: 'object',
          properties: {
            users: { type: 'object' },
            technicians: { type: 'object' },
            catalogue: { type: 'object' },
            bookings: { type: 'object' },
            revenue: { type: 'object' },
            reviews: { type: 'object' },
          },
        }),
        ...errors('Unauthorized', 'Forbidden'),
      },
    },
  },
};

export default paths;
