import { Router } from 'express';
import auth from '../../middlewares/auth';
import validateRequest from '../../middlewares/validateRequest';
import { BookingController } from '../booking/booking.controller';
import { BookingValidation } from '../booking/booking.validation';
import { ServiceController } from '../service/service.controller';
import { ServiceValidation } from '../service/service.validation';
import { TechnicianController } from './technician.controller';
import { TechnicianValidation } from './technician.validation';

/**
 * The authenticated technician workspace, mounted at /api/technician.
 * Everything here operates on "my" resources - the technician id is always
 * resolved from the JWT, never from the URL.
 */
const router = Router();

router.use(auth('TECHNICIAN'));

// ---- Profile ------------------------------------------------------------
router.get('/profile', TechnicianController.getMyProfile);
router.put(
  '/profile',
  validateRequest(TechnicianValidation.updateProfileSchema),
  TechnicianController.updateMyProfile,
);

// ---- Availability -------------------------------------------------------
router.put(
  '/availability',
  validateRequest(TechnicianValidation.updateAvailabilitySchema),
  TechnicianController.updateAvailability,
);

// ---- Services -----------------------------------------------------------
router.get('/services', ServiceController.listMine);
router.post(
  '/services',
  validateRequest(ServiceValidation.createServiceSchema),
  ServiceController.create,
);
router.patch(
  '/services/:id',
  validateRequest(ServiceValidation.updateServiceSchema),
  ServiceController.update,
);
router.delete(
  '/services/:id',
  validateRequest(ServiceValidation.serviceIdSchema),
  ServiceController.remove,
);

// ---- Bookings -----------------------------------------------------------
router.get(
  '/bookings',
  validateRequest(BookingValidation.listBookingSchema),
  BookingController.list,
);
router.patch(
  '/bookings/:id',
  validateRequest(BookingValidation.updateBookingStatusSchema),
  BookingController.updateStatus,
);

export const TechnicianPrivateRoutes = router;

/** Public technician discovery, mounted at /api/technicians. */
const publicRouter = Router();

publicRouter.get(
  '/',
  validateRequest(TechnicianValidation.listTechniciansSchema),
  TechnicianController.list,
);
publicRouter.get(
  '/:id',
  validateRequest(TechnicianValidation.technicianIdSchema),
  TechnicianController.getById,
);
publicRouter.get(
  '/:id/availability',
  validateRequest(TechnicianValidation.technicianIdSchema),
  TechnicianController.getAvailability,
);

export const TechnicianPublicRoutes = publicRouter;
