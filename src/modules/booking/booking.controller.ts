import type { Request, Response } from 'express';
import catchAsync from '../../shared/catchAsync';
import { httpStatus } from '../../shared/httpStatus';
import { pick } from '../../shared/pagination';
import sendResponse from '../../shared/sendResponse';
import { PaymentService } from '../payment/payment.service';
import { BookingService } from './booking.service';

const create = catchAsync(async (req: Request, res: Response) => {
  const result = await BookingService.create(req.user!.userId, req.body);

  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    message: 'Booking created successfully. Waiting for the technician to accept.',
    data: result,
  });
});

const list = catchAsync(async (req: Request, res: Response) => {
  const filters = pick(req.query, ['status', 'categoryId', 'from', 'to', 'searchTerm']);
  const options = pick(req.query, ['page', 'limit', 'sortBy', 'sortOrder']);
  const result = await BookingService.list(req.user!, filters, options);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    message: 'Bookings retrieved successfully',
    meta: result.meta,
    data: result.data,
  });
});

const getById = catchAsync(async (req: Request, res: Response) => {
  const result = await BookingService.getById(req.user!, req.params.id);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    message: 'Booking retrieved successfully',
    data: result,
  });
});

const cancel = catchAsync(async (req: Request, res: Response) => {
  const { booking, hasSettledPayment } = await BookingService.cancel(
    req.user!.userId,
    req.params.id,
    req.body?.cancelReason,
  );

  // Money already collected is returned through the original gateway.
  const refund = hasSettledPayment ? await PaymentService.refundForBooking(booking.id) : null;

  sendResponse(res, {
    statusCode: httpStatus.OK,
    message: refund
      ? 'Booking cancelled. A refund has been issued for the settled payment.'
      : 'Booking cancelled successfully',
    data: { booking, refund },
  });
});

const updateStatus = catchAsync(async (req: Request, res: Response) => {
  const result = await BookingService.updateStatusByTechnician(
    req.user!.userId,
    req.params.id,
    req.body.status,
    req.body.declineReason,
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    message: `Booking ${result.status.toLowerCase().replace('_', ' ')} successfully`,
    data: result,
  });
});

export const BookingController = { create, list, getById, cancel, updateStatus };
