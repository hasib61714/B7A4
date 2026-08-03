import type { Response } from 'express';

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ApiResponse<T> {
  success: boolean;
  statusCode: number;
  message: string;
  meta?: PaginationMeta;
  data: T;
}

/**
 * The single success envelope used by every endpoint, so clients can rely on
 * one shape: { success, statusCode, message, meta?, data }.
 */
export const sendResponse = <T>(
  res: Response,
  payload: { statusCode: number; message: string; data: T; meta?: PaginationMeta },
): void => {
  const body: ApiResponse<T> = {
    success: true,
    statusCode: payload.statusCode,
    message: payload.message,
    ...(payload.meta ? { meta: payload.meta } : {}),
    data: payload.data,
  };

  res.status(payload.statusCode).json(body);
};

export default sendResponse;
