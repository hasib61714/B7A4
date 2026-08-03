import request from 'supertest';
import app from '../../src/app';
import { config } from '../../src/config';
import { PaymentService } from '../../src/modules/payment/payment.service';
import { disconnectDatabase, prisma } from '../../src/shared/prisma';

const api = (path: string) => `${config.apiPrefix}${path}`;

const stamp = Date.now();
const customerEmail = `it.customer.${stamp}@example.com`;
const technicianEmail = `it.tech.${stamp}@example.com`;
const outsiderEmail = `it.outsider.${stamp}@example.com`;
const PASSWORD = 'Test@1234';

let customerToken = '';
let technicianToken = '';
let outsiderToken = '';
let adminToken = '';
let customerId = '';
let technicianUserId = '';
let outsiderId = '';
let categoryId = '';
let serviceId = '';
let bookingId = '';

/** Tomorrow at 10:00 local time - inside the availability published below. */
const tomorrowAt10 = (): string => {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  date.setHours(10, 0, 0, 0);
  return date.toISOString();
};

beforeAll(async () => {
  const customer = await request(app)
    .post(api('/auth/register'))
    .send({ name: 'IT Customer', email: customerEmail, password: PASSWORD, role: 'CUSTOMER', city: 'Dhaka' });
  customerToken = customer.body.data.accessToken;
  customerId = customer.body.data.user.id;

  const technician = await request(app).post(api('/auth/register')).send({
    name: 'IT Technician',
    email: technicianEmail,
    password: PASSWORD,
    role: 'TECHNICIAN',
    city: 'Dhaka',
    experienceYears: 5,
    hourlyRate: 700,
    skills: ['Testing'],
  });
  technicianToken = technician.body.data.accessToken;
  technicianUserId = technician.body.data.user.id;

  const outsider = await request(app)
    .post(api('/auth/register'))
    .send({ name: 'IT Outsider', email: outsiderEmail, password: PASSWORD, role: 'TECHNICIAN' });
  outsiderToken = outsider.body.data.accessToken;
  outsiderId = outsider.body.data.user.id;

  const admin = await request(app)
    .post(api('/auth/login'))
    .send({ email: config.admin.email, password: config.admin.password });
  adminToken = admin.body.data.accessToken;

  const category = await request(app)
    .post(api('/admin/categories'))
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: `IT Category ${stamp}`, description: 'Created by the integration suite' });
  categoryId = category.body.data.id;

  await request(app)
    .put(api('/technician/availability'))
    .set('Authorization', `Bearer ${technicianToken}`)
    .send({
      slots: [
        'SUNDAY',
        'MONDAY',
        'TUESDAY',
        'WEDNESDAY',
        'THURSDAY',
        'FRIDAY',
        'SATURDAY',
      ].map((dayOfWeek) => ({ dayOfWeek, startTime: '08:00', endTime: '20:00' })),
    });

  const service = await request(app)
    .post(api('/technician/services'))
    .set('Authorization', `Bearer ${technicianToken}`)
    .send({
      categoryId,
      title: `IT Service ${stamp}`,
      description: 'Integration test service',
      price: 1500,
      priceUnit: 'FIXED',
      durationMinutes: 60,
    });
  serviceId = service.body.data.id;
});

