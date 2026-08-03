import { Router } from 'express';
import auth from '../../middlewares/auth';
import validateRequest from '../../middlewares/validateRequest';
import { CategoryController } from './category.controller';
import { CategoryValidation } from './category.validation';

const router = Router();

// ---- Public -------------------------------------------------------------
router.get('/', validateRequest(CategoryValidation.listCategorySchema), CategoryController.list);
router.get('/:id', validateRequest(CategoryValidation.categoryIdSchema), CategoryController.getById);

// ---- Admin only ---------------------------------------------------------
router.post(
  '/',
  auth('ADMIN'),
  validateRequest(CategoryValidation.createCategorySchema),
  CategoryController.create,
);

router.patch(
  '/:id',
  auth('ADMIN'),
  validateRequest(CategoryValidation.updateCategorySchema),
  CategoryController.update,
);

router.delete(
  '/:id',
  auth('ADMIN'),
  validateRequest(CategoryValidation.categoryIdSchema),
  CategoryController.remove,
);

export const CategoryRoutes = router;
