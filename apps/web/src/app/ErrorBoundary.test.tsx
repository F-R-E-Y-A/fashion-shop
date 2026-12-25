import { readFileSync } from 'node:fs';
import path from 'node:path';

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ErrorBoundary } from './ErrorBoundary.js';

function Crasher({ error }: { error: Error | null }) {
  if (error) throw error;
  return <p>Nội dung hiển thị bình thường</p>;
}

describe('ErrorBoundary', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('ẩn thông báo lỗi JS thô, hiển thị giao diện thân thiện và có nút Tải lại trang + Về trang chủ', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});

    render(
      <ErrorBoundary>
        <Crasher
          error={new Error('TypeError: Cannot read properties of undefined (reading foo)')}
        />
      </ErrorBoundary>,
    );

    expect(
      screen.getByRole('heading', { level: 1, name: 'Trang tạm thời không hiển thị được' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText(/Cannot read properties/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tải lại trang' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Về trang chủ' })).toHaveAttribute('href', '/');

    const css = readFileSync(path.resolve(process.cwd(), 'src/styles.css'), 'utf8');
    expect(css).toMatch(/\.page-state-actions button\b/);
    expect(css).toMatch(
      /\.page-state-actions \.button-secondary\s*\{[^}]*background\s*:\s*transparent/s,
    );
  });

  it('nhận diện lỗi tải chunk sau deploy và hiển thị thông báo cập nhật phiên bản mới', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});

    render(
      <ErrorBoundary>
        <Crasher
          error={
            new TypeError(
              'Failed to fetch dynamically imported module: https://freya.example/assets/HomePage-abc.js',
            )
          }
        />
      </ErrorBoundary>,
    );

    expect(screen.getByText('Phiên bản mới vừa được cập nhật')).toBeInTheDocument();
    expect(screen.queryByText(/dynamically imported module/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tải lại trang' })).toBeInTheDocument();
  });

  it('bấm Thử lại xóa trạng thái lỗi và hiển thị lại nội dung khi lỗi đã hết', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const { rerender } = render(
      <ErrorBoundary>
        <Crasher error={new Error('Boom internal secret')} />
      </ErrorBoundary>,
    );
    expect(screen.getByRole('alert')).toBeInTheDocument();

    rerender(
      <ErrorBoundary>
        <Crasher error={null} />
      </ErrorBoundary>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(screen.getByText('Nội dung hiển thị bình thường')).toBeInTheDocument();
  });
});
