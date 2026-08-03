import { buildMeta, calculatePagination, pick } from '../../src/shared/pagination';

describe('calculatePagination', () => {
  const sortable = ['createdAt', 'price', 'name'];

  it('applies sensible defaults', () => {
    expect(calculatePagination({}, sortable)).toEqual({
      page: 1,
      limit: 10,
      skip: 0,
      sortBy: 'createdAt',
      sortOrder: 'desc',
    });
  });

  it('computes skip from page and limit', () => {
    expect(calculatePagination({ page: 3, limit: 25 }, sortable).skip).toBe(50);
  });

  it('clamps the limit to 100 and the page to 1', () => {
    expect(calculatePagination({ limit: 5000 }, sortable).limit).toBe(100);
    expect(calculatePagination({ page: -4 }, sortable).page).toBe(1);
    expect(calculatePagination({ limit: 0 }, sortable).limit).toBe(10);
  });

  it('rejects a sort field that is not whitelisted', () => {
    // Sorting by an arbitrary column would make Prisma throw at runtime.
    expect(calculatePagination({ sortBy: 'password' }, sortable).sortBy).toBe('createdAt');
    expect(calculatePagination({ sortBy: 'price' }, sortable).sortBy).toBe('price');
  });

  it('only accepts asc or desc', () => {
    expect(calculatePagination({ sortOrder: 'asc' }, sortable).sortOrder).toBe('asc');
    expect(
      calculatePagination({ sortOrder: 'sideways' as 'asc' }, sortable).sortOrder,
    ).toBe('desc');
  });
});

describe('buildMeta', () => {
  it('derives the page count', () => {
    expect(buildMeta(2, 10, 42)).toEqual({ page: 2, limit: 10, total: 42, totalPages: 5 });
  });

  it('reports zero pages for an empty result set', () => {
    expect(buildMeta(1, 10, 0).totalPages).toBe(0);
  });
});

describe('pick', () => {
  it('keeps only the requested keys and drops undefined values', () => {
    const query = { page: '2', searchTerm: 'leak', city: undefined, role: 'ADMIN' };
    expect(pick(query, ['page', 'searchTerm', 'city'])).toEqual({
      page: '2',
      searchTerm: 'leak',
    });
  });
});
