import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/core';

import type { Product } from '../api/index.js';
import { RecentlyViewed } from './RecentlyViewed.js';

const { request, session } = vi.hoisted(() => ({
  request: vi.fn(),
  session: { auth: null as { user: { id: string } | null; authenticatedRequest: unknown } | null },
}));
vi.mock('@/features/account', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/account')>()),
  useOptionalAuth: () => session.auth,
}));

const product = (slug: string): Product => ({
  id: `id-${slug}`,
  name: `Áo ${slug}`,
  slug,
  description: null,
  price: '299000',
  listPrice: null,
  imageUrl: null,
  brandName: 'Mộc',
  categoryName: 'Áo thun',
  categorySlug: 'ao-thun',
  hoverImageUrl: null,
  colorSwatches: [],
  colorCount: 0,
});
const signIn = (id = 'u1') => {
  session.auth = { user: { id }, authenticatedRequest: request };
};
/**
 * Tra loi theo phuong thuc: POST la ghi luot xem, DELETE la xoa lich su, GET la danh sach. DELETE
 * khong khai bao thi tu choi, de bai khong mong xoa ma lai xoa se do.
 */
const serve = (
  list: () => Product[] | Promise<Product[]>,
  record: () => Promise<void> = async () => {},
  clear: () => Promise<void> = () => Promise.reject(new Error('DELETE khong mong doi')),
) =>
  request.mockImplementation((_path: string, options?: { method?: string }) => {
    if (options?.method === 'POST') return record();
    if (options?.method === 'DELETE') return clear();
    return Promise.resolve(list());
  });
const calls = () =>
  request.mock.calls.map(([path, options]) => {
    const { method = 'GET', body } = (options ?? {}) as { method?: string; body?: unknown };
    return body === undefined ? `${method} ${path}` : `${method} ${path} ${JSON.stringify(body)}`;
  });
const names = () => screen.queryAllByRole('heading', { level: 3 }).map((node) => node.textContent);

function renderSection(slug: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = (current: string) => (
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <RecentlyViewed slug={current} />
      </MemoryRouter>
    </QueryClientProvider>
  );
  const view = render(tree(slug));
  return {
    container: view.container,
    rerender: (next: string) => view.rerender(tree(next)),
    /** Het vong su kien hien tai va khong con query nao dang tai. */
    settled: async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
      await waitFor(() => expect(client.isFetching()).toBe(0));
    },
  };
}

