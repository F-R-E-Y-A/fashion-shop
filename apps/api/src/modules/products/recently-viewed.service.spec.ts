import { NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import type { PrismaService } from '../../infra/prisma/prisma.service.js';
import type { InventoryService } from '../inventory/index.js';
import type { ProductsService } from './products.service.js';
import { RecentlyViewedService } from './recently-viewed.service.js';
import { storefrontProductInclude, storefrontProductWhere } from './storefront.js';

const product = (id: string, slug: string) => ({
  id,
  name: `San pham ${id}`,
  slug,
  description: null,
  category: { name: 'Ao', slug: 'ao' },
  brand: null,
  variants: [],
  priceFrom: { toString: () => '199000' },
  images: [{ url: `https://example.test/${slug}.jpg` }],
});

function makeService() {
  const prisma = {
    recentlyViewed: { findMany: vi.fn() },
    $executeRaw: vi.fn().mockResolvedValue(1),
  };
  const products = { storefrontProductId: vi.fn() };
  const inventory = {
    getStockStatuses: vi.fn(async () => new Map([['p-2', 'IN_STOCK' as const]])),
  };
  const service = new RecentlyViewedService(
    prisma as unknown as PrismaService,
    products as unknown as ProductsService,
    inventory as unknown as InventoryService,
  );
  return { service, prisma, products, inventory };
}

describe('UC-03.4 RecentlyViewedService', () => {
  it('UC-03.4/AC8 liet ke cua dung khach, chi san pham con hien thi, moi nhat truoc, kem ton kho', async () => {
    const { service, prisma, inventory } = makeService();
    prisma.recentlyViewed.findMany.mockResolvedValue([
      { product: product('p-2', 'ao-so-mi') },
      { product: product('p-1', 'ao-thun') },
    ]);

    const result = await service.list('u-1', 5);

    expect(prisma.recentlyViewed.findMany).toHaveBeenCalledWith({
      where: { userId: 'u-1', product: storefrontProductWhere() },
      orderBy: [{ viewedAt: 'desc' }, { id: 'desc' }],
      take: 5,
      select: { product: { include: storefrontProductInclude } },
    });
    expect(inventory.getStockStatuses).toHaveBeenCalledWith([
      { id: 'p-2', variantIds: [] },
      { id: 'p-1', variantIds: [] },
    ]);
    expect(result.map((item) => [item.slug, item.price, item.stockStatus])).toEqual([
      ['ao-so-mi', '199000', 'IN_STOCK'],
      ['ao-thun', '199000', 'UNKNOWN'],
    ]);
  });

  it('UC-03.4/AC10 ghi bang mot cau INSERT ... ON CONFLICT theo khach va san pham', async () => {
    const { service, prisma, products } = makeService();
    products.storefrontProductId.mockResolvedValue('p-1');

    await service.record('u-1', 'ao-thun');

    expect(products.storefrontProductId).toHaveBeenCalledWith('ao-thun');
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(1);
    const [sql, ...values] = prisma.$executeRaw.mock.calls[0] as [string[], ...unknown[]];
    expect(sql.join('?')).toContain('ON CONFLICT (user_id, product_id) DO UPDATE');
    expect(values).toEqual(['u-1', 'p-1']);
  });

  it('UC-03.4/AC9 san pham da an hoac khong ton tai: 404, khong ghi dong nao', async () => {
    const { service, prisma, products } = makeService();
    products.storefrontProductId.mockRejectedValue(new NotFoundException());

    await expect(service.record('u-1', 'da-an')).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.$executeRaw).not.toHaveBeenCalled();
  });
});
