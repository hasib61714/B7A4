import { Router } from 'express';
import auth from '../../middlewares/auth';
import validateRequest from '../../middlewares/validateRequest';
import { BookingController } from '../booking/booking.controller';
import { BookingValidation } from '../booking/booking.validation';
import { CategoryController } from '../category/category.controller';
import { CategoryValidation } from '../category/category.validation';
import { AdminController } from './admin.controller';
import { AdminValidation } from './admin.validation';

const router = Router();

// Every route below is admin-only.
router.use(auth('ADMIN'));

// ---- Users --------------------------------------------------------------
router.get('/users', validateRequest(AdminValidation.listUsersSchema), AdminController.listUsers);
router.get('/users/:id', validateRequest(AdminValidation.userIdSchema), AdminController.getUserById);
router.patch(
  '/users/:id',
  validateRequest(AdminValidation.updateUserStatusSchema),
  AdminController.updateUserStatus,
);

// ---- Technicians --------------------------------------------------------
router.patch(
  '/technicians/:id/verify',
  validateRequest(AdminValidation.verifyTechnicianSchema),
  AdminController.verifyTechnician,
);

// ---- Bookings (platform-wide, scoped by the booking service) ------------
router.get(
  '/bookings',
  validateRequest(BookingValidation.listBookingSchema),
  BookingController.list,
);

// ---- Categories ---------------------------------------------------------
router.get('/categories', validateRequest(CategoryValidation.listCategorySchema), CategoryController.list);
router.post(
  '/categories',
  validateRequest(CategoryValidation.createCategorySchema),
  CategoryController.create,
);
router.patch(
  '/categories/:id',
  validateRequest(CategoryValidation.updateCategorySchema),
  CategoryController.update,
);
router.delete(
  '/categories/:id',
  validateRequest(CategoryValidation.categoryIdSchema),
  CategoryController.remove,
);

// ---- Dashboard ----------------------------------------------------------
router.get('/stats', AdminController.getStats);

export const AdminRoutes = router;
