import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { type LoadLibrary, MediaLibraryPicker } from './MediaLibraryPicker.js';

const image = (n: number) => ({
  key: `freya/products/a/${n}`,
  url: `https://cdn.test/${n}.jpg`,
  thumbnailUrl: `https://cdn.test/thumb/${n}.jpg`,
  width: 800,
  height: 800,
});

function setup(load: LoadLibrary, onPick = vi.fn()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MediaLibraryPicker
        load={load}
        queryKeyBase={['t']}
        selectedUrl="https://cdn.test/2.jpg"
        onPick={onPick}
        onClose={vi.fn()}
      />
    </QueryClientProvider>,
  );
  return onPick;
}

describe('MediaLibraryPicker: chon anh co san tren kho cho o CMS', () => {
  it('tai anh nho luoi, danh dau anh dang chon, bam anh tra URL phat', async () => {
    const load = vi.fn<LoadLibrary>().mockResolvedValue({
      items: [image(1), image(2)],
      nextCursor: null,
    });
    const onPick = setup(load);
    const first = await screen.findByRole('button', { name: 'Ảnh 1' });
    expect(first.querySelector('img')).toHaveAttribute('loading', 'lazy');
    expect(first.querySelector('img')).toHaveAttribute('src', 'https://cdn.test/thumb/1.jpg');
    expect(screen.getByRole('button', { name: 'Ảnh 2' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(first);
    expect(onPick).toHaveBeenCalledWith('https://cdn.test/1.jpg');
    expect(load).toHaveBeenCalledWith('product', null, expect.objectContaining({ fresh: false }));
  });

  it('xem them theo cursor; doi thu muc goi lai voi folder moi', async () => {
    const load = vi
      .fn<LoadLibrary>()
      .mockResolvedValueOnce({ items: [image(1)], nextCursor: 'c1' })
      .mockResolvedValueOnce({ items: [image(3)], nextCursor: null })
      .mockResolvedValueOnce({ items: [], nextCursor: null });
    setup(load);
    await userEvent.click(await screen.findByRole('button', { name: 'Xem thêm ảnh' }));
    expect(await screen.findByRole('button', { name: 'Ảnh 3' })).toBeInTheDocument();
    expect(load).toHaveBeenLastCalledWith('product', 'c1', expect.anything());
    await userEvent.click(screen.getByRole('tab', { name: 'Ảnh trang chủ' }));
    expect(await screen.findByText('Thư mục này chưa có ảnh nào.')).toBeInTheDocument();
    expect(load).toHaveBeenLastCalledWith('homepage', null, expect.anything());
  });

  it('bam Tai lai: goi lai voi fresh=true de bo cache may chu, lan sau tro ve fresh=false', async () => {
    const load = vi
      .fn<LoadLibrary>()
      .mockResolvedValueOnce({ items: [image(1)], nextCursor: null })
      .mockResolvedValueOnce({ items: [image(1), image(4)], nextCursor: null })
      .mockResolvedValueOnce({ items: [], nextCursor: null });
    setup(load);
    await screen.findByRole('button', { name: 'Ảnh 1' });
    await userEvent.click(screen.getByRole('button', { name: 'Tải lại' }));
    expect(await screen.findByRole('button', { name: 'Ảnh 4' })).toBeInTheDocument();
    expect(load).toHaveBeenNthCalledWith(
      2,
      'product',
      null,
      expect.objectContaining({ fresh: true }),
    );
    await userEvent.click(screen.getByRole('tab', { name: 'Ảnh trang chủ' }));
    expect(await screen.findByText('Thư mục này chưa có ảnh nào.')).toBeInTheDocument();
    expect(load).toHaveBeenNthCalledWith(
      3,
      'homepage',
      null,
      expect.objectContaining({ fresh: false }),
    );
  });

  it('kho loi: bao loi, khong chan dan URL', async () => {
    setup(vi.fn<LoadLibrary>().mockRejectedValue(new Error('503')));
    expect(await screen.findByRole('alert')).toHaveTextContent('Vẫn dán URL ảnh được');
  });
});
