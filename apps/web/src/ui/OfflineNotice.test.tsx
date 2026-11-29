import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { OfflineNotice } from './OfflineNotice.js';

afterEach(() => {
  vi.restoreAllMocks();
});

function setOnline(online: boolean) {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online);
  act(() => {
    window.dispatchEvent(new Event(online ? 'online' : 'offline'));
  });
}

describe('OfflineNotice: băng báo mất mạng (ADR-115)', () => {
  it('đang có mạng thì không hiện gì', () => {
    render(<OfflineNotice />);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('trình duyệt báo mất mạng thì hiện băng, có mạng lại thì tự ẩn', () => {
    render(<OfflineNotice />);
    setOnline(false);
    expect(screen.getByRole('status')).toHaveTextContent('Bạn đang mất kết nối mạng.');
    setOnline(true);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('mở trang khi đã mất mạng sẵn thì băng có ngay từ lần vẽ đầu', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    render(<OfflineNotice />);
    expect(screen.getByRole('status')).toBeInTheDocument();
  });
});