afterAll(async () => {
  const userIds = [customerId, technicianUserId, outsiderId].filter(Boolean);

  // Bookings restrict user deletion, so unwind the graph explicitly.
  await prisma.review.deleteMany({ where: { customerId: { in: userIds } } });
  await prisma.payment.deleteMany({ where: { customerId: { in: userIds } } });
  await prisma.booking.deleteMany({ where: { customerId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  if (categoryId) await prisma.category.deleteMany({ where: { id: categoryId } });

  await disconnectDatabase();
});

describe('Meta', () => {
  it('GET /health reports healthy', async () => {
    const res = await request(app).get('/health').expect(200);
    expect(res.body.success).toBe(true);
  });

  it('serves the OpenAPI document', async () => {
    const res = await request(app).get(api('/docs.json')).expect(200);
    expect(res.body.openapi).toBe('3.0.3');
    expect(Object.keys(res.body.paths).length).toBeGreaterThan(25);
  });

  it('returns the standard error envelope for an unknown route', async () => {
    const res = await request(app).get(api('/nope')).expect(404);
    expect(res.body).toMatchObject({ success: false, statusCode: 404 });
    expect(Array.isArray(res.body.errorDetails)).toBe(true);
  });
});

describe('Auth', () => {
  it('registers a technician together with its profile', async () => {
    const res = await request(app)
      .get(api('/technician/profile'))
      .set('Authorization', `Bearer ${technicianToken}`)
      .expect(200);

    expect(res.body.data.experienceYears).toBe(5);
    expect(res.body.data.user.email).toBe(technicianEmail);
  });

  it('never returns the password hash', async () => {
    const res = await request(app)
      .get(api('/auth/me'))
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);

    expect(res.body.data.password).toBeUndefined();
  });

  it('rejects a duplicate email with 409', async () => {
    await request(app)
      .post(api('/auth/register'))
      .send({ name: 'Copy', email: customerEmail, password: PASSWORD })
      .expect(409);
  });

  it('returns the same message for a wrong password and an unknown email', async () => {
    const wrongPassword = await request(app)
      .post(api('/auth/login'))
      .send({ email: customerEmail, password: 'Wrong@1234' })
      .expect(401);

    const unknownEmail = await request(app)
      .post(api('/auth/login'))
      .send({ email: `ghost.${stamp}@example.com`, password: PASSWORD })
      .expect(401);

    expect(wrongPassword.body.message).toBe(unknownEmail.body.message);
  });

  it('rejects a malformed token', async () => {
    await request(app)
      .get(api('/auth/me'))
      .set('Authorization', 'Bearer not.a.real.token')
      .expect(401);
  });

  it('validates the registration payload and reports every problem', async () => {
    const res = await request(app)
      .post(api('/auth/register'))
      .send({ name: 'a', email: 'bad', password: '123' })
      .expect(400);

    expect(res.body.success).toBe(false);
    expect(res.body.errorDetails.length).toBeGreaterThanOrEqual(3);
  });
});

describe('Role based access control', () => {
  it('blocks a customer from the admin area', async () => {
    await request(app)
      .get(api('/admin/users'))
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(403);
  });

  it('blocks a technician from creating a booking', async () => {
    await request(app)
      .post(api('/bookings'))
      .set('Authorization', `Bearer ${technicianToken}`)
      .send({ serviceId, scheduledAt: tomorrowAt10(), address: 'Somewhere in Dhaka' })
      .expect(403);
  });

  it('requires a token on protected routes', async () => {
    await request(app).get(api('/bookings')).expect(401);
  });

  it('lets an admin see every user', async () => {
    const res = await request(app)
      .get(api('/admin/users?limit=100'))
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(res.body.meta.total).toBeGreaterThan(3);
  });
});

describe('Public catalogue', () => {
  it('lists the newly published service', async () => {
    const res = await request(app)
      .get(api(`/services?searchTerm=IT Service ${stamp}`))
      .expect(200);

    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].id).toBe(serviceId);
  });

  it('filters technicians by city', async () => {
    const res = await request(app).get(api('/technicians?city=Dhaka&limit=100')).expect(200);
    const ids = res.body.data.map((row: { user: { id: string } }) => row.user.id);
    expect(ids).toContain(technicianUserId);
  });

  it('rejects an invalid uuid in the path', async () => {
    await request(app).get(api('/technicians/12345')).expect(400);
  });

  it('404s on a well-formed but unknown id', async () => {
    await request(app).get(api('/technicians/3f7c1f5e-3b7e-4f3e-9b0a-2c5f6d7e8a90')).expect(404);
  });
});

