import { AuthValidation } from '../../src/modules/auth/auth.validation';
import { BookingValidation } from '../../src/modules/booking/booking.validation';
import { PaymentValidation } from '../../src/modules/payment/payment.validation';
import { ReviewValidation } from '../../src/modules/review/review.validation';
import { TechnicianValidation } from '../../src/modules/technician/technician.validation';

const inFuture = (days = 3) => new Date(Date.now() + days * 86_400_000).toISOString();

describe('register validation', () => {
  const valid = {
    body: { name: 'Rahim Uddin', email: 'Rahim@Example.com ', password: 'Test@1234' },
  };

  it('accepts a valid payload and normalises the email', () => {
    const parsed = AuthValidation.registerSchema.parse(valid);
    expect(parsed.body.email).toBe('rahim@example.com');
    expect(parsed.body.role).toBe('CUSTOMER');
  });

  it('rejects a password without a digit', () => {
    const result = AuthValidation.registerSchema.safeParse({
      body: { ...valid.body, password: 'password' },
    });
    expect(result.success).toBe(false);
  });

  it('refuses to let anyone self-register as ADMIN', () => {
    const result = AuthValidation.registerSchema.safeParse({
      body: { ...valid.body, role: 'ADMIN' },
    });
    expect(result.success).toBe(false);
  });

  it('strips nothing but rejects unknown fields outright', () => {
    const result = AuthValidation.registerSchema.safeParse({
      body: { ...valid.body, isAdmin: true },
    });
    expect(result.success).toBe(false);
  });
});

describe('change password validation', () => {
  it('requires the new password to differ from the old one', () => {
    const result = AuthValidation.changePasswordSchema.safeParse({
      body: { oldPassword: 'Test@1234', newPassword: 'Test@1234' },
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].path).toContain('newPassword');
    }
  });
});

describe('booking validation', () => {
  const base = {
    serviceId: '3f7c1f5e-3b7e-4f3e-9b0a-2c5f6d7e8a90',
    address: 'House 12, Road 5, Dhanmondi',
  };

  it('accepts a future schedule', () => {
    const result = BookingValidation.createBookingSchema.safeParse({
      body: { ...base, scheduledAt: inFuture() },
    });
    expect(result.success).toBe(true);
  });

  it('rejects a schedule in the past', () => {
    const result = BookingValidation.createBookingSchema.safeParse({
      body: { ...base, scheduledAt: '2020-01-01T10:00:00.000Z' },
    });
    expect(result.success).toBe(false);
  });

  it('rejects a non-uuid serviceId', () => {
    const result = BookingValidation.createBookingSchema.safeParse({
      body: { ...base, serviceId: '42', scheduledAt: inFuture() },
    });
    expect(result.success).toBe(false);
  });

  it('requires a reason when declining', () => {
    const params = { id: '3f7c1f5e-3b7e-4f3e-9b0a-2c5f6d7e8a90' };
    expect(
      BookingValidation.updateBookingStatusSchema.safeParse({
        params,
        body: { status: 'DECLINED' },
      }).success,
    ).toBe(false);

    expect(
      BookingValidation.updateBookingStatusSchema.safeParse({
        params,
        body: { status: 'DECLINED', declineReason: 'Fully booked that day' },
      }).success,
    ).toBe(true);
  });

  it('does not allow a technician to set an arbitrary status', () => {
    const result = BookingValidation.updateBookingStatusSchema.safeParse({
      params: { id: '3f7c1f5e-3b7e-4f3e-9b0a-2c5f6d7e8a90' },
      body: { status: 'PAID' },
    });
    expect(result.success).toBe(false);
  });
});

describe('availability validation', () => {
  it('rejects a slot that ends before it starts', () => {
    const result = TechnicianValidation.updateAvailabilitySchema.safeParse({
      body: { slots: [{ dayOfWeek: 'MONDAY', startTime: '18:00', endTime: '09:00' }] },
    });
    expect(result.success).toBe(false);
  });

  it('rejects a malformed time', () => {
    const result = TechnicianValidation.updateAvailabilitySchema.safeParse({
      body: { slots: [{ dayOfWeek: 'MONDAY', startTime: '9am', endTime: '18:00' }] },
    });
    expect(result.success).toBe(false);
  });

  it('accepts a well formed weekly schedule', () => {
    const result = TechnicianValidation.updateAvailabilitySchema.safeParse({
      body: {
        slots: [
          { dayOfWeek: 'SATURDAY', startTime: '09:00', endTime: '13:00' },
          { dayOfWeek: 'SATURDAY', startTime: '14:00', endTime: '18:00' },
        ],
      },
    });
    expect(result.success).toBe(true);
  });
});

describe('payment validation', () => {
  it('only accepts the two supported providers', () => {
    const body = { bookingId: '3f7c1f5e-3b7e-4f3e-9b0a-2c5f6d7e8a90', provider: 'CASH' };
    expect(PaymentValidation.createPaymentSchema.safeParse({ body }).success).toBe(false);

    expect(
      PaymentValidation.createPaymentSchema.safeParse({
        body: { ...body, provider: 'SSLCOMMERZ' },
      }).success,
    ).toBe(true);
  });
});

describe('review validation', () => {
  it.each([
    [0, false],
    [1, true],
    [5, true],
    [6, false],
    [4.5, false],
  ])('rating %p -> valid: %p', (rating, expected) => {
    const result = ReviewValidation.createReviewSchema.safeParse({
      body: { bookingId: '3f7c1f5e-3b7e-4f3e-9b0a-2c5f6d7e8a90', rating },
    });
    expect(result.success).toBe(expected);
  });
});
