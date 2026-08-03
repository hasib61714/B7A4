/**
 * Vercel serverless entry point.
 *
 * Vercel invokes the exported handler per request, so this file must NOT call
 * `app.listen()` - that is `src/server.ts`, which is used for long-running
 * hosts (local development, Render, Docker).
 *
 * `vercel.json` routes every path here, so Express still sees the original URL
 * (`/api/auth/login`, `/health`, ...) and its own router handles the rest.
 */
import app from '../src/app';

export default app;
