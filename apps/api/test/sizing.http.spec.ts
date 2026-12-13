import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { seedSizing, syncReferenceCharts } from '../prisma/seed/sizing.seed.js';
import { syncSizeCharts } from '../scripts/sync-size-charts.js';
import { grantAdminRole } from '../src/modules/auth/grant-admin-role.js';
import { authFlows } from './helpers/auth-flow.js';
import { createTestApp, type TestApp } from './helpers/create-test-app.js';
import { resetDatabase } from './helpers/db.js';

const teeSlug = 'ao-thun-co-tron-basic';
const profile = '/api/users/me/body-profile';
const charts = '/api/admin/size-charts';
const measurements = { heightCm: 165, weightKg: 60 };
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

describe('Sizing HTTP', () => {
  let t: TestApp;
  let flows: ReturnType<typeof authFlows>;

  beforeAll(async () => {
    t = await createTestApp();
    flows = authFlows(t);
  });
  beforeEach(async () => {
    await resetDatabase(t.prisma);
    await t.resetRateLimits();
    await seedSizing(t.prisma);
  });
  afterAll(async () => {
    await t?.close();
  });

  const product = () => t.prisma.product.findUniqueOrThrow({ where: { slug: teeSlug } });
  const detail = (slug = teeSlug) => t.http.get(`/api/products/${slug}`);
  const recommend = (body: object) => t.http.post('/api/size-recommendations').send(body);

  it('UC-03.5/AC1 và AC3 dùng mặc định danh mục, lấy đúng cỡ đang bán và giữ lượt gán sau khi seed lại', async () => {
    const initial = await product();
    expect(initial.sizeChartId).toBeNull();
    const basic = (await detail().expect(200)).body.sizeChart;
    expect(basic.name).toBe('Áo thun nam regular');
    expect(basic.sizes.map(({ code }: { code: string }) => code)).toEqual(['S', 'M', 'L']);
    expect(basic.measurements).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'WEIGHT', unit: 'kg', kind: 'BODY' }),
        expect.objectContaining({ code: 'GARMENT_CHEST', unit: 'cm', kind: 'GARMENT' }),
      ]),
    );
    expect((await detail('ao-polo-cotton-pique').expect(200)).body.sizeChart.name).toContain(
      'polo',
    );
    await t.prisma.sizeChart.update({
      where: { id: basic.id },
      data: { name: 'Tên do admin sửa' },
    });
    const counts = await Promise.all([t.prisma.sizeChart.count(), t.prisma.sizeChartEntry.count()]);
    await seedSizing(t.prisma);
    expect(
      await Promise.all([t.prisma.sizeChart.count(), t.prisma.sizeChartEntry.count()]),
    ).toEqual(counts);
    expect((await detail().expect(200)).body.sizeChart.name).toBe('Tên do admin sửa');
  });

  it('UC-03.5/AC2, AC4 và AC5 khách có thể tìm cỡ theo màu và nhận lý do khi bảng thiếu', async () => {
    const { id } = await product();
    const result = await recommend({ productId: id, colorCode: 'den', measurements }).expect(200);
    expect(result.body).toMatchObject({ sizeCode: 'M', alternateSizeCode: null, inStock: null });
    expect(result.body.explanation).toContain('165 cm, 60 kg');
    const variants = await t.prisma.productVariant.findMany({
      where: { productId: id, color: { code: 'den' } },
      select: { id: true, size: { select: { code: true } } },
    });
    await t.prisma.inventory.createMany({
      data: variants.map((variant) => ({
        productVariantId: variant.id,
        quantityOnHand: variant.size.code === 'L' ? 2 : 0,
      })),
    });
    expect(
      (await recommend({ productId: id, colorCode: 'den', measurements }).expect(200)).body,
    ).toMatchObject({ sizeCode: 'M', inStock: false, alternateSizeCode: 'L' });
    await recommend({ productId: id, measurements: [{ ...measurements }] }).expect(400);
    await recommend({ productId: id, measurements: { heightCm: 165 } }).expect(400);
    await recommend({ productId: id, measurements, useProfile: true }).expect(400);
    await recommend({ productId: randomUUID(), measurements }).expect(404);
    await t.prisma.sizeChart.updateMany({ data: { isActive: false } });
    expect((await detail().expect(200)).body.sizeChart).toBeNull();
    expect((await recommend({ productId: id, measurements }).expect(200)).body.sizeCode).toBeNull();
  });

  it('UC-03.5/AC6 yêu cầu đồng ý, cô lập hồ sơ theo tài khoản và cho thu hồi', async () => {
    const a = await flows.activateAndLogin('a.sizing@example.test');
    const b = await flows.activateAndLogin('b.sizing@example.test');
    const { id: productId } = await product();
    await t.http.get(profile).expect(401);
    await recommend({ productId, useProfile: true }).expect(401);
    await recommend({ productId, useProfile: true }).set(auth(a.accessToken)).expect(400);
    await t.http.put(profile).set(auth(a.accessToken)).send(measurements).expect(400);
    await t.http
      .put(profile)
      .set(auth(a.accessToken))
      .send({ ...measurements, consent: false })
      .expect(400);
    const saved = await t.http
      .put(profile)
      .set(auth(a.accessToken))
      .send({ ...measurements, consent: true })
      .expect(200);
    expect(saved.headers['cache-control']).toBe('no-store');
    expect(saved.body.profile).toMatchObject({
      ...measurements,
      consentAt: expect.any(String),
      fitPreference: 'REGULAR',
    });
    expect(saved.body.profile).not.toHaveProperty('userId');
    expect((await t.http.get(profile).set(auth(b.accessToken)).expect(200)).body).toEqual({
      profile: null,
    });
    expect(
      (await recommend({ productId, useProfile: true }).set(auth(a.accessToken)).expect(200)).body
        .sizeCode,
    ).toBe('M');
    await t.http.delete(profile).set(auth(a.accessToken)).expect(204);
    expect((await t.http.get(profile).set(auth(a.accessToken)).expect(200)).body).toEqual({
      profile: null,
    });
  });

  it('UC-04.2/AC11–AC14 quản trị danh sách, kiểm khoảng và phiên bản, nhân bản và gán bảng', async () => {
    const adminEmail = 'admin.sizing@example.test';
    const customer = await flows.activateAndLogin(adminEmail);
    await t.http.get(charts).expect(401);
    await t.http.get(charts).set(auth(customer.accessToken)).expect(403);
    await grantAdminRole(t.prisma, adminEmail);
    const headers = auth((await flows.loginAgain(adminEmail)).accessToken);
    const list = (await t.http.get(charts).set(headers).expect(200)).body;
    expect(list.total).toBe(13);
    const sourceId = (await detail().expect(200)).body.sizeChart.id as string;
    const linked = (await t.http.get(`${charts}/${sourceId}/products`).set(headers).expect(200))
      .body;
    expect(linked.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: (await product()).id, inherited: true }),
      ]),
    );
    const duplicate = (
      await t.http.post(`${charts}/${sourceId}/duplicate`).set(headers).expect(201)
    ).body;
    expect(duplicate).toMatchObject({ categoryId: null, isActive: false, version: 1 });
    expect(duplicate.id).not.toBe(sourceId);
    const updateUrl = `${charts}/${duplicate.id}`;
    const write = {
      name: 'Bảng riêng cho áo thun',
      fit: 'REGULAR',
      isActive: true,
      version: 1,
      entries: duplicate.entries,
    };
    const badCell = { ...duplicate.entries[0], minValue: 100, maxValue: 50 };
    await t.http
      .put(updateUrl)
      .set(headers)
      .send({ ...write, entries: [badCell] })
      .expect(400);
    const { id: productId } = await product();
    const assignment = `/api/admin/products/${productId}/size-chart`;
    await t.http.put(assignment).set(headers).send({ sizeChartId: duplicate.id }).expect(400);
    const saved = (await t.http.put(updateUrl).set(headers).send(write).expect(200)).body;
    expect(saved.version).toBe(2);
    await t.http.put(updateUrl).set(headers).send(write).expect(409);
    await t.http.put(assignment).set(headers).send({ sizeChartId: duplicate.id }).expect(204);
    expect((await detail().expect(200)).body.sizeChart.id).toBe(duplicate.id);
    expect((await t.http.get(`${updateUrl}/products`).set(headers).expect(200)).body.items).toEqual(
      [expect.objectContaining({ id: productId, inherited: false })],
    );
    await t.http.put(assignment).set(headers).send({ sizeChartId: null }).expect(204);
    await seedSizing(t.prisma);
    expect(await product()).toMatchObject({ sizeChartId: null, sizeChartManagedByAdmin: true });
    expect((await detail().expect(200)).body.sizeChart.id).toBe(sourceId);
  });

  it('UC-03.5/AC1 và AC3 bù số đo cho cỡ mới bán ở bảng mẫu chưa sửa, giữ bảng admin đã sửa (ADR-222)', async () => {
    const chartNamed = (name: string) =>
      t.prisma.sizeChart.findFirstOrThrow({ where: { name }, include: { entries: true } });
    const tee = await chartNamed('Áo thun nam regular');
    const shirt = await chartNamed('Áo sơ mi regular');
    await t.prisma.sizeChart.update({ where: { id: shirt.id }, data: { version: 2 } });
    await t.prisma.size.createMany({
      data: [
        { code: '2XL', sortOrder: 60 },
        { code: '3XL', sortOrder: 70 },
        { code: '4XL', sortOrder: 80 },
      ],
    });

    const dryRun = await syncSizeCharts(t.prisma, false);
    expect(dryRun).toMatchObject({ mode: 'dry-run', extended: { 'Áo thun nam regular': 15 } });
    expect(dryRun.keptAdminEdited).toContain('Áo sơ mi regular');
    expect(await t.prisma.sizeChartEntry.count({ where: { sizeChartId: tee.id } })).toBe(
      tee.entries.length,
    );

    const applied = await syncSizeCharts(t.prisma, true);
    expect(applied).toMatchObject({ mode: 'apply', extended: dryRun.extended });
    const after = await chartNamed('Áo thun nam regular');
    expect(after.entries).toHaveLength(tee.entries.length + 15);
    expect(after.entries).toEqual(expect.arrayContaining(tee.entries));
    expect(after.version).toBe(1);
    expect((await chartNamed('Áo sơ mi regular')).entries).toHaveLength(shirt.entries.length);
    expect(await syncReferenceCharts(t.prisma)).toMatchObject({ created: [], extended: {} });

    // Quan nu ban theo so eo nhan bang theo so eo thay cho mac dinh quan nam cua danh muc.
    const office = (await detail('quan-tay-cong-so').expect(200)).body.sizeChart;
    expect(office.name).toBe('Quần dài nữ theo số eo');
    expect(office.sizes.map(({ code }: { code: string }) => code)).toEqual([
      '29',
      '30',
      '31',
      '32',
    ]);
  });
});
