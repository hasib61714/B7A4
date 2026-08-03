import type { RequestHandler } from 'express';
import { httpStatus } from '../shared/httpStatus';

/** Terminal 404 handler - keeps unknown routes on the standard error envelope. */
export const notFound: RequestHandler = (req, res) => {
  res.status(httpStatus.NOT_FOUND).json({
    success: false,
    statusCode: httpStatus.NOT_FOUND,
    message: `Route not found: ${req.method} ${req.originalUrl}`,
    errorDetails: [
      {
        path: req.originalUrl,
        message: 'The requested endpoint does not exist. See /api/docs for available routes.',
      },
    ],
  });
};

export default notFound;
