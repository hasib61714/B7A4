import type { Request, Response } from 'express';
import catchAsync from '../../shared/catchAsync';
import { httpStatus } from '../../shared/httpStatus';
import { pick } from '../../shared/pagination';
import sendResponse from '../../shared/sendResponse';
import { ServiceService } from './service.service';

const list = catchAsync(async (req: Request, res: Response) => {
  const filters = pick(req.query, [
    'searchTerm',
    'categoryId',
    'categorySlug',
    'technicianId',
    'city',
    'minPrice',
    'maxPrice',
    'minRating',
    'priceUnit',
  ]);
  const options = pick(req.query, ['page', 'limit', 'sortBy', 'sortOrder']);
  const result = await ServiceService.list(filters, options);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    message: 'Services retrieved successfully',
    meta: result.meta,
    data: result.data,
  });
});

const getById = catchAsync(async (req: Request, res: Response) => {
  const result = await ServiceService.getById(req.params.id);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    message: 'Service retrieved successfully',
    data: result,
  });
});

const create = catchAsync(async (req: Request, res: Response) => {
  const result = await ServiceService.create(req.user!.userId, req.body);

  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    message: 'Service created successfully',
    data: result,
  });
});

const update = catchAsync(async (req: Request, res: Response) => {
  const result = await ServiceService.update(req.user!.userId, req.params.id, req.body);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    message: 'Service updated successfully',
    data: result,
  });
});

const remove = catchAsync(async (req: Request, res: Response) => {
  const result = await ServiceService.remove(req.user!.userId, req.params.id);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    message: 'Service removed successfully',
    data: result,
  });
});

const listMine = catchAsync(async (req: Request, res: Response) => {
  const options = pick(req.query, ['page', 'limit', 'sortBy', 'sortOrder']);
  const result = await ServiceService.listMine(req.user!.userId, options);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    message: 'Your services retrieved successfully',
    meta: result.meta,
    data: result.data,
  });
});

export const ServiceController = { list, getById, create, update, remove, listMine };