describe('RecentlyViewed (UC-03.4)', () => {
  beforeAll(() => {
    // jsdom chua co showModal: stub toi thieu cho ConfirmDialog, khong chung minh top layer.
    HTMLDialogElement.prototype.showModal = function () {
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close = function () {
      if (!this.open) return;
      this.removeAttribute('open');
      this.dispatchEvent(new Event('close'));
    };
  });
  beforeEach(() => {
    request.mockReset();
    session.auth = null;
  });

  it('UC-03.4/AC8 ghi lượt xem trước rồi tải danh sách một lần; bỏ sản phẩm đang mở, tối đa 4 thẻ', async () => {
    signIn();
    let finishRecord = () => {};
    const recording = new Promise<void>((resolve) => {
      finishRecord = resolve;
    });
    serve(
      () => ['dang-mo', 'a', 'b', 'c', 'd'].map(product),
      () => recording,
    );

    const { settled } = renderSection('dang-mo');

    // Ghi chua xong thi chua tai danh sach: khong co lan tai thua chay song song voi lan ghi.
    await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
    await settled();
    expect(calls()).toEqual(['POST /recently-viewed {"slug":"dang-mo"}']);
    finishRecord();

    await screen.findByRole('heading', { name: 'ĐÃ XEM GẦN ĐÂY' });
    expect(calls()).toEqual([
      'POST /recently-viewed {"slug":"dang-mo"}',
      'GET /recently-viewed?limit=5',
    ]);
    expect(names()).toEqual(['Áo a', 'Áo b', 'Áo c', 'Áo d']);
    expect(screen.queryByRole('link', { name: /XEM TẤT CẢ/ })).toBeNull();
  });

  it('UC-03.4/AC8 danh sách không chứa sản phẩm đang mở vẫn chỉ hiện 4 thẻ', async () => {
    signIn();
    serve(() => ['a', 'b', 'c', 'd', 'e'].map(product));

    renderSection('dang-mo');

    await screen.findByRole('heading', { name: 'ĐÃ XEM GẦN ĐÂY' });
    expect(names()).toEqual(['Áo a', 'Áo b', 'Áo c', 'Áo d']);
  });

  it('UC-03.4/AC9 khách vãng lai hoặc ngoài AuthProvider: không gọi API, không hiện mục', async () => {
    const { container, rerender } = renderSection('dang-mo');
    expect(container).toBeEmptyDOMElement();

    session.auth = { user: null, authenticatedRequest: request };
    rerender('dang-mo');

    expect(container).toBeEmptyDOMElement();
    expect(request).not.toHaveBeenCalled();
  });

  it('UC-03.4/AC9 ghi lượt xem lỗi: không báo lỗi, vẫn hiện danh sách cũ', async () => {
    signIn();
    serve(
      () => ['a', 'b'].map(product),
      () => Promise.reject(new TypeError('Failed to fetch')),
    );

    renderSection('dang-mo');

    await screen.findByRole('heading', { name: 'ĐÃ XEM GẦN ĐÂY' });
    expect(names()).toEqual(['Áo a', 'Áo b']);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('UC-03.4/AC9 danh sách lỗi hoặc chỉ có sản phẩm đang mở: không hiện mục', async () => {
    signIn();
    serve(() =>
      Promise.reject(
        new ApiError({
          statusCode: 401,
          code: 'UNAUTHORIZED',
          message: 'Chua dang nhap',
          path: '/api/recently-viewed',
          timestamp: '2026-11-21T00:00:00.000Z',
        }),
      ),
    );
    const failed = renderSection('dang-mo');
    await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
    await failed.settled();
    expect(screen.queryByRole('heading')).toBeNull();

    request.mockReset();
    serve(() => [product('chi-co-mot')]);
    const alone = renderSection('chi-co-mot');
    await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
    await alone.settled();
    expect(screen.queryByRole('heading')).toBeNull();
  });

  it('UC-03.4/AC10 sang sản phẩm khác: ghi lượt xem mới, tải lại, sản phẩm vừa rời lên đầu', async () => {
    signIn();
    // May chu gia: ghi thi dua slug len dau, doc thi tra dung thu tu do.
    const viewed = ['a'];
    request.mockImplementation((_path: string, options?: { body?: { slug: string } }) => {
      const slug = options?.body?.slug;
      if (!slug) return Promise.resolve(viewed.map(product));
      viewed.splice(0, viewed.length, slug, ...viewed.filter((item) => item !== slug));
      return Promise.resolve();
    });

    const { rerender, settled } = renderSection('dau-tien');
    await screen.findByRole('heading', { name: 'Áo a' });
    expect(names()).toEqual(['Áo a']);

    rerender('thu-hai');

    await screen.findByRole('heading', { name: 'Áo dau-tien' });
    await settled();
    expect(names()).toEqual(['Áo dau-tien', 'Áo a']);
    expect(calls()).toEqual([
      'POST /recently-viewed {"slug":"dau-tien"}',
      'GET /recently-viewed?limit=5',
      'POST /recently-viewed {"slug":"thu-hai"}',
      'GET /recently-viewed?limit=5',
    ]);
  });

  const openClearDialog = async () => {
    await screen.findByRole('heading', { name: 'ĐÃ XEM GẦN ĐÂY' });
    fireEvent.click(screen.getByRole('button', { name: 'XÓA LỊCH SỬ' }));
    return screen.findByRole('dialog', { name: 'Xóa lịch sử xem?' });
  };

  it('UC-03.4/AC12 xóa lịch sử: hỏi xác nhận, gọi DELETE một lần, mục ẩn đi', async () => {
    signIn();
    let cleared = false;
    serve(
      () => (cleared ? [] : ['a', 'b'].map(product)),
      async () => {},
      async () => {
        cleared = true;
      },
    );
    const { container, settled } = renderSection('dang-mo');

    const dialog = await openClearDialog();
    expect(calls()).not.toContain('DELETE /recently-viewed');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xóa lịch sử' }));

    await waitFor(() => expect(container).toBeEmptyDOMElement());
    await settled();
    // Tai lai sau khi xoa: mot lan tai cu dang do khong dem hang da xoa ve.
    expect(calls()).toEqual([
      'POST /recently-viewed {"slug":"dang-mo"}',
      'GET /recently-viewed?limit=5',
      'DELETE /recently-viewed',
      'GET /recently-viewed?limit=5',
    ]);
  });

  it('UC-03.4/AC12 bấm Hủy trong hộp xác nhận: không gọi DELETE, danh sách giữ nguyên', async () => {
    signIn();
    serve(() => ['a', 'b'].map(product));
    renderSection('dang-mo');

    const dialog = await openClearDialog();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Hủy' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(names()).toEqual(['Áo a', 'Áo b']);
    expect(calls()).not.toContain('DELETE /recently-viewed');
  });

  it('UC-03.4/AC12 xóa lỗi: đóng hộp, giữ danh sách, báo lỗi', async () => {
    signIn();
    serve(
      () => ['a', 'b'].map(product),
      async () => {},
      () => Promise.reject(new TypeError('Failed to fetch')),
    );
    renderSection('dang-mo');

    const dialog = await openClearDialog();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xóa lịch sử' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Không xóa được lịch sử xem. Vui lòng thử lại.',
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(names()).toEqual(['Áo a', 'Áo b']);
  });
});
