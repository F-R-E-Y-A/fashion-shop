import { expect, test } from '@playwright/test';

import { emailsTo, fixture } from './fixture.js';

/**
 * E2E-11 (PH-11, Issue #249): mua khong can tai khoan tron ven qua giao dien. Khach chua dang nhap them
 * gio, dat COD bang email, thay trang don; o trinh duyet khac tra cuu lai bang ma don + email + OTP roi
 * tu huy. Luat tung buoc da co bai HTTP o apps/api/test/guest-checkout.http.spec.ts.
 */
test('E2E-11 UC-07.1/AC23 UC-07.3/AC12 UC-07.3/AC13 UC-07.4/AC9 khách không tài khoản đặt COD, tra cứu lại bằng OTP và tự hủy đơn', async ({
  browser,
}) => {
  const { slug, color, size } = fixture().product;
  const productUrl = `/san-pham/${slug}?color=${color}&size=${size}`;
  // Email va SDT rieng cho moi lan chay: khong dinh han muc OTP hay tran don COD cua lan truoc.
  const stamp = String(Date.now()).slice(-8);
  const email = `e2e-vang-lai-${stamp}@fixture.test`;
  const phone = `09${stamp}`;

  // 1. Khach vang lai them gio roi sang thanh toan, khong bi day ve trang dang nhap.
  const shopper = await (await browser.newContext()).newPage();
  await shopper.goto(productUrl);
  const stockStatus = shopper.getByRole('status').filter({ hasText: /^Còn \d+ sản phẩm$/u });
  const stock = Number((await stockStatus.textContent())?.match(/\d+/u)?.[0]);
  expect(stock).toBeGreaterThan(0);
  await shopper.getByRole('button', { name: 'Thêm vào giỏ' }).click();
  await expect(shopper.getByRole('status').filter({ hasText: 'Đã thêm vào giỏ.' })).toBeVisible();
  await shopper.goto('/gio-hang');
  await shopper.getByRole('button', { name: 'Tiến hành đặt hàng' }).click();
  await expect(shopper).toHaveURL(/\/thanh-toan$/u);

  // 2. So gia bi chan ngay o form, loi nam duoi o so dien thoai.
  await shopper.getByLabel('Email nhận xác nhận đơn').fill(email);
  await shopper.getByLabel('Tên người nhận').fill('Khách Vãng Lai');
  const phoneBox = shopper.getByRole('textbox', { name: 'Số điện thoại' });
  await phoneBox.fill('0000000000');
  // Go khong dau, chon muc khop trong danh sach.
  const province = shopper.getByRole('combobox', { name: 'Tỉnh / thành phố' });
  const commune = shopper.getByRole('combobox', { name: 'Xã / phường' });
  await province.fill('tinh e2e');
  await shopper.getByRole('option', { name: 'Tỉnh E2E', exact: true }).click();
  await commune.fill('e2e');
  await shopper.getByRole('option', { name: 'Phường E2E', exact: true }).click();
  await shopper.getByLabel('Địa chỉ chi tiết').fill('1 Đường Kiểm Thử');
  await shopper.getByRole('button', { name: 'Dùng địa chỉ này' }).click();
  await expect(phoneBox).toHaveAttribute('aria-invalid', 'true');
  await phoneBox.fill(phone);
  await shopper.getByRole('button', { name: 'Dùng địa chỉ này' }).click();
  await expect(shopper.getByTestId('guest-address')).toContainText('Phường E2E, Tỉnh E2E');

  // 3. Bam Sua: form mo lai con nguyen du lieu vua nhap.
  await shopper.getByRole('button', { name: 'Sửa', exact: true }).click();
  await expect(phoneBox).toHaveValue(phone);
  await expect(commune).toHaveValue('Phường E2E');
  await shopper.getByRole('button', { name: 'Dùng địa chỉ này' }).click();

  // 4. O dong y khong tick san va bat buoc.
  await shopper.getByRole('radio', { name: 'COD — thanh toán khi nhận hàng' }).check();
  const submit = shopper.getByRole('button', { name: 'Xác nhận đặt hàng (COD)' });
  const consent = shopper.getByRole('checkbox', { name: /Tôi đồng ý/u });
  await expect(consent).not.toBeChecked();
  await expect(submit).toBeDisabled();
  await consent.check();
  await submit.click();
  await expect(shopper).toHaveURL(/\/don-hang\/[0-9a-f-]{36}$/u);
  const orderPath = new URL(shopper.url()).pathname;
  await expect(
    shopper.getByRole('heading', { name: 'Chờ xử lý · thanh toán khi nhận hàng' }),
  ).toBeVisible();

  // 5. Email xac nhan dan toi tra cuu, khong mang ma truy cap.
  const token = await shopper.evaluate(
    () =>
      Object.values(sessionStorage)
        .join('\n')
        .match(/[\w-]{43}/u)?.[0],
  );
  expect(token).toBeTruthy();
  const confirmation = emailsTo(email).find(({ text }) => text.includes('/tra-cuu-don?don='));
  expect(confirmation).toBeDefined();
  expect(confirmation!.text).not.toContain(token!);
  const orderCode = confirmation!.text.match(/\/tra-cuu-don\?don=(FR[0-9A-Z]+)/u)![1]!;

  // 6. Trinh duyet khac khong co ma thi khong doc duoc don; tra cuu bang ma don + email + OTP.
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(orderPath);
  await expect(visitor.getByRole('link', { name: /tra cứu/iu }).first()).toBeVisible();
  await expect(visitor.getByText(orderCode)).toHaveCount(0);

  await visitor.goto(`/tra-cuu-don?don=${orderCode}`);
  await expect(visitor.getByLabel('Mã đơn')).toHaveValue(orderCode);
  await visitor.getByLabel('Email đặt hàng').fill(email);
  await visitor.getByRole('button', { name: 'Gửi mã xác minh' }).click();
  const otpBox = visitor.getByLabel('Mã xác minh', { exact: true });
  await expect(otpBox).toBeVisible();
  const otp = emailsTo(email)
    .find(({ subject }) => subject.includes('Mã xác minh tra cứu đơn'))
    ?.text.match(/: (\d{6})\b/u)?.[1];
  expect(otp).toBeTruthy();

  await otpBox.fill(otp === '000000' ? '111111' : '000000');
  await visitor.getByRole('button', { name: 'Xem đơn' }).click();
  await expect(visitor.getByRole('alert')).toContainText('Mã xác minh không đúng');
  await otpBox.fill(otp!);
  await visitor.getByRole('button', { name: 'Xem đơn' }).click();
  await expect(visitor).toHaveURL(new RegExp(`${orderPath}$`, 'u'));
  await expect(visitor.getByText(orderCode).first()).toBeVisible();

  // 7. Khach tu huy, hang ve kho.
  await visitor.getByRole('button', { name: 'Hủy đơn', exact: true }).click();
  await visitor.getByRole('dialog').getByRole('button', { name: 'Hủy đơn', exact: true }).click();
  await expect(visitor.getByRole('heading', { name: 'Đã hủy / hết hạn' })).toBeVisible();
  await visitor.goto(productUrl);
  await expect(
    visitor.getByRole('status').filter({ hasText: `Còn ${stock} sản phẩm` }),
  ).toBeVisible();
});
