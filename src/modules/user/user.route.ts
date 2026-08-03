import { Router } from 'express';
import auth from '../../middlewares/auth';
import validateRequest from '../../middlewares/validateRequest';
import catchAsync from '../../shared/catchAsync';
import { httpStatus } from '../../shared/httpStatus';
import sendResponse from '../../shared/sendResponse';
import { UserService } from './user.service';
import { UserValidation } from './user.validation';

const router = Router();

router.patch(
  '/profile',
  auth('CUSTOMER', 'TECHNICIAN', 'ADMIN'),
  validateRequest(UserValidation.updateProfileSchema),
  catchAsync(async (req, res) => {
    const result = await UserService.updateProfile(req.user!.userId, req.body);

    sendResponse(res, {
      statusCode: httpStatus.OK,
      message: 'Profile updated successfully',
      data: result,
    });
  }),
);

router.get(
  '/stats',
  auth('CUSTOMER'),
  catchAsync(async (req, res) => {
    const result = await UserService.getMyStats(req.user!.userId);

    sendResponse(res, {
      statusCode: httpStatus.OK,
      message: 'Statistics retrieved successfully',
      data: result,
    });
  }),
);

export const UserRoutes = router;
