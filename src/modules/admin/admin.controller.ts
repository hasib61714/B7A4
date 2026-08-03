import type { Request, Response } from 'express';
import catchAsync from '../../shared/catchAsync';
import { httpStatus } from '../../shared/httpStatus';
import { pick } from '../../shared/pagination';
import sendResponse from '../../shared/sendResponse';
import { AdminService } from './admin.service';

const listUsers = catchAsync(async (req: Request, res: Response) => {
  const filters = pick(req.query, ['searchTerm', 'role', 'status']);
  const options = pick(req.query, ['page', 'limit', 'sortBy', 'sortOrder']);
  const result = await AdminService.listUsers(filters, options);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    message: 'Users retrieved successfully',
    meta: result.meta,
    data: result.data,
  });
});

const getUserById = catchAsync(async (req: Request, res: Response) => {
  const result = await AdminService.getUserById(req.params.id);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    message: 'User retrieved successfully',
    data: result,
  });
});

const updateUserStatus = catchAsync(async (req: Request, res: Response) => {
  const result = await AdminService.updateUserStatus(
    req.user!.userId,
    req.params.id,
    req.body.status,
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    message: `User ${req.body.status === 'BANNED' ? 'banned' : 'reinstated'} successfully`,
    data: result,
  });
});

const verifyTechnician = catchAsync(async (req: Request, res: Response) => {
  const result = await AdminService.setTechnicianVerification(req.params.id, req.body.isVerified);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    message: `Technician ${req.body.isVerified ? 'verified' : 'unverified'} successfully`,
    data: result,
  });
});

const getStats = catchAsync(async (_req: Request, res: Response) => {
  const result = await AdminService.getDashboardStats();

  sendResponse(res, {
    statusCode: httpStatus.OK,
    message: 'Dashboard statistics retrieved successfully',
    data: result,
  });
});

export const AdminController = {
  listUsers,
  getUserById,
  updateUserStatus,
  verifyTechnician,
  getStats,
};
