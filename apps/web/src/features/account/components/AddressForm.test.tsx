import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/core';

import type { AdministrativeArea } from '../api/profile-address.api.js';
import { addressRejectionField, detailAddressError, phoneError } from './address-rules.js';
import { AddressForm } from './AddressForm.js';

const province: AdministrativeArea = {
  id: '11111111-1111-4111-8111-111111111111',
  code: '01',
  name: 'Tỉnh Kiểm Thử',
  level: 'PROVINCE',
  parentId: null,
};
const commune: AdministrativeArea = {
  id: '22222222-2222-4222-8222-222222222222',
  code: '01001',
  name: 'Xã Kiểm Thử',
  level: 'COMMUNE',
  parentId: province.id,
};

vi.mock('../api/profile-address.api.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/profile-address.api.js')>()),
  listAdministrativeAreas: vi.fn(async (parentId?: string) => (parentId ? [commune] : [province])),
}));

const rejected = (code: string, message: string) =>
  new ApiError({ statusCode: 422, code, message, path: '/api/users/me/addresses', timestamp: '' });

function renderForm(onSave = vi.fn().mockResolvedValue(undefined), rejection?: unknown) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AddressForm
        isSaving={false}
        onCancel={() => undefined}
        onSave={onSave}
        rejection={rejection}
      />
    </QueryClientProvider>,
  );
  return onSave;
}

/** Go khong dau vao o chon roi bam muc khop, nhu khach that. */
async function pickArea(user: UserEvent, label: string, typed: string, option: string) {
  const box = screen.getByRole('combobox', { name: label });
  await waitFor(() => expect(box).toBeEnabled());
  await user.type(box, typed);
  await user.click(await screen.findByRole('option', { name: option }));
}

async function fill(phone: string, detail: string) {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('Tên người nhận'), 'Nguyễn Văn An');
  await user.type(screen.getByLabelText('Số điện thoại'), phone);
  await pickArea(user, 'Tỉnh / thành phố', 'kiem thu', province.name);
  await pickArea(user, 'Xã / phường', 'xa kiem', commune.name);
  await user.type(screen.getByLabelText('Địa chỉ chi tiết'), detail);
  return user;
}

describe('ADR-239 luật ô địa chỉ', () => {
  it('số nhận hàng phải là di động 03, 05, 07, 08, 09; địa chỉ từ 5 ký tự và có chữ', () => {
    expect(phoneError('0901234567')).toBeNull();
    expect(phoneError('0351234567')).toBeNull();
    expect(phoneError('0212345678')).not.toBeNull();
    expect(phoneError('0412345678')).not.toBeNull();
    expect(detailAddressError('12 Lê Lợi')).toBeNull();
    expect(detailAddressError('12345')).not.toBeNull();
    expect(detailAddressError('12')).not.toBeNull();
  });

  it('chỉ ba mã từ chối của đơn vị vận chuyển được gắn vào ô', () => {
    expect(addressRejectionField(rejected('ADDRESS_PHONE_REJECTED', 'x'))).toBe('phone');
    expect(addressRejectionField(rejected('ADDRESS_AREA_REJECTED', 'x'))).toBe('area');
    expect(addressRejectionField(rejected('ADDRESS_DETAIL_REJECTED', 'x'))).toBe('detailAddress');
    expect(addressRejectionField(rejected('UNPROCESSABLE_ENTITY', 'x'))).toBeNull();
    expect(addressRejectionField(new Error('x'))).toBeNull();
  });
});

