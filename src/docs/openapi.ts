import { config } from '../config';
import { components } from './components';
import { paths } from './paths';

/**
 * Hand-authored OpenAPI 3.0 description of the whole API.
 * Served as interactive Swagger UI at `${API_PREFIX}/docs` and as raw JSON at
 * `${API_PREFIX}/docs.json` (importable straight into Postman).
 */
export const openApiDocument = {
  openapi: '3.0.3',
  info: {
    title: 'FixItNow API',
    version: '1.0.0',
    description: [
      '**FixItNow** is a home-services marketplace API connecting customers with vetted technicians.',
      '',
      '### Roles',
      '- `CUSTOMER` - browses services, books technicians, pays, reviews.',
      '- `TECHNICIAN` - publishes services and availability, accepts/declines and completes jobs.',
      '- `ADMIN` - manages users, categories and oversees every booking.',
      '',
      '### Authentication',
      'Send the access token from `/auth/login` as `Authorization: Bearer <token>`.',
      '',
      '### Booking lifecycle',
      '`REQUESTED → ACCEPTED → PAID → IN_PROGRESS → COMPLETED`',
      '',
      '`REQUESTED → DECLINED` (technician) and `REQUESTED | ACCEPTED | PAID → CANCELLED` (customer, before work starts).',
      '',
      '### Payments',
      'Real gateways only - **Stripe** (hosted Checkout) and **SSLCommerz** (hosted v4 checkout).',
      'A booking must be `ACCEPTED` before it can be paid. Settlement is idempotent and always',
      'verified server-to-server: Stripe via signed webhook, SSLCommerz via the validation API.',
      '',
      '### Response envelope',
      'Success: `{ success, statusCode, message, meta?, data }`',
      '',
      'Error: `{ success: false, statusCode, message, errorDetails }`',
    ].join('\n'),
    contact: { name: 'FixItNow Engineering', email: 'support@fixitnow.com' },
    license: { name: 'MIT' },
  },
  servers: [
    { url: `${config.serverUrl}${config.apiPrefix}`, description: 'Current environment' },
    { url: `http://localhost:${config.port}${config.apiPrefix}`, description: 'Local development' },
  ],
  tags: [
    { name: 'Auth', description: 'Registration, login, tokens and password management' },
    { name: 'Users', description: 'Self-service profile management' },
    { name: 'Categories', description: 'Service categories (public reads, admin writes)' },
    { name: 'Services', description: 'Public catalogue of services offered by technicians' },
    { name: 'Technicians', description: 'Public technician discovery' },
    { name: 'Technician Workspace', description: 'Authenticated technician operations' },
    { name: 'Bookings', description: 'Booking lifecycle' },
    { name: 'Payments', description: 'Stripe / SSLCommerz payment flow' },
    { name: 'Reviews', description: 'Customer reviews of completed jobs' },
    { name: 'Admin', description: 'Platform administration' },
    { name: 'Meta', description: 'Health and service metadata' },
  ],
  paths,
  components,
} as const;

export default openApiDocument;
