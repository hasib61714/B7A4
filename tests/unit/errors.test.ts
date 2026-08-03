import { z } from 'zod';
import ApiError from '../../src/errors/ApiError';
import { handleZodError } from '../../src/errors/handleZodError';
import { createAccessToken, verifyToken } from '../../src/shared/jwt';
import { comparePassword, hashPassword } from '../../src/shared/password';
import { config } from '../../src/config';

describe('ApiError', () => {
  it('carries a status code and structured details', () => {
    const error = new ApiError(409, 'Already exists', [{ path: 'email', message: 'duplicate' }]);

    expect(error).toBeInstanceOf(Error);
    expect(error.statusCode).toBe(409);
    expect(error.isOperational).toBe(true);
    expect(error.errorDetails).toEqual([{ path: 'email', message: 'duplicate' }]);
  });
});

describe('handleZodError', () => {
  it('flattens issues into path/message pairs with a 400 status', () => {
    const schema = z.object({
      body: z.object({ email: z.email(), age: z.number().int() }),
    });

    const result = schema.safeParse({ body: { email: 'nope', age: 1.5 } });
    expect(result.success).toBe(false);

    if (!result.success) {
      const normalised = handleZodError(result.error);
      expect(normalised.statusCode).toBe(400);
      expect(normalised.message).toBe('Validation failed');
      expect(normalised.errorDetails).toHaveLength(2);
      expect(normalised.errorDetails.map((detail) => detail.path)).toEqual([
        'body.email',
        'body.age',
      ]);
    }
  });
});

describe('password hashing', () => {
  it('produces a verifiable, non-reversible hash', async () => {
    const hashed = await hashPassword('Test@1234');

    expect(hashed).not.toBe('Test@1234');
    expect(await comparePassword('Test@1234', hashed)).toBe(true);
    expect(await comparePassword('Test@12345', hashed)).toBe(false);
  });
});

describe('jwt', () => {
  it('round-trips the auth payload', () => {
    const token = createAccessToken({
      userId: 'e2f8a1c0-1111-4222-8333-444455556666',
      email: 'user@example.com',
      role: 'CUSTOMER',
    });

    const decoded = verifyToken(token, config.jwt.accessSecret);
    expect(decoded.userId).toBe('e2f8a1c0-1111-4222-8333-444455556666');
    expect(decoded.role).toBe('CUSTOMER');
    expect(decoded.iat).toBeDefined();
  });

  it('rejects a token signed with a different secret', () => {
    const token = createAccessToken({
      userId: 'e2f8a1c0-1111-4222-8333-444455556666',
      email: 'user@example.com',
      role: 'CUSTOMER',
    });

    expect(() => verifyToken(token, 'a-completely-different-secret')).toThrow();
  });
});
