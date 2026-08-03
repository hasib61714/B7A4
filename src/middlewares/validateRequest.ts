import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { ZodType } from 'zod';

/**
 * Validates `body`, `query`, `params` and `cookies` against a Zod schema and
 * replaces them with the parsed (coerced, stripped) values, so controllers
 * always receive data that matches the declared contract.
 */
export const validateRequest =
  (schema: ZodType): RequestHandler =>
  async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = (await schema.parseAsync({
        body: req.body,
        query: req.query,
        params: req.params,
        cookies: req.cookies,
      })) as {
        body?: unknown;
        query?: Record<string, unknown>;
        params?: Record<string, string>;
        cookies?: unknown;
      };

      if (parsed.body !== undefined) req.body = parsed.body;
      if (parsed.query !== undefined) {
        // Express 4 exposes `req.query` as a plain, writable property.
        Object.defineProperty(req, 'query', { value: parsed.query, writable: true });
      }
      if (parsed.params !== undefined) req.params = parsed.params as Request['params'];

      next();
    } catch (error) {
      next(error);
    }
  };

export default validateRequest;