describe('Booking lifecycle', () => {
  it('creates a booking in REQUESTED status', async () => {
    const res = await request(app)
      .post(api('/bookings'))
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        serviceId,
        scheduledAt: tomorrowAt10(),
        address: 'House 12, Road 5, Dhanmondi, Dhaka',
        city: 'Dhaka',
        notes: 'Integration test',
      })
      .expect(201);

    expect(res.body.data.status).toBe('REQUESTED');
    expect(res.body.data.amount).toBe('1500');
    expect(res.body.data.bookingCode).toMatch(/^FIN-/);
    bookingId = res.body.data.id;
  });

  it('refuses a second booking in the same slot', async () => {
    await request(app)
      .post(api('/bookings'))
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ serviceId, scheduledAt: tomorrowAt10(), address: 'Clashing slot' })
      .expect(409);
  });

  it('refuses a booking outside published availability', async () => {
    const late = new Date();
    late.setDate(late.getDate() + 1);
    late.setHours(23, 30, 0, 0);

    await request(app)
      .post(api('/bookings'))
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ serviceId, scheduledAt: late.toISOString(), address: 'Too late in the day' })
      .expect(409);
  });

  it('will not start a job that has not been paid for', async () => {
    const res = await request(app)
      .patch(api(`/technician/bookings/${bookingId}`))
      .set('Authorization', `Bearer ${technicianToken}`)
      .send({ status: 'IN_PROGRESS' })
      .expect(400);

    expect(res.body.message).toContain('REQUESTED');
  });

  it('requires a reason to decline', async () => {
    await request(app)
      .patch(api(`/technician/bookings/${bookingId}`))
      .set('Authorization', `Bearer ${technicianToken}`)
      .send({ status: 'DECLINED' })
      .expect(400);
  });

  it('lets the assigned technician accept it', async () => {
    const res = await request(app)
      .patch(api(`/technician/bookings/${bookingId}`))
      .set('Authorization', `Bearer ${technicianToken}`)
      .send({ status: 'ACCEPTED' })
      .expect(200);

    expect(res.body.data.status).toBe('ACCEPTED');
    expect(res.body.data.acceptedAt).not.toBeNull();
  });

  it('stops a different technician from touching the booking', async () => {
    await request(app)
      .patch(api(`/technician/bookings/${bookingId}`))
      .set('Authorization', `Bearer ${outsiderToken}`)
      .send({ status: 'COMPLETED' })
      .expect(403);
  });

  it('hides the booking from an unrelated user', async () => {
    await request(app)
      .get(api(`/bookings/${bookingId}`))
      .set('Authorization', `Bearer ${outsiderToken}`)
      .expect(403);
  });

  it('scopes the list by role', async () => {
    const asCustomer = await request(app)
      .get(api('/bookings?limit=100'))
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);

    expect(asCustomer.body.data.every((b: { customerId: string }) => b.customerId === customerId)).toBe(
      true,
    );

    const asOutsider = await request(app)
      .get(api('/bookings?limit=100'))
      .set('Authorization', `Bearer ${outsiderToken}`)
      .expect(200);

    expect(asOutsider.body.data).toHaveLength(0);
  });
});

describe('Payments', () => {
  it('rejects an unsupported provider', async () => {
    await request(app)
      .post(api('/payments/create'))
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ bookingId, provider: 'CASH_ON_DELIVERY' })
      .expect(400);
  });

  it('stops a technician from paying for a booking', async () => {
    await request(app)
      .post(api('/payments/create'))
      .set('Authorization', `Bearer ${technicianToken}`)
      .send({ bookingId, provider: 'STRIPE' })
      .expect(403);
  });

  it('rejects a Stripe webhook without a signature', async () => {
    await request(app)
      .post(api('/payments/webhook/stripe'))
      .send({ type: 'checkout.session.completed' })
      .expect(400);
  });

  /**
   * The gateway call itself is out of scope for an automated test, but the
   * settlement path it feeds into is the part that must never double-credit.
   */
  it('settles a payment idempotently and moves the booking to PAID', async () => {
    const payment = await prisma.payment.create({
      data: {
        transactionId: `ITTEST${stamp}`,
        bookingId,
        customerId,
        amount: '1500.00',
        currency: 'BDT',
        provider: 'SSLCOMMERZ',
        status: 'PENDING',
      },
    });

    const first = await PaymentService.settle({
      transactionId: payment.transactionId,
      gatewayReference: 'val_test_1',
      method: 'MOBILE_BANKING',
      verifiedAmount: 1500,
    });

    expect(first.alreadySettled).toBe(false);
    expect(first.payment.status).toBe('COMPLETED');
    expect(first.booking.status).toBe('PAID');

    const second = await PaymentService.settle({
      transactionId: payment.transactionId,
      gatewayReference: 'val_test_1',
      verifiedAmount: 1500,
    });

    expect(second.alreadySettled).toBe(true);

    const settledCount = await prisma.payment.count({
      where: { bookingId, status: 'COMPLETED' },
    });
    expect(settledCount).toBe(1);
  });

  it('refuses to settle when the gateway reports a different amount', async () => {
    const payment = await prisma.payment.create({
      data: {
        transactionId: `ITMISMATCH${stamp}`,
        bookingId,
        customerId,
        amount: '1500.00',
        currency: 'BDT',
        provider: 'SSLCOMMERZ',
        status: 'PENDING',
      },
    });

    await expect(
      PaymentService.settle({ transactionId: payment.transactionId, verifiedAmount: 1 }),
    ).rejects.toThrow(/amount does not match/i);

    const stored = await prisma.payment.findUnique({ where: { id: payment.id } });
    expect(stored?.status).toBe('FAILED');
  });

  it('will not create a second payment for a booking already paid', async () => {
    await request(app)
      .post(api('/payments/create'))
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ bookingId, provider: 'SSLCOMMERZ' })
      .expect(409);
  });

  it('shows the payment in the customer history', async () => {
    const res = await request(app)
      .get(api(`/payments?bookingId=${bookingId}`))
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);

    expect(res.body.data.payments.length).toBeGreaterThanOrEqual(1);
    expect(res.body.data.summary.totalPaid).toBe('1500');
  });
});

