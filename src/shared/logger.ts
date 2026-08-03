/* eslint-disable no-console */
import { config } from '../config';

const timestamp = () => new Date().toISOString();

/**
 * Minimal structured logger. Silent during tests so the Jest output stays
 * readable; in production every line is a single JSON object for log shippers.
 */
const emit = (level: 'info' | 'warn' | 'error', message: string, meta?: unknown) => {
  if (config.isTest) return;

  if (config.isProduction) {
    const line = JSON.stringify({ level, time: timestamp(), message, ...(meta ? { meta } : {}) });
    console[level === 'info' ? 'log' : level](line);
    return;
  }

  const prefix = { info: 'ℹ', warn: '⚠', error: '✖' }[level];
  console[level === 'info' ? 'log' : level](`${prefix} [${timestamp()}] ${message}`, meta ?? '');
};

export const logger = {
  info: (message: string, meta?: unknown) => emit('info', message, meta),
  warn: (message: string, meta?: unknown) => emit('warn', message, meta),
  error: (message: string, meta?: unknown) => emit('error', message, meta),
};

export default logger;
