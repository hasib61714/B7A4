/**
 * Jest sets NODE_ENV=test before this file loads, which puts the app in test
 * mode: request logging and rate limiting are disabled.
 *
 * The database connection is owned by the suites that actually use it (see
 * `tests/integration`), because a shared `afterAll` here would close the pool
 * before those suites finished their own cleanup.
 */
jest.setTimeout(30_000);

export {};
