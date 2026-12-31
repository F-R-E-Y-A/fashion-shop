import { expect, test } from '@playwright/test';

import { fixture, login } from './fixture.js';

test('UC-07.2/AC7 UC-07.1/AC18 đổi tổ hợp và cỡ làm gỡ voucher, COD chỉ đặt món còn chọn', async ({
  page,
}) => {
  const { cartCustomer, cartOffers } = fixture();
  await login(page, cartCustomer);
  for (const { slug, color, size } of [cartOffers.product, cartOffers.extra]) {
    await page.goto(`/san-pham/${slug}?color=${color}&size=${size}`);
    await page.getByRole('button', { name: 'Thêm vào giỏ' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Đã thêm vào giỏ.' })).toBeVisible();
  }

  await page.goto('/gio-hang');
  const first = page
    .getByRole('article')
    .filter({ has: page.getByRole('link', { name: 'Ao khoac du hai lop', exact: true }) });
  const extra = page.getByRole('checkbox', { name: 'Chọn Ao polo cotton pique' });
  await expect(page.getByText(`Đã áp mã ${cartOffers.code},`, { exact: false })).toBeVisible();
  await extra.click();
  await expect(extra).not.toBeChecked();
  await expect(page.getByText(`Đã gỡ mã ${cartOffers.code}.`, { exact: false })).toBeVisible();
  await extra.click();
  await expect(extra).toBeChecked();
  await expect(page.getByText(`Đã áp mã ${cartOffers.code},`, { exact: false })).toBeVisible();

  await first.getByRole('button', { name: /Phân loại/u }).click();
  const size = first.getByRole('button', { name: cartOffers.alternativeSize, exact: true });
  await expect(size).toHaveAccessibleDescription('Còn 4');
  await size.click();
  await first.getByRole('button', { name: 'Đổi món này', exact: true }).click();
  await expect(page.getByText(`Đã gỡ mã ${cartOffers.code}.`, { exact: false })).toBeVisible();
  await expect(page.getByText(`Đã áp mã ${cartOffers.code},`, { exact: false })).toHaveCount(0);
  await extra.click();
  await expect(extra).not.toBeChecked();

  const preview = page.waitForResponse(
    (res) => res.url().endsWith('/api/checkout/preview') && res.ok(),
  );
  await page.getByRole('button', { name: 'Tiến hành đặt hàng' }).click();
  expect(await (await preview).json()).toMatchObject({
    appliedDiscount: null,
    items: [expect.objectContaining({ variantId: cartOffers.alternativeId, quantity: 1 })],
  });
  await page.getByRole('radio', { name: 'COD — thanh toán khi nhận hàng' }).check();
  const order = page.waitForResponse(
    (res) => res.url().endsWith('/api/checkout/orders') && res.ok(),
  );
  await page.getByRole('button', { name: 'Xác nhận đặt hàng (COD)' }).click();
  expect(await (await order).json()).toMatchObject({
    discountAmount: '0.00',
    items: [expect.objectContaining({ variantId: cartOffers.alternativeId, quantity: 1 })],
  });
  await expect(page).toHaveURL(/\/don-hang\/[0-9a-f-]{36}$/u);
});
