import type { Role } from '../generated/prisma/enums';

export interface AuthenticatedUser {
  userId: string;
  email: string;
  role: Role;
}

declare global {
  namespace Express {
    interface Request {
      /** Populated by the `auth()` middleware once a JWT has been verified. */
      user?: AuthenticatedUser;
      /** Raw body, captured only on the Stripe webhook route for signature verification. */
      rawBody?: Buffer;
    }
  }
}

export {};