describe('ADR-239 AddressForm báo lỗi dưới đúng ô', () => {
  it('số cố định và địa chỉ toàn số bị chặn tại chỗ, mỗi lỗi nằm dưới ô của nó, không gửi', async () => {
    const onSave = renderForm();
    const user = await fill('0212345678', '12345');
    await user.click(screen.getByRole('button', { name: 'Lưu địa chỉ' }));

    const phone = screen.getByLabelText('Số điện thoại');
    expect(phone.getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(phone.getAttribute('aria-describedby')!)?.textContent).toContain(
      'số di động 10 số',
    );
    const detail = screen.getByLabelText('Địa chỉ chi tiết');
    expect(
      document.getElementById(detail.getAttribute('aria-describedby')!)?.textContent,
    ).toContain('số nhà, tên đường');
    expect(screen.getByLabelText('Tên người nhận').getAttribute('aria-invalid')).toBeNull();
    expect(onSave).not.toHaveBeenCalled();

    // Sửa ô nào thì lỗi ô đó biến mất.
    await user.clear(phone);
    await user.type(phone, '0901234567');
    expect(phone.getAttribute('aria-invalid')).toBeNull();
  });

  it('mở form từ lỗi trang thanh toán: lỗi đơn vị vận chuyển hiện sẵn dưới đúng ô; form tự kiểm, không dùng popup trình duyệt', async () => {
    renderForm(
      undefined,
      rejected('ADDRESS_PHONE_REJECTED', 'Đơn vị vận chuyển không nhận số điện thoại này.'),
    );
    const phone = await screen.findByLabelText(/Số điện thoại/);
    expect(phone).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent('không nhận số điện thoại này');
    expect(phone.closest('form')).toHaveAttribute('novalidate');
  });

  it('sửa địa chỉ chưa lưu (khách vãng lai): mọi ô điền sẵn, đổi số rồi gửi lại được ngay', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const draft = {
      recipientName: 'Nguyễn Văn An',
      phone: '0901234567',
      provinceId: province.id,
      administrativeAreaId: commune.id,
      detailAddress: '72 Lê Thánh Tôn',
      postalCode: null,
    };
    render(
      <QueryClientProvider client={new QueryClient()}>
        <AddressForm
          isSaving={false}
          allowDefault={false}
          draft={draft}
          rejection={rejected('ADDRESS_PHONE_REJECTED', 'Không nhận số này.')}
          onSave={onSave}
        />
      </QueryClientProvider>,
    );
    const user = userEvent.setup();
    await waitFor(() => expect(screen.getByLabelText('Xã / phường')).toHaveValue(commune.name));
    expect(screen.getByLabelText('Tỉnh / thành phố')).toHaveValue(province.name);
    expect(screen.getByLabelText('Tên người nhận')).toHaveValue(draft.recipientName);
    expect(screen.getByLabelText('Địa chỉ chi tiết')).toHaveValue(draft.detailAddress);
    const phone = screen.getByLabelText('Số điện thoại');
    expect(phone).toHaveAttribute('aria-invalid', 'true');
    await user.clear(phone);
    await user.type(phone, '0912345678');
    await user.click(screen.getByRole('button', { name: 'Lưu địa chỉ' }));
    const { provinceId, ...sent } = { ...draft, phone: '0912345678' };
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(sent, { ...sent, provinceId }));
  });

  it('đơn vị vận chuyển từ chối số: câu máy chủ hiện dưới ô số điện thoại', async () => {
    const message =
      'Đơn vị vận chuyển không nhận số điện thoại này. Nhập số di động 10 số của người nhận.';
    const onSave = renderForm(
      vi.fn().mockRejectedValue(rejected('ADDRESS_PHONE_REJECTED', message)),
    );
    const user = await fill('0901234567', '72 Lê Thánh Tôn');
    await user.click(screen.getByRole('button', { name: 'Lưu địa chỉ' }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    const phone = screen.getByLabelText('Số điện thoại');
    await waitFor(() => expect(phone.getAttribute('aria-invalid')).toBe('true'));
    expect(document.getElementById(phone.getAttribute('aria-describedby')!)?.textContent).toBe(
      message,
    );
  });

  it('nút lưu bấm được khi chưa chọn xã: báo đúng ô còn thiếu và đưa con trỏ về ô đầu tiên', async () => {
    const onSave = renderForm();
    const user = userEvent.setup();
    const save = screen.getByRole('button', { name: 'Lưu địa chỉ' });
    await waitFor(() => expect(save).toBeEnabled());
    await user.type(screen.getByLabelText('Tên người nhận'), 'Nguyễn Văn An');
    await user.type(screen.getByLabelText('Số điện thoại'), '0901234567');
    await user.click(save);
    expect(screen.getByText('Chọn tỉnh / thành phố và xã / phường giao hàng.')).toBeVisible();
    await waitFor(() => expect(screen.getByLabelText('Tỉnh / thành phố')).toHaveFocus());

    await pickArea(user, 'Tỉnh / thành phố', 'kiem thu', province.name);
    await waitFor(() => expect(screen.getByLabelText('Xã / phường')).toBeEnabled());
    await user.click(save);
    expect(screen.getByText('Chọn xã / phường giao hàng.')).toBeVisible();
    expect(onSave).not.toHaveBeenCalled();
  });
});