describe('Completion and review', () => {
  it('runs the job from PAID to COMPLETED', async () => {
    const started = await request(app)
      .patch(api(`/technician/bookings/${bookingId}`))
      .set('Authorization', `Bearer ${technicianToken}`)
      .send({ status: 'IN_PROGRESS' })
      .expect(200);
    expect(started.body.data.status).toBe('IN_PROGRESS');

    const completed = await request(app)
      .patch(api(`/technician/bookings/${bookingId}`))
      .set('Authorization', `Bearer ${technicianToken}`)
      .send({ status: 'COMPLETED' })
      .expect(200);
    expect(completed.body.data.status).toBe('COMPLETED');
    expect(completed.body.data.completedAt).not.toBeNull();
  });

  it('cannot be cancelled once the work is done', async () => {
    await request(app)
      .patch(api(`/bookings/${bookingId}/cancel`))
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ cancelReason: 'Too late' })
      .expect(400);
  });

  it('accepts a review and updates the technician rating', async () => {
    const res = await request(app)
      .post(api('/reviews'))
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ bookingId, rating: 5, comment: 'Excellent work, arrived on time.' })
      .expect(201);

    expect(res.body.data.rating).toBe(5);

    const profile = await prisma.technicianProfile.findUnique({
      where: { userId: technicianUserId },
    });
    expect(profile?.avgRating).toBe(5);
    expect(profile?.totalReviews).toBe(1);
    expect(profile?.totalJobs).toBe(1);
  });

  it('allows only one review per booking', async () => {
    await request(app)
      .post(api('/reviews'))
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ bookingId, rating: 3 })
      .expect(409);
  });

  it('recomputes the average when the rating is edited', async () => {
    const list = await request(app)
      .get(api(`/reviews?technicianId=${(await prisma.technicianProfile.findUnique({ where: { userId: technicianUserId } }))!.id}`))
      .expect(200);

    const reviewId = list.body.data.reviews[0].id;

    await request(app)
      .patch(api(`/reviews/${reviewId}`))
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ rating: 3 })
      .expect(200);

    const profile = await prisma.technicianProfile.findUnique({
      where: { userId: technicianUserId },
    });
    expect(profile?.avgRating).toBe(3);
  });
});

describe('Admin moderation', () => {
  it('bans a user and immediately invalidates their token', async () => {
    await request(app)
      .patch(api(`/admin/users/${outsiderId}`))
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'BANNED' })
      .expect(200);

    await request(app)
      .get(api('/auth/me'))
      .set('Authorization', `Bearer ${outsiderToken}`)
      .expect(403);

    await request(app)
      .post(api('/auth/login'))
      .send({ email: outsiderEmail, password: PASSWORD })
      .expect(403);
  });

  it('reinstates the user', async () => {
    await request(app)
      .patch(api(`/admin/users/${outsiderId}`))
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'ACTIVE' })
      .expect(200);

    await request(app)
      .post(api('/auth/login'))
      .send({ email: outsiderEmail, password: PASSWORD })
      .expect(200);
  });

  it('refuses to ban an admin account', async () => {
    const admin = await prisma.user.findUnique({ where: { email: config.admin.email } });

    await request(app)
      .patch(api(`/admin/users/${admin!.id}`))
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'BANNED' })
      .expect(400);
  });

  it('returns dashboard statistics', async () => {
    const res = await request(app)
      .get(api('/admin/stats'))
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(res.body.data.bookings.total).toBeGreaterThan(0);
    expect(res.body.data.revenue.totalCollected).toBeDefined();
  });
});

describe('Password change', () => {
  it('invalidates tokens issued before the change', async () => {
    const login = await request(app)
      .post(api('/auth/login'))
      .send({ email: customerEmail, password: PASSWORD });
    const oldToken = login.body.data.accessToken;

    // Tokens carry a second-resolution `iat`; wait so the new timestamp is strictly later.
    await new Promise((resolve) => setTimeout(resolve, 1100));

    await request(app)
      .post(api('/auth/change-password'))
      .set('Authorization', `Bearer ${oldToken}`)
      .send({ oldPassword: PASSWORD, newPassword: 'NewPass@123' })
      .expect(200);

    await request(app).get(api('/auth/me')).set('Authorization', `Bearer ${oldToken}`).expect(401);

    await request(app)
      .post(api('/auth/login'))
      .send({ email: customerEmail, password: 'NewPass@123' })
      .expect(200);
  });
});
