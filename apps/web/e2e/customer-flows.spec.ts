import { expect, test } from '@playwright/test';

import { fixture, login } from './fixture.js';

/**
 * E2E-10 (BUG-091 / HT-01): bo sung do phu E2E cac luong khach hang va chan quyen quan tri
 * (Negative RBAC, tim kiem & loc san pham, gop gio khach vang lai khi dang nhap, huy don COD).
 */

test('UC-02.1/AC1 Negative RBAC: khách chưa đăng nhập bị chuyển về /login; tài khoản CUSTOMER bị chặn ở /admin và API trả 401/403', async ({
  browser,
}) => {
  const fx = fixture();

  // 1. Khach chua dang nhap vao /admin -> chuyen ve /login; goi API admin -> 401.
  const anonContext = await browser.newContext();
  try {
    const anonPage = await anonContext.newPage();
    await anonPage.goto('/admin');
    await expect(anonPage).toHaveURL(/\/login/u);

    const anonApi = await anonContext.request.get('/api/admin/users');
    expect(anonApi.status()).toBe(401);
  } finally {
    await anonContext.close();
  }

  // 2. Tai khoan CUSTOMER vao /admin va /admin/users -> thay man hinh khong du quyen; API tra 403.
  const customerContext = await browser.newContext();
  try {
    const customerPage = await customerContext.newPage();
    await login(customerPage, fx.customer);

    await customerPage.goto('/admin');
    await expect(
      customerPage.getByRole('heading', { name: 'Không đủ quyền truy cập' }),
    ).toBeVisible();
    await expect(customerPage.getByRole('link', { name: 'Về cửa hàng' })).toBeVisible();

    await customerPage.goto('/admin/users');
    await expect(
      customerPage.getByRole('heading', { name: 'Không đủ quyền truy cập' }),
    ).toBeVisible();

    // Kiem chung lop bao ve may chu (RequireRoles): token cua CUSTOMER goi /api/admin/users phai tra 403.
    const loginRes = await customerContext.request.post('/api/auth/login', {
      data: { email: fx.customer.email, password: fx.customer.password },
    });
    expect(loginRes.ok()).toBe(true);
    const { accessToken } = (await loginRes.json()) as { accessToken: string };
    const forbiddenRes = await customerContext.request.get('/api/admin/users', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    expect(forbiddenRes.status()).toBe(403);
  } finally {
    await customerContext.close();
  }
});

test('UC-03.2/AC1 UC-03.3/AC1 tìm kiếm sản phẩm theo từ khóa và mở trang chi tiết từ kết quả', async ({
  page,
}) => {
  const fx = fixture();

  await page.goto('/tim-kiem');
  const searchInput = page.getByLabel('Tìm sản phẩm');
  await searchInput.fill('áo thun');
  await page.getByRole('button', { name: 'Tìm', exact: true }).click();

  await expect(page).toHaveURL(/\/tim-kiem\?.*q=/u);
  await expect(page.getByRole('heading', { level: 1, name: /Kết quả cho/u })).toBeVisible();

  const productLink = page.locator(`a[href^="/san-pham/${fx.product.slug}"]`).first();
  await expect(productLink).toBeVisible();
  await productLink.click();
  await expect(page).toHaveURL(new RegExp(`/san-pham/${fx.product.slug}`, 'u'));
});

test('UC-01.2/AC5 UC-05.1/AC5 UC-07.4/AC1 khách thêm giỏ vãng lai, đăng nhập gộp giỏ, đặt COD và hủy đơn', async ({
  browser,
}) => {
  const fx = fixture();
  const { slug, color, size } = fx.product;
  const productUrl = `/san-pham/${slug}?color=${color}&size=${size}`;

  const context = await browser.newContext();
  const page = await context.newPage();

  try {
    // 1. Khach vang lai them san pham vao gio.
    await page.goto(productUrl);
    await page.getByRole('button', { name: 'Thêm vào giỏ' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Đã thêm vào giỏ.' })).toBeVisible();
    const guestTokenBefore = await page.evaluate(() => localStorage.getItem('guestToken'));
    expect(guestTokenBefore).toBeTruthy();

    // 2. Dang nhap tai khoan khach -> AuthProvider tu dong gop gio vang lai va xoa guestToken.
    await login(page, fx.customer);
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('guestToken')), { timeout: 10_000 })
      .toBeNull();

    // 3. Kiem tra mon da gop co trong gio tai khoan va dat don COD.
    await page.goto('/gio-hang');
    await expect(page.locator(`a[href^="/san-pham/${slug}"]`).first()).toBeVisible();
    await page.getByRole('button', { name: 'Tiến hành đặt hàng' }).click();
    await expect(page).toHaveURL(/\/thanh-toan$/u);

    await page.getByRole('radio', { name: 'COD — thanh toán khi nhận hàng' }).check();
    await page.getByRole('button', { name: 'Xác nhận đặt hàng (COD)' }).click();
    await expect(page).toHaveURL(/\/don-hang\/[0-9a-f-]{36}$/u);
    await expect(
      page.getByRole('heading', { name: 'Chờ xử lý · thanh toán khi nhận hàng' }),
    ).toBeVisible();

    // 4. Khach tu huy don COD dang cho xac nhan -> trang thai chuyen sang Da huy / het han.
    await page.getByRole('button', { name: 'Hủy đơn', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Hủy đơn', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Đã hủy / hết hạn' })).toBeVisible();
  } finally {
    // Don sach gio cua fx.customer neu con mon sot lai sau huy don de khong anh huong bai E2E sau.
    if (!page.isClosed()) {
      await page.goto('/gio-hang').catch(() => {});
      await page
        .getByText('Đang tải giỏ hàng…')
        .waitFor({ state: 'hidden', timeout: 5_000 })
        .catch(() => {});
      const removeButtons = page.getByRole('button', { name: /Bỏ .* khỏi giỏ/u });
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const count = await removeButtons.count().catch(() => 0);
        if (count === 0) break;
        await removeButtons.first().click();
        await expect(removeButtons).toHaveCount(count - 1);
      }
    }
    await context.close();
  }
});
