import ApiError from '../../errors/ApiError';
import type { Prisma } from '../../generated/prisma/client';
import { httpStatus } from '../../shared/httpStatus';
import { buildMeta, calculatePagination, type PaginationOptions } from '../../shared/pagination';
import { prisma } from '../../shared/prisma';

const SORTABLE = ['name', 'createdAt', 'updatedAt'];

/** "Air Conditioning" -> "air-conditioning" */
const slugify = (value: string): string =>
  value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

interface CategoryFilters {
  searchTerm?: string;
  isActive?: boolean;
}

const create = async (payload: {
  name: string;
  description?: string;
  icon?: string;
  isActive?: boolean;
}) => {
  const slug = slugify(payload.name);

  const duplicate = await prisma.category.findFirst({
    where: { OR: [{ name: payload.name }, { slug }] },
  });
  if (duplicate) {
    throw new ApiError(httpStatus.CONFLICT, 'A category with this name already exists', [
      { path: 'name', message: 'Category name must be unique' },
    ]);
  }

  return prisma.category.create({ data: { ...payload, slug } });
};

const list = async (filters: CategoryFilters, options: PaginationOptions) => {
  const { page, limit, skip, sortBy, sortOrder } = calculatePagination(options, SORTABLE, 'name');

  const where: Prisma.CategoryWhereInput = {
    ...(filters.isActive !== undefined ? { isActive: filters.isActive } : {}),
    ...(filters.searchTerm
      ? {
          OR: [
            { name: { contains: filters.searchTerm, mode: 'insensitive' } },
            { description: { contains: filters.searchTerm, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  const [data, total] = await Promise.all([
    prisma.category.findMany({
      where,
      skip,
      take: limit,
      orderBy: { [sortBy]: sortOrder },
      include: { _count: { select: { services: true } } },
    }),
    prisma.category.count({ where }),
  ]);

  return { data, meta: buildMeta(page, limit, total) };
};

const getById = async (id: string) => {
  const category = await prisma.category.findUnique({
    where: { id },
    include: { _count: { select: { services: true, bookings: true } } },
  });

  if (!category) throw new ApiError(httpStatus.NOT_FOUND, 'Category not found');
  return category;
};

const update = async (
  id: string,
  payload: { name?: string; description?: string; icon?: string; isActive?: boolean },
) => {
  await getById(id);

  const data: Prisma.CategoryUpdateInput = { ...payload };
  if (payload.name) {
    const slug = slugify(payload.name);
    const duplicate = await prisma.category.findFirst({
      where: { OR: [{ name: payload.name }, { slug }], NOT: { id } },
    });
    if (duplicate) {
      throw new ApiError(httpStatus.CONFLICT, 'A category with this name already exists', [
        { path: 'name', message: 'Category name must be unique' },
      ]);
    }
    data.slug = slug;
  }

  return prisma.category.update({ where: { id }, data });
};

const remove = async (id: string) => {
  const category = await prisma.category.findUnique({
    where: { id },
    include: { _count: { select: { services: true, bookings: true } } },
  });
  if (!category) throw new ApiError(httpStatus.NOT_FOUND, 'Category not found');

  // Categories referenced by live data are deactivated, never hard-deleted,
  // so historical bookings keep their context.
  if (category._count.services > 0 || category._count.bookings > 0) {
    return prisma.category.update({ where: { id }, data: { isActive: false } });
  }

  return prisma.category.delete({ where: { id } });
};

export const CategoryService = { create, list, getById, update, remove, slugify };
