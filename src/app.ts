import compression from 'compression';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Application, type Request, type Response } from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import swaggerUi from 'swagger-ui-express';
import { config } from './config';
import { openApiDocument } from './docs/openapi';
import globalErrorHandler from './middlewares/globalErrorHandler';
import notFound from './middlewares/notFound';
import { apiLimiter } from './middlewares/rateLimiter';
import routes from './routes';
import { httpStatus } from './shared/httpStatus';

const app: Application = express();

// Correct client IPs behind Vercel/Render/nginx, which the rate limiter needs.
app.set('trust proxy', 1);

app.use(helmet());
app.use(
  cors({
    origin: config.cors.origins.includes('*') ? true : config.cors.origins,
    credentials: true,
  }),
);
app.use(compression());
app.use(cookieParser());

if (!config.isTest) {
  app.use(morgan(config.isProduction ? 'combined' : 'dev'));
}

/**
 * Stripe signs the exact bytes it sent, so this route must see the raw body.
 * It is registered before the JSON parser for that reason.
 */
app.use(
  `${config.apiPrefix}/payments/webhook/stripe`,
  express.raw({ type: 'application/json' }),
);

app.use(express.json({ limit: '1mb' }));
// SSLCommerz posts its callbacks as application/x-www-form-urlencoded.
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

app.use(config.apiPrefix, apiLimiter);

// ---- Meta endpoints -----------------------------------------------------
app.get('/', (_req: Request, res: Response) => {
  res.status(httpStatus.OK).json({
    success: true,
    statusCode: httpStatus.OK,
    message: 'FixItNow API is running',
    data: {
      name: 'FixItNow - Home Service Platform API',
      version: '1.0.0',
      environment: config.env,
      documentation: `${config.apiPrefix}/docs`,
      health: '/health',
    },
  });
});

app.get('/health', (_req: Request, res: Response) => {
  res.status(httpStatus.OK).json({
    success: true,
    statusCode: httpStatus.OK,
    message: 'Healthy',
    data: { uptime: process.uptime(), timestamp: new Date().toISOString() },
  });
});

// ---- API documentation --------------------------------------------------
app.get(`${config.apiPrefix}/docs.json`, (_req: Request, res: Response) => {
  res.status(httpStatus.OK).json(openApiDocument);
});

app.use(
  `${config.apiPrefix}/docs`,
  swaggerUi.serve,
  swaggerUi.setup(openApiDocument, {
    customSiteTitle: 'FixItNow API Documentation',
    swaggerOptions: { persistAuthorization: true, docExpansion: 'none' },
  }),
);

// ---- Application routes -------------------------------------------------
app.use(config.apiPrefix, routes);

// ---- Fallbacks ----------------------------------------------------------
app.use(notFound);
app.use(globalErrorHandler);

export default app;
