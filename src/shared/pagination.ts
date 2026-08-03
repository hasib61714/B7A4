export interface PaginationOptions {
  page?: number;
  limit?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

export interface CalculatedPagination {
  page: number;
  limit: number;
  skip: number;
  sortBy: string;
  sortOrder: 'asc' | 'desc';
}

const MAX_LIMIT = 100;

/**
 * Normalises user supplied paging/sorting input into safe Prisma arguments.
 * `allowedSortFields` prevents sorting by an arbitrary (or non-existent)
 * column, which Prisma would otherwise reject at runtime.
 */
export const calculatePagination = (
  options: PaginationOptions,
  allowedSortFields: string[] = ['createdAt'],
  defaultSortBy = 'createdAt',
): CalculatedPagination => {
  const page = Math.max(Number(options.page) || 1, 1);
  const limit = Math.min(Math.max(Number(options.limit) || 10, 1), MAX_LIMIT);
  const requestedSortBy = options.sortBy ?? defaultSortBy;
  const sortBy = allowedSortFields.includes(requestedSortBy) ? requestedSortBy : defaultSortBy;
  const sortOrder: 'asc' | 'desc' = options.sortOrder === 'asc' ? 'asc' : 'desc';

  return { page, limit, skip: (page - 1) * limit, sortBy, sortOrder };
};

export const buildMeta = (page: number, limit: number, total: number) => ({
  page,
  limit,
  total,
  totalPages: Math.ceil(total / limit) || 0,
});

/** Picks a whitelisted subset of keys from a query object. */
export const pick = <T extends Record<string, unknown>, K extends keyof T>(
  source: T,
  keys: K[],
): Partial<T> => {
  const result: Partial<T> = {};
  for (const key of keys) {
    if (source && Object.prototype.hasOwnProperty.call(source, key) && source[key] !== undefined) {
      result[key] = source[key];
    }
  }
  return result;
};
