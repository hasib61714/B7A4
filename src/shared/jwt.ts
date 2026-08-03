import jwt, { type JwtPayload, type SignOptions } from 'jsonwebtoken';
import { config } from '../config';
import type { Role } from '../generated/prisma/enums';

export interface AuthTokenPayload extends JwtPayload {
  userId: string;
  email: string;
  role: Role;
}

export const signToken = (
  payload: Omit<AuthTokenPayload, keyof JwtPayload>,
  secret: string,
  expiresIn: string,
): string =>
  jwt.sign(payload, secret, {
    expiresIn,
    issuer: 'fixitnow-api',
  } as SignOptions);

export const createAccessToken = (payload: Omit<AuthTokenPayload, keyof JwtPayload>): string =>
  signToken(payload, config.jwt.accessSecret, config.jwt.accessExpiresIn);

export const createRefreshToken = (payload: Omit<AuthTokenPayload, keyof JwtPayload>): string =>
  signToken(payload, config.jwt.refreshSecret, config.jwt.refreshExpiresIn);

export const verifyToken = (token: string, secret: string): AuthTokenPayload =>
  jwt.verify(token, secret) as AuthTokenPayload;
