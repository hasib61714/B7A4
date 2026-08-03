import { Router } from 'express';
import auth from '../../middlewares/auth';
import validateRequest from '../../middlewares/validateRequest';
import { ReviewController } from './review.controller';
import { ReviewValidation } from './review.validation';

const router = Router();

// ---- Public -------------------------------------------------------------
router.get('/', validateRequest(ReviewValidation.listReviewSchema), ReviewController.list);
router.get('/:id', validateRequest(ReviewValidation.reviewIdSchema), ReviewController.getById);

// ---- Customer -----------------------------------------------------------
router.post(
  '/',
  auth('CUSTOMER'),
  validateRequest(ReviewValidation.createReviewSchema),
  ReviewController.create,
);

router.patch(
  '/:id',
  auth('CUSTOMER'),
  validateRequest(ReviewValidation.updateReviewSchema),
  ReviewController.update,
);

router.delete(
  '/:id',
  auth('CUSTOMER', 'ADMIN'),
  validateRequest(ReviewValidation.reviewIdSchema),
  ReviewController.remove,
);

export const ReviewRoutes = router;
