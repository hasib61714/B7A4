/** Reusable OpenAPI schemas, parameters and responses. */

const timestamps = {
  createdAt: { type: 'string', format: 'date-time' },
  updatedAt: { type: 'string', format: 'date-time' },
};

export const components = {
  securitySchemes: {
    bearerAuth: {
      type: 'http',
      scheme: 'bearer',
      bearerFormat: 'JWT',
      description: 'Access token returned by `/auth/login` or `/auth/register`.',
    },
  },

  schemas: {
    // ---- Envelopes -------------------------------------------------------
    SuccessEnvelope: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: true },
        statusCode: { type: 'integer', example: 200 },
        message: { type: 'string', example: 'Request successful' },
        data: {},
      },
    },
    PaginationMeta: {
      type: 'object',
      properties: {
        page: { type: 'integer', example: 1 },
        limit: { type: 'integer', example: 10 },
        total: { type: 'integer', example: 42 },
        totalPages: { type: 'integer', example: 5 },
      },
    },
    ErrorEnvelope: {
      type: 'object',
      properties: {
        success: { type: 'boolean', example: false },
        statusCode: { type: 'integer', example: 400 },
        message: { type: 'string', example: 'Validation failed' },
        errorDetails: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              path: { type: 'string', example: 'body.email' },
              message: { type: 'string', example: 'A valid email address is required' },
            },
          },
        },
        stack: { type: 'string', description: 'Only present outside production' },
      },
    },

    // ---- Enums -----------------------------------------------------------
    Role: { type: 'string', enum: ['CUSTOMER', 'TECHNICIAN', 'ADMIN'] },
    UserStatus: { type: 'string', enum: ['ACTIVE', 'BANNED'] },
    BookingStatus: {
      type: 'string',
      enum: [
        'REQUESTED',
        'ACCEPTED',
        'DECLINED',
        'PAID',
        'IN_PROGRESS',
        'COMPLETED',
        'CANCELLED',
      ],
    },
    PaymentProvider: { type: 'string', enum: ['STRIPE', 'SSLCOMMERZ'] },
    PaymentStatus: {
      type: 'string',
      enum: ['PENDING', 'COMPLETED', 'FAILED', 'CANCELLED', 'REFUNDED'],
    },
    PriceUnit: { type: 'string', enum: ['FIXED', 'HOURLY'] },
    WeekDay: {
      type: 'string',
      enum: ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'],
    },

    // ---- Resources -------------------------------------------------------
    User: {
      type: 'object',
      properties: {
        id: { type: 'string', format: 'uuid' },
        name: { type: 'string', example: 'Rahim Uddin' },
        email: { type: 'string', format: 'email', example: 'rahim@example.com' },
        phone: { type: 'string', nullable: true, example: '+8801711000001' },
        address: { type: 'string', nullable: true },
        city: { type: 'string', nullable: true, example: 'Dhaka' },
        avatarUrl: { type: 'string', nullable: true },
        role: { $ref: '#/components/schemas/Role' },
        status: { $ref: '#/components/schemas/UserStatus' },
        ...timestamps,
      },
    },

    AuthResult: {
      type: 'object',
      properties: {
        user: { $ref: '#/components/schemas/User' },
        accessToken: { type: 'string', example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...' },
        refreshToken: { type: 'string' },
      },
    },

    TechnicianProfile: {
      type: 'object',
      properties: {
        id: { type: 'string', format: 'uuid' },
        bio: { type: 'string', nullable: true },
        experienceYears: { type: 'integer', example: 6 },
        hourlyRate: { type: 'string', example: '850.00' },
        city: { type: 'string', nullable: true, example: 'Dhaka' },
        area: { type: 'string', nullable: true, example: 'Dhanmondi' },
        skills: { type: 'array', items: { type: 'string' }, example: ['Pipe fitting', 'Leak repair'] },
        isVerified: { type: 'boolean' },
        isAvailable: { type: 'boolean' },
        avgRating: { type: 'number', format: 'float', example: 4.7 },
        totalReviews: { type: 'integer', example: 23 },
        totalJobs: { type: 'integer', example: 51 },
        user: { $ref: '#/components/schemas/User' },
      },
    },

    Category: {
      type: 'object',
      properties: {
        id: { type: 'string', format: 'uuid' },
        name: { type: 'string', example: 'Plumbing' },
        slug: { type: 'string', example: 'plumbing' },
        description: { type: 'string', nullable: true },
        icon: { type: 'string', nullable: true, example: 'wrench' },
        isActive: { type: 'boolean' },
        ...timestamps,
      },
    },

    Service: {
      type: 'object',
      properties: {
        id: { type: 'string', format: 'uuid' },
        title: { type: 'string', example: 'Emergency pipe leak repair' },
        description: { type: 'string', nullable: true },
        price: { type: 'string', example: '1200.00' },
        priceUnit: { $ref: '#/components/schemas/PriceUnit' },
        durationMinutes: { type: 'integer', example: 90 },
        isActive: { type: 'boolean' },
        category: { $ref: '#/components/schemas/Category' },
        technician: { $ref: '#/components/schemas/TechnicianProfile' },
        ...timestamps,
      },
    },

    AvailabilitySlot: {
      type: 'object',
      properties: {
        id: { type: 'string', format: 'uuid' },
        dayOfWeek: { $ref: '#/components/schemas/WeekDay' },
        startTime: { type: 'string', example: '09:00' },
        endTime: { type: 'string', example: '18:00' },
        isActive: { type: 'boolean' },
      },
    },

    Booking: {
      type: 'object',
      properties: {
        id: { type: 'string', format: 'uuid' },
        bookingCode: { type: 'string', example: 'FIN-M2K9X1-A3F7B2' },
        scheduledAt: { type: 'string', format: 'date-time' },
        durationMinutes: { type: 'integer', example: 90 },
        address: { type: 'string', example: 'House 12, Road 5, Dhanmondi, Dhaka' },
        city: { type: 'string', nullable: true },
        phone: { type: 'string', nullable: true },
        notes: { type: 'string', nullable: true },
        amount: { type: 'string', example: '1200.00' },
        status: { $ref: '#/components/schemas/BookingStatus' },
        declineReason: { type: 'string', nullable: true },
        cancelReason: { type: 'string', nullable: true },
        acceptedAt: { type: 'string', format: 'date-time', nullable: true },
        paidAt: { type: 'string', format: 'date-time', nullable: true },
        startedAt: { type: 'string', format: 'date-time', nullable: true },
        completedAt: { type: 'string', format: 'date-time', nullable: true },
        cancelledAt: { type: 'string', format: 'date-time', nullable: true },
        ...timestamps,
      },
    },

    Payment: {
      type: 'object',
      properties: {
        id: { type: 'string', format: 'uuid' },
        transactionId: { type: 'string', example: 'FINM2K9X1A3F7B2C4' },
        bookingId: { type: 'string', format: 'uuid' },
        amount: { type: 'string', example: '1200.00' },
        currency: { type: 'string', example: 'BDT' },
        provider: { $ref: '#/components/schemas/PaymentProvider' },
        status: { $ref: '#/components/schemas/PaymentStatus' },
        gatewaySessionId: { type: 'string', nullable: true },
        gatewayReference: { type: 'string', nullable: true },
        paidAt: { type: 'string', format: 'date-time', nullable: true },
        failureReason: { type: 'string', nullable: true },
        ...timestamps,
      },
    },

    PaymentSession: {
      type: 'object',
      properties: {
        paymentId: { type: 'string', format: 'uuid' },
        transactionId: { type: 'string', example: 'FINM2K9X1A3F7B2C4' },
        provider: { $ref: '#/components/schemas/PaymentProvider' },
        amount: { type: 'number', example: 1200 },
        currency: { type: 'string', example: 'BDT' },
        status: { $ref: '#/components/schemas/PaymentStatus' },
        checkoutUrl: {
          type: 'string',
          description: 'Redirect the customer here to complete the payment',
          example: 'https://checkout.stripe.com/c/pay/cs_test_...',
        },
        sessionId: { type: 'string' },
        bookingCode: { type: 'string' },
      },
    },

    Review: {
      type: 'object',
      properties: {
        id: { type: 'string', format: 'uuid' },
        bookingId: { type: 'string', format: 'uuid' },
        rating: { type: 'integer', minimum: 1, maximum: 5, example: 5 },
        comment: { type: 'string', nullable: true },
        customer: { $ref: '#/components/schemas/User' },
        ...timestamps,
      },
    },
  },

  parameters: {
    PageParam: {
      name: 'page',
      in: 'query',
      schema: { type: 'integer', minimum: 1, default: 1 },
      description: 'Page number (1-based)',
    },
    LimitParam: {
      name: 'limit',
      in: 'query',
      schema: { type: 'integer', minimum: 1, maximum: 100, default: 10 },
      description: 'Items per page (max 100)',
    },
    SortByParam: {
      name: 'sortBy',
      in: 'query',
      schema: { type: 'string' },
      description: 'Field to sort by (whitelisted per endpoint)',
    },
    SortOrderParam: {
      name: 'sortOrder',
      in: 'query',
      schema: { type: 'string', enum: ['asc', 'desc'], default: 'desc' },
    },
    IdParam: {
      name: 'id',
      in: 'path',
      required: true,
      schema: { type: 'string', format: 'uuid' },
    },
  },

  responses: {
    BadRequest: {
      description: 'Validation failed or the request is not allowed in the current state',
      content: {
        'application/json': {
          schema: { $ref: '#/components/schemas/ErrorEnvelope' },
          example: {
            success: false,
            statusCode: 400,
            message: 'Validation failed',
            errorDetails: [{ path: 'body.email', message: 'A valid email address is required' }],
          },
        },
      },
    },
    Unauthorized: {
      description: 'Missing, expired or invalid access token',
      content: {
        'application/json': {
          schema: { $ref: '#/components/schemas/ErrorEnvelope' },
          example: {
            success: false,
            statusCode: 401,
            message: 'Authentication token is missing',
            errorDetails: [{ path: '', message: 'Authentication token is missing' }],
          },
        },
      },
    },
    Forbidden: {
      description: 'Authenticated but not permitted to perform this action',
      content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorEnvelope' } } },
    },
    NotFound: {
      description: 'Resource not found',
      content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorEnvelope' } } },
    },
    Conflict: {
      description: 'Conflicts with the current state (duplicate, overlap, already paid)',
      content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorEnvelope' } } },
    },
  },
} as const;

export default components;
