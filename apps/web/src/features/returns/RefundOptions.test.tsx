import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { RefundOptions } from './RefundOptions.js';

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock('@/features/account', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/account')>()),
  useAuth: () => ({ user: { id: 'buyer' }, authenticatedRequest: request }),
}));

it('UC-14.3/AC17 khách chọn voucher khi kênh ngân hàng tắt và xem mã hoàn khi mở lại', async () => {
  const path = '/orders/o1/returns/refund-options';
  let issued = false;
  request.mockImplementation(async (url: string, options) => {
    if (options.method === 'POST') {
      expect(url).toBe(path + '/p1');
      expect(options.body).toEqual({ channel: 'VOUCHER' });
      issued = true;
    }
    return {
      banks: [],
      items: [
        {
          paymentId: 'p1',
          amount: issued ? '0' : '123000.00',
          instruction: issued
            ? {
                id: 'r1',
                channel: 'VOUCHER',
                status: 'SUCCEEDED',
                accountLast4: null,
                voucherCode: 'HT-TEST',
              }
            : null,
        },
      ],
    };
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <RefundOptions orderId="o1" />
    </QueryClientProvider>,
  );
  expect(request).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Kênh nhận hoàn và voucher'));
  expect(await screen.findByRole('combobox')).toHaveValue('VOUCHER');
  expect(screen.queryByRole('option', { name: 'Chuyển khoản' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Xác nhận kênh nhận' }));
  await waitFor(() => expect(screen.getByText('HT-TEST')).toBeInTheDocument());
});
