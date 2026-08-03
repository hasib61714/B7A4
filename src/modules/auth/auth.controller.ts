import type { Request, Response } from 'express';
import { config } from '../../config';
import ApiError from '../../errors/ApiError';
import catchAsync from '../../shared/catchAsync';
import { httpStatus } from '../../shared/httpStatus';
import sendResponse from '../../shared/sendResponse';
import { AuthService } from './auth.service';

const REFRESH_COOKIE = 'refreshToken';

const setRefreshCookie = (res: Response, token: string) => {
  res.cookie(REFRESH_COOKIE, token, {
    httpOnly: true,
    secure: config.isProduction,
    sameSite: 'lax',
    maxAge: 30 * 24 * 60 * 60 * 1000,
  });
};

const register = catchAsync(async (req: Request, res: Response) => {
  const result = await AuthService.register(req.body);
  setRefreshCookie(res, result.refreshToken);

  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    message: 'Registration successful',
    data: result,
  });
});

const login = catchAsync(async (req: Request, res: Response) => {
  const result = await AuthService.login(req.body.email, req.body.password);
  setRefreshCookie(res, result.refreshToken);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    message: 'Login successful',
    data: result,
  });
});

const refreshToken = catchAsync(async (req: Request, res: Response) => {
  const token: string | undefined = req.cookies?.[REFRESH_COOKIE] ?? req.body?.refreshToken;
  if (!token) {
    throw new ApiError(httpStatus.UNAUTHORIZED, 'Refresh token is required', [
      { path: 'refreshToken', message: 'Provide it in the body or as an httpOnly cookie' },
    ]);
  }

  const result = await AuthService.refreshToken(token);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    message: 'Access token refreshed',
    data: result,
  });
});

const getMe = catchAsync(async (req: Request, res: Response) => {
  const result = await AuthService.getMe(req.user!.userId);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    message: 'Current user retrieved successfully',
    data: result,
  });
});

const changePassword = catchAsync(async (req: Request, res: Response) => {
  const result = await AuthService.changePassword(
    req.user!.userId,
    req.body.oldPassword,
    req.body.newPassword,
  );
  res.clearCookie(REFRESH_COOKIE);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    message: result.message,
    data: null,
  });
});

const logout = catchAsync(async (_req: Request, res: Response) => {
  res.clearCookie(REFRESH_COOKIE);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    message: 'Logged out successfully',
    data: null,
  });
});

export const AuthController = {
  register,
  login,
  refreshToken,
  getMe,
  changePassword,
  logout,
};
