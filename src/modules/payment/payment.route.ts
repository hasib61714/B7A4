import { Router } from 'express';
import auth from '../../middlewares/auth';
import validateRequest from '../../middlewares/validateRequest';
import { PaymentController } from './payment.controller';
import { PaymentValidation } from './payment.validation';

const router = Router();

// ---- Gateway callbacks (no JWT: authenticated by signature / server-to-server
// validation instead) --------------------------------------------------------
router.post('/webhook/stripe', PaymentController.stripeWebhook);
router.post('/sslcommerz/ipn', PaymentController.sslIpn);
router.post('/sslcommerz/success', PaymentController.sslSuccess);
router.get('/sslcommerz/success', PaymentController.sslSuccess);
router.post('/sslcommerz/fail', PaymentController.sslFail);
router.get('/sslcommerz/fail', PaymentController.sslFail);
router.post('/sslcommerz/cancel', PaymentController.sslCancel);
router.get('/sslcommerz/cancel', PaymentController.sslCancel);

// ---- Customer facing --------------------------------------------------------
router.post(
  '/create',
  auth('CUSTOMER'),
  validateRequest(PaymentValidation.createPaymentSchema),
  PaymentController.create,
);

router.post(
  '/confirm',
  auth('CUSTOMER', 'ADMIN'),
  validateRequest(PaymentValidation.confirmPaymentSchema),
  PaymentController.confirm,
);

router.get(
  '/',
  auth('CUSTOMER', 'TECHNICIAN', 'ADMIN'),
  validateRequest(PaymentValidation.listPaymentSchema),
  PaymentController.list,
);

router.get(
  '/:id',
  auth('CUSTOMER', 'TECHNICIAN', 'ADMIN'),
  validateRequest(PaymentValidation.paymentIdSchema),
  PaymentController.getById,
);

export const PaymentRoutes = router;
