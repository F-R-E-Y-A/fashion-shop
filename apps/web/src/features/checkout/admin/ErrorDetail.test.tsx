import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ApiError } from '@/core';

import { ErrorDetail } from './ErrorDetail.js';

const ghnRejected = (detail?: string) =>
  new ApiError({
    statusCode: 422,
    code: 'ADDRESS_PHONE_REJECTED',
    message:
      'GHN từ chối số điện thoại người nhận. Liên hệ khách lấy số di động đúng rồi tạo lại vận đơn.',
    ...(detail ? { detail } : {}),
    path: '/api/admin/orders/o1/shipment',
    timestamp: '2026-12-21T00:00:00.000Z',
  });

describe('ADR-239 ErrorDetail cho admin', () => {
  it('nguyên văn GHN nằm trong khối gập "Chi tiết kỹ thuật", không chen vào câu chính', () => {
    render(<ErrorDetail error={ghnRejected('PHONE_INVALID: Số điện thoại không hợp lệ')} />);
    expect(screen.getByText('Chi tiết kỹ thuật').closest('details')).not.toHaveAttribute('open');
    expect(screen.getByText('PHONE_INVALID: Số điện thoại không hợp lệ')).toBeInTheDocument();
  });

  it('lỗi không có detail hay không phải ApiError thì không vẽ gì', () => {
    const { container } = render(
      <>
        <ErrorDetail error={ghnRejected()} />
        <ErrorDetail error={new Error('mất mạng')} />
      </>,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
