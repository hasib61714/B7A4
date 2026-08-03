import { Router } from 'express';
import auth from '../../middlewares/auth';
import validateRequest from '../../middlewares/validateRequest';
import { BookingController } from './booking.controller';
import { BookingValidation } from './booking.validation';

const router = Router();

router.post(
  '/',
  auth('CUSTOMER'),
  validateRequest(BookingValidation.createBookingSchema),
  BookingController.create,
);

// Scoped automatically: customers see their own, technicians see assigned, admins see all.
router.get(
  '/',
  auth('CUSTOMER', 'TECHNICIAN', 'ADMIN'),
  validateRequest(BookingValidation.listBookingSchema),
  BookingController.list,
);

router.get(
  '/:id',
  auth('CUSTOMER', 'TECHNICIAN', 'ADMIN'),
  validateRequest(BookingValidation.bookingIdSchema),
  BookingController.getById,
);

router.patch(
  '/:id/cancel',
  auth('CUSTOMER'),
  validateRequest(BookingValidation.cancelBookingSchema),
  BookingController.cancel,
);

export const BookingRoutes = router;
