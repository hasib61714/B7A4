import type { Request, Response } from 'express';
import catchAsync from '../../shared/catchAsync';
import { httpStatus } from '../../shared/httpStatus';
import { pick } from '../../shared/pagination';
import sendResponse from '../../shared/sendResponse';
import { ReviewService } from './review.service';

const create = catchAsync(async (req: Request, res: Response) => {
  const result = await ReviewService.create(req.user!.userId, req.body);

  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    message: 'Review submitted successfully',
    data: result,
  });
});

const list = catchAsync(async (req: Request, res: Response) => {
  const filters = pick(req.query, ['technicianId', 'rating']);
  const options = pick(req.query, ['page', 'limit', 'sortBy', 'sortOrder']);
  const result = await ReviewService.list(filters, options);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    message: 'Reviews retrieved successfully',
    meta: result.meta,
    data: { reviews: result.data, summary: result.summary },
  });
});

const getById = catchAsync(async (req: Request, res: Response) => {
  const result = await ReviewService.getById(req.params.id);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    message: 'Review retrieved successfully',
    data: result,
  });
});

const update = catchAsync(async (req: Request, res: Response) => {
  const result = await ReviewService.update(req.user!.userId, req.params.id, req.body);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    message: 'Review updated successfully',
    data: result,
  });
});

const remove = catchAsync(async (req: Request, res: Response) => {
  const result = await ReviewService.remove(req.user!, req.params.id);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    message: 'Review deleted successfully',
    data: result,
  });
});

export const ReviewController = { create, list, getById, update, remove };
