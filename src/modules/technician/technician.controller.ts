import type { Request, Response } from 'express';
import catchAsync from '../../shared/catchAsync';
import { httpStatus } from '../../shared/httpStatus';
import { pick } from '../../shared/pagination';
import sendResponse from '../../shared/sendResponse';
import { TechnicianService } from './technician.service';

const list = catchAsync(async (req: Request, res: Response) => {
  const filters = pick(req.query, [
    'searchTerm',
    'city',
    'categoryId',
    'minRating',
    'minRate',
    'maxRate',
    'isAvailable',
    'isVerified',
  ]);
  const options = pick(req.query, ['page', 'limit', 'sortBy', 'sortOrder']);
  const result = await TechnicianService.list(filters, options);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    message: 'Technicians retrieved successfully',
    meta: result.meta,
    data: result.data,
  });
});

const getById = catchAsync(async (req: Request, res: Response) => {
  const result = await TechnicianService.getById(req.params.id);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    message: 'Technician profile retrieved successfully',
    data: result,
  });
});

const getAvailability = catchAsync(async (req: Request, res: Response) => {
  const result = await TechnicianService.getAvailability(req.params.id);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    message: 'Availability retrieved successfully',
    data: result,
  });
});

const getMyProfile = catchAsync(async (req: Request, res: Response) => {
  const result = await TechnicianService.getMyProfile(req.user!.userId);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    message: 'Profile retrieved successfully',
    data: result,
  });
});

const updateMyProfile = catchAsync(async (req: Request, res: Response) => {
  const result = await TechnicianService.updateMyProfile(req.user!.userId, req.body);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    message: 'Profile updated successfully',
    data: result,
  });
});

const updateAvailability = catchAsync(async (req: Request, res: Response) => {
  const result = await TechnicianService.replaceAvailability(req.user!.userId, req.body.slots);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    message: 'Availability updated successfully',
    data: result,
  });
});

export const TechnicianController = {
  list,
  getById,
  getAvailability,
  getMyProfile,
  updateMyProfile,
  updateAvailability,
};
