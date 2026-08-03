import jwt from 'jsonwebtoken';
import { config } from '../../config';
import ApiError from '../../errors/ApiError';
import { httpStatus } from '../../shared/httpStatus';
import { createAccessToken, createRefreshToken, verifyToken } from '../../shared/jwt';
import { comparePassword, hashPassword } from '../../shared/password';
import { prisma } from '../../shared/prisma';
import type { RegisterPayload } from './auth.validation';

/** Fields that may safely leave the API - `password` is never among them. */
const publicUserSelect = {
  id: true,
  name: true,
  email: true,
  phone: true,
  address: true,
  city: true,
  avatarUrl: true,
  role: true,
  status: true,
  createdAt: true,
  updatedAt: true,
} as const;

const issueTokens = (user: { id: string; email: string; role: 'CUSTOMER' | 'TECHNICIAN' | 'ADMIN' }) => {
  const payload = { userId: user.id, email: user.email, role: user.role };
  return {
    accessToken: createAccessToken(payload),
    refreshToken: createRefreshToken(payload),
  };
};

const register = async (payload: RegisterPayload) => {
  const existing = await prisma.user.findUnique({ where: { email: payload.email } });
  if (existing) {
    throw new ApiError(httpStatus.CONFLICT, 'An account with this email already exists', [
      { path: 'email', message: 'Email is already registered' },
    ]);
  }

  const hashedPassword = await hashPassword(payload.password);

  // The user row and (for technicians) the profile row must appear together.
  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        name: payload.name,
        email: payload.email,
        password: hashedPassword,
        role: payload.role,
        phone: payload.phone ?? null,
        address: payload.address ?? null,
        city: payload.city ?? null,
      },
      select: publicUserSelect,
    });

    if (payload.role === 'TECHNICIAN') {
      await tx.technicianProfile.create({
        data: {
          userId: created.id,
          bio: payload.bio ?? null,
          experienceYears: payload.experienceYears ?? 0,
          hourlyRate: payload.hourlyRate ?? 0,
          city: payload.city ?? null,
          address: payload.address ?? null,
          skills: payload.skills ?? [],
        },
      });
    }

    return created;
  });

  return { user, ...issueTokens(user) };
};

const login = async (email: string, password: string) => {
  const user = await prisma.user.findUnique({ where: { email } });

  // Same message for "unknown email" and "wrong password" - no user enumeration.
  if (!user || !(await comparePassword(password, user.password))) {
    throw new ApiError(httpStatus.UNAUTHORIZED, 'Invalid email or password');
  }

  if (user.status === 'BANNED') {
    throw new ApiError(
      httpStatus.FORBIDDEN,
      'Your account has been banned. Please contact support.',
    );
  }

  const { password: _password, passwordChangedAt: _passwordChangedAt, ...safeUser } = user;

  return { user: safeUser, ...issueTokens(user) };
};

const refreshToken = async (token: string) => {
  let decoded;
  try {
    decoded = verifyToken(token, config.jwt.refreshSecret);
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      throw new ApiError(httpStatus.UNAUTHORIZED, 'Refresh token has expired. Please log in again.');
    }
    throw new ApiError(httpStatus.UNAUTHORIZED, 'Invalid refresh token');
  }

  const user = await prisma.user.findUnique({
    where: { id: decoded.userId },
    select: { ...publicUserSelect, passwordChangedAt: true },
  });

  if (!user) throw new ApiError(httpStatus.UNAUTHORIZED, 'This account no longer exists');
  if (user.status === 'BANNED') {
    throw new ApiError(httpStatus.FORBIDDEN, 'Your account has been banned.');
  }
  if (user.passwordChangedAt && decoded.iat) {
    if (decoded.iat < Math.floor(user.passwordChangedAt.getTime() / 1000)) {
      throw new ApiError(httpStatus.UNAUTHORIZED, 'Password changed. Please log in again.');
    }
  }

  const { passwordChangedAt: _passwordChangedAt, ...safeUser } = user;

  return { user: safeUser, accessToken: createAccessToken({ userId: user.id, email: user.email, role: user.role }) };
};

const getMe = async (userId: string) => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      ...publicUserSelect,
      technicianProfile: {
        select: {
          id: true,
          bio: true,
          experienceYears: true,
          hourlyRate: true,
          city: true,
          area: true,
          skills: true,
          isVerified: true,
          isAvailable: true,
          avgRating: true,
          totalReviews: true,
          totalJobs: true,
        },
      },
    },
  });

  if (!user) throw new ApiError(httpStatus.NOT_FOUND, 'User not found');
  return user;
};

const changePassword = async (userId: string, oldPassword: string, newPassword: string) => {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new ApiError(httpStatus.NOT_FOUND, 'User not found');

  if (!(await comparePassword(oldPassword, user.password))) {
    throw new ApiError(httpStatus.UNAUTHORIZED, 'Current password is incorrect', [
      { path: 'oldPassword', message: 'Current password is incorrect' },
    ]);
  }

  await prisma.user.update({
    where: { id: userId },
    data: {
      password: await hashPassword(newPassword),
      // Invalidates every token issued before this instant.
      passwordChangedAt: new Date(),
    },
  });

  return { message: 'Password changed successfully. Please log in again.' };
};

export const AuthService = {
  register,
  login,
  refreshToken,
  getMe,
  changePassword,
  publicUserSelect,
};
