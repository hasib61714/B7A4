import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config';
import ApiError from '../errors/ApiError';
import { httpStatus } from '../shared/httpStatus';
import { verifyToken } from '../shared/jwt';
import { prisma } from '../shared/prisma';
import type { Role } from '../generated/prisma/enums';

const extractToken = (req: Request): string | null => {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) return header.slice(7).trim();
  if (header && !header.includes(' ')) return header.trim();
  return null;
};

/**
 * Verifies the access token, re-loads the user from the database and enforces
 * role membership. The database round-trip is deliberate: a token must stop
 * working the moment the account is banned, deleted or its password changed.
 */
export const auth =
  (...allowedRoles: Role[]) =>
  async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const token = extractToken(req);
      if (!token) {
        throw new ApiError(httpStatus.UNAUTHORIZED, 'Authentication token is missing');
      }

      let decoded;
      try {
        decoded = verifyToken(token, config.jwt.accessSecret);
      } catch (error) {
        if (error instanceof jwt.TokenExpiredError) {
          throw new ApiError(httpStatus.UNAUTHORIZED, 'Access token has expired');
        }
        throw new ApiError(httpStatus.UNAUTHORIZED, 'Invalid authentication token');
      }

      const user = await prisma.user.findUnique({
        where: { id: decoded.userId },
        select: { id: true, email: true, role: true, status: true, passwordChangedAt: true },
      });

      if (!user) {
        throw new ApiError(httpStatus.UNAUTHORIZED, 'This account no longer exists');
      }

      if (user.status === 'BANNED') {
        throw new ApiError(
          httpStatus.FORBIDDEN,
          'Your account has been banned. Please contact support.',
        );
      }

      // Tokens issued before the last password change are rejected.
      if (user.passwordChangedAt && decoded.iat) {
        const changedAtSeconds = Math.floor(user.passwordChangedAt.getTime() / 1000);
        if (decoded.iat < changedAtSeconds) {
          throw new ApiError(
            httpStatus.UNAUTHORIZED,
            'Password was changed recently. Please log in again.',
          );
        }
      }

      if (allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
        throw new ApiError(
          httpStatus.FORBIDDEN,
          'You do not have permission to access this resource',
        );
      }

      req.user = { userId: user.id, email: user.email, role: user.role };
      next();
    } catch (error) {
      next(error);
    }
  };

/**
 * Attaches `req.user` when a valid token is present but never rejects the
 * request - used by public endpoints that enrich their response for logged-in
 * callers.
 */
export const optionalAuth = async (
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> => {
  const token = extractToken(req);
  if (!token) return next();

  try {
    const decoded = verifyToken(token, config.jwt.accessSecret);
    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      select: { id: true, email: true, role: true, status: true },
    });
    if (user && user.status === 'ACTIVE') {
      req.user = { userId: user.id, email: user.email, role: user.role };
    }
  } catch {
    // A bad token on a public route is simply ignored.
  }

  next();
};

export default auth;
