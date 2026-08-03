import { Router } from 'express';
import validateRequest from '../../middlewares/validateRequest';
import { ServiceController } from './service.controller';
import { ServiceValidation } from './service.validation';

const router = Router();

// Public catalogue - browsing never requires a token.
router.get('/', validateRequest(ServiceValidation.listServiceSchema), ServiceController.list);
router.get('/:id', validateRequest(ServiceValidation.serviceIdSchema), ServiceController.getById);

export const ServiceRoutes = router;
