import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AdminCatalogDetail } from './admin-catalog.api.js';
import type { AdminLook, CreateLookPayload, UpdateLookPayload } from './admin-looks.api.js';
import { backend, mountCatalog, product, type Recorded, reply } from './catalog-test-support.js';

// Khong co use case cho bo phoi: ten bai kiem thu neo vao ADR-217 (API bo phoi quan tri).

function catalogProduct(id: string, name: string, colors: { code: string; name: string }[]) {
  return {
    ...structuredClone(product),
    id,
    name,
    slug: name.toLowerCase().replace(/\s+/g, '-'),
    isActive: true,
    styleNumber: 7,
    imageUrl: `https://cdn.test/${id}.jpg`,
    category: { id: 'c1', name: 'Áo', slug: 'ao', isActive: true },
    variants: colors.map((color, index) => ({
      ...structuredClone(product.variants[0]!),
      id: `${id}-v${index}`,
      sku: `${id}-${color.code}`,
      color: { ...color, hex: null },
      isActive: true,
    })),
  } as AdminCatalogDetail;
}

const SO_MI = catalogProduct('p-so-mi', 'Sơ mi lụa', [
  { code: 'trang', name: 'Trắng' },
  { code: 'xanh', name: 'Xanh nhạt' },
]);
const QUAN = catalogProduct('p-quan', 'Quần âu', [{ code: 'den', name: 'Đen' }]);
const GIAY = catalogProduct('p-giay', 'Giày lười', [{ code: 'nau', name: 'Nâu' }]);

function lookItem(p: AdminCatalogDetail, sortOrder: number, colorCode: string | null = null) {
  return {
    productId: p.id,
    productSlug: p.slug,
    productName: p.name,
    styleNumber: 7,
    imageUrl: p.imageUrl,
    colorCode,
    sortOrder,
    productVisible: true,
  };
}

function sampleLook(overrides: Partial<AdminLook> = {}): AdminLook {
  return {
    id: 'look-1',
    slug: 'cong-so-nu-01',
    title: 'Công sở · Nữ 01',
    note: null,
    audience: 'nu',
    occasion: { code: 'CONG_SO', name: 'Công sở' },
    coverImageUrl: null,
    sortOrder: 0,
    isActive: true,
    source: 'RULE',
    publiclyVisible: true,
    items: [lookItem(SO_MI, 0, 'trang'), lookItem(QUAN, 1)],
    createdAt: '2026-12-10T01:00:00.000Z',
    updatedAt: '2026-12-10T01:00:00.000Z',
    ...overrides,
  };
}

/** Gia lap nhom `/api/admin/looks` va tim san pham; ghi lai moi than gui len. */
function looksBackend(initial: AdminLook[]) {
  const api = backend();
  api.state.products = [SO_MI, QUAN, GIAY];
  const looks = initial.map((look) => structuredClone(look));
  const sent: Recorded[] = [];
  let mutationReply: ((r: Recorded) => Response | undefined) | undefined;
  api.state.override = (r) => {
    const url = new URL(r.path, 'http://x.test');
    if (url.pathname === '/api/admin/products' && r.method === 'GET' && url.searchParams.get('q')) {
      const q = url.searchParams.get('q')!.toLowerCase();
      const items = api.state.products.filter((p) => p.name.toLowerCase().includes(q));
      return reply({ items, total: items.length, page: 1, pageSize: 8, totalPages: 1 });
    }
    if (!url.pathname.startsWith('/api/admin/looks')) return undefined;
    if (r.method !== 'GET') {
      sent.push(r);
      const custom = mutationReply?.(r);
      if (custom) return custom;
    }
    if (url.pathname === '/api/admin/looks' && r.method === 'GET') {
      const status = url.searchParams.get('status');
      const items = looks.filter((look) =>
        status === 'active' ? look.isActive : status === 'inactive' ? !look.isActive : true,
      );
      return reply({ items, total: items.length, page: 1, pageSize: 60, totalPages: 1 });
    }
    if (url.pathname === '/api/admin/looks' && r.method === 'POST') {
      const body = r.body as CreateLookPayload;
      const created = sampleLook({
        id: 'look-new',
        slug: body.slug ?? 'thu-qa',
        title: body.title,
        source: 'ADMIN',
        audience: body.audience,
        occasion: body.occasionCode ? { code: body.occasionCode, name: 'Công sở' } : null,
        items: body.items.map((item, index) =>
          lookItem(
            api.state.products.find((p) => p.id === item.productId)!,
            index,
            item.colorCode ?? null,
          ),
        ),
        updatedAt: '2026-12-12T01:00:00.000Z',
      });
      looks.push(created);
      return reply(created, 201);
    }
    const id = decodeURIComponent(url.pathname.split('/').pop() ?? '');
    const look = looks.find((candidate) => candidate.id === id);
    if (!look) return reply({ statusCode: 404, code: 'LOOK_NOT_FOUND', message: 'x' }, 404);
    if (r.method === 'GET') return reply(look);
    if (r.method === 'PATCH') {
      const body = r.body as UpdateLookPayload;
      if (body.title !== undefined) look.title = body.title;
      if (body.isActive !== undefined) look.isActive = body.isActive;
      if (body.items) {
        look.items = body.items.map((item, index) =>
          lookItem(
            api.state.products.find((p) => p.id === item.productId)!,
            index,
            item.colorCode ?? null,
          ),
        );
      }
      look.source = 'ADMIN';
      look.updatedAt = `2026-12-12T0${sent.length}:00:00.000Z`;
      return reply(look);
    }
    if (r.method === 'DELETE') {
      look.isActive = false;
      look.publiclyVisible = false;
      look.source = 'ADMIN';
      look.updatedAt = '2026-12-12T09:00:00.000Z';
      return reply(look);
    }
    return undefined;
  };
  return {
    api,
    looks,
    sent,
    replyMutation: (fn: (r: Recorded) => Response | undefined) => {
      mutationReply = fn;
    },
  };
}

describe('ADR-217 quản trị bộ phối', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    // jsdom chua co showModal: mo/dong <dialog> cua ConfirmDialog bang thuoc tinh open.
    HTMLDialogElement.prototype.showModal = function () {
      this.open = true;
    };
    HTMLDialogElement.prototype.close = function () {
      this.open = false;
    };
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('danh sách hiện nguồn, đối tượng, dịp, số món và lọc theo đối tượng/dịp trên client', async () => {
    const user = userEvent.setup();
    looksBackend([
      sampleLook(),
      sampleLook({
        id: 'look-2',
        slug: 'the-thao-nam-01',
        title: 'Thể thao · Nam 01',
        audience: 'nam',
        occasion: { code: 'THE_THAO', name: 'Thể thao' },
        source: 'ADMIN',
        sortOrder: 1,
        items: [lookItem(QUAN, 0), lookItem(GIAY, 1), lookItem(SO_MI, 2)],
      }),
    ]);
    mountCatalog('/admin/looks');

    const table = await screen.findByRole('table');
    expect(screen.getByText('2 bộ phối')).toBeInTheDocument();
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2);
    expect(within(rows[0]!).getByText('Tự động')).toBeInTheDocument();
    expect(within(rows[0]!).getByText('Nữ')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('Quản trị')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('Thể thao')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('3 món')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Đối tượng'), 'nam');
    await waitFor(() => expect(within(table).getAllByRole('row')).toHaveLength(2));
    expect(within(table).getByText('Thể thao · Nam 01')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Đối tượng'), '');
    await user.selectOptions(screen.getByLabelText('Dịp mặc'), 'CONG_SO');
    await waitFor(() => expect(within(table).getAllByRole('row')).toHaveLength(2));
    expect(within(table).getByText('Công sở · Nữ 01')).toBeInTheDocument();
  });

  it('tạo bộ: thêm món theo thứ tự, chọn màu từ biến thể, không gửi slug khi để trống', async () => {
    const user = userEvent.setup();
    const { sent } = looksBackend([]);
    mountCatalog('/admin/looks/new');

    await user.type(await screen.findByLabelText('Tên bộ'), 'Thử QA quản trị');
    expect(screen.getByLabelText(/^Đường dẫn \(không bắt buộc\)/)).toHaveAttribute(
      'placeholder',
      'thu-qa-quan-tri',
    );
    await user.selectOptions(screen.getByLabelText('Đối tượng'), 'nu');
    await waitFor(() =>
      expect(screen.getByRole('option', { name: 'Công sở' })).toBeInTheDocument(),
    );
    await user.selectOptions(screen.getByLabelText('Dịp mặc'), 'CONG_SO');

    const search = screen.getByLabelText('Thêm món: tên sản phẩm hoặc SKU');
    await user.type(search, 'quần');
    await user.click(screen.getByRole('button', { name: 'Tìm' }));
    await user.click(await screen.findByRole('button', { name: 'Thêm Quần âu' }));
    await user.clear(search);
    await user.type(search, 'sơ mi');
    await user.click(screen.getByRole('button', { name: 'Tìm' }));
    await user.click(await screen.findByRole('button', { name: 'Thêm Sơ mi lụa' }));
    expect(screen.getByRole('button', { name: 'Sơ mi lụa đã có trong bộ' })).toBeDisabled();

    const color = screen.getByLabelText('Màu gợi ý', { selector: '#look-item-color-p-so-mi' });
    await waitFor(() =>
      expect(within(color).getByRole('option', { name: 'Xanh nhạt' })).toBeInTheDocument(),
    );
    await user.selectOptions(color, 'xanh');
    await user.click(screen.getByRole('button', { name: 'Đưa Sơ mi lụa lên trên' }));
    await user.click(screen.getByRole('button', { name: 'Tạo bộ phối' }));

    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]!.method).toBe('POST');
    expect(sent[0]!.body).toEqual({
      title: 'Thử QA quản trị',
      note: null,
      audience: 'nu',
      occasionCode: 'CONG_SO',
      coverImageUrl: null,
      isActive: true,
      items: [
        { productId: 'p-so-mi', colorCode: 'xanh' },
        { productId: 'p-quan', colorCode: null },
      ],
    });
    expect(await screen.findByText('Đã tạo bộ phối "Thử QA quản trị".')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Thử QA quản trị' })).toBeInTheDocument();
  });

  it('tạo bộ dưới 2 món bị chặn trên client, không gọi API', async () => {
    const user = userEvent.setup();
    const { sent } = looksBackend([]);
    mountCatalog('/admin/looks/new');

    await user.type(await screen.findByLabelText('Tên bộ'), 'Một món');
    await user.click(screen.getByRole('button', { name: 'Tạo bộ phối' }));
    expect(await screen.findByText(/Kiểm tra lại các ô/)).toBeInTheDocument();
    expect(sent).toHaveLength(0);
  });

  it('sửa bộ RULE: báo chuyển sang Quản trị, PATCH chỉ gửi trường đổi kèm expectedUpdatedAt', async () => {
    const user = userEvent.setup();
    const { sent } = looksBackend([sampleLook()]);
    mountCatalog('/admin/looks/look-1');

    expect(await screen.findByText(/chuyển bộ sang nguồn Quản trị/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Lưu thay đổi' })).toBeDisabled();

    const title = screen.getByLabelText('Tên bộ');
    await user.clear(title);
    await user.type(title, 'Công sở · Nữ 01 (sửa)');
    await user.click(screen.getByRole('button', { name: 'Đưa Quần âu lên trên' }));
    await user.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));

    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]!.method).toBe('PATCH');
    expect(sent[0]!.path).toBe('/api/admin/looks/look-1');
    expect(sent[0]!.body).toEqual({
      title: 'Công sở · Nữ 01 (sửa)',
      items: [
        { productId: 'p-quan', colorCode: null },
        { productId: 'p-so-mi', colorCode: 'trang' },
      ],
      expectedUpdatedAt: '2026-12-10T01:00:00.000Z',
    });
    expect(await screen.findByText('Đã lưu bộ phối.')).toBeInTheDocument();
    expect(screen.queryByText(/chuyển bộ sang nguồn Quản trị/)).not.toBeInTheDocument();
  });

  it('đổi màu và bỏ món gửi lại cả danh sách món; 409 báo xung đột và cho tải lại', async () => {
    const user = userEvent.setup();
    const { sent, replyMutation } = looksBackend([
      sampleLook({
        source: 'ADMIN',
        items: [lookItem(SO_MI, 0, 'trang'), lookItem(QUAN, 1), lookItem(GIAY, 2)],
      }),
    ]);
    replyMutation(() =>
      reply({ statusCode: 409, code: 'LOOK_CONFLICT', message: 'Bộ phối đã đổi.' }, 409),
    );
    mountCatalog('/admin/looks/look-1');

    const color = await screen.findByLabelText('Màu gợi ý', {
      selector: '#look-item-color-p-so-mi',
    });
    await waitFor(() =>
      expect(within(color).getByRole('option', { name: 'Xanh nhạt' })).toBeInTheDocument(),
    );
    await user.selectOptions(color, '');
    await user.click(screen.getByRole('button', { name: 'Bỏ Giày lười khỏi bộ' }));
    await user.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));

    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]!.body).toEqual({
      items: [
        { productId: 'p-so-mi', colorCode: null },
        { productId: 'p-quan', colorCode: null },
      ],
      expectedUpdatedAt: '2026-12-10T01:00:00.000Z',
    });
    expect(await screen.findByRole('button', { name: 'Tải lại bản mới nhất' })).toBeInTheDocument();
  });

  it('422 màu không thuộc sản phẩm hiện thông báo tiếng Việt, giữ bản nháp', async () => {
    const user = userEvent.setup();
    const { replyMutation } = looksBackend([sampleLook({ source: 'ADMIN' })]);
    replyMutation(() =>
      reply({ statusCode: 422, code: 'LOOK_COLOR_NOT_FOUND', message: 'color' }, 422),
    );
    mountCatalog('/admin/looks/look-1');

    const title = await screen.findByLabelText('Tên bộ');
    await user.type(title, ' B');
    await user.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));

    expect(
      await screen.findByText('Có màu gợi ý không còn thuộc món đã chọn. Chọn lại màu rồi lưu.'),
    ).toBeInTheDocument();
    expect(title).toHaveValue('Công sở · Nữ 01 B');
  });

  it('409 LOOK_SLUG_TAKEN khi tạo: báo ngay ở ô slug, giữ bản nháp', async () => {
    const user = userEvent.setup();
    const { sent, replyMutation } = looksBackend([]);
    replyMutation(() => reply({ statusCode: 409, code: 'LOOK_SLUG_TAKEN', message: 'slug' }, 409));
    mountCatalog('/admin/looks/new');

    await user.type(await screen.findByLabelText('Tên bộ'), 'Bộ trùng');
    await user.type(screen.getByLabelText(/^Đường dẫn \(không bắt buộc\)/), 'cong-so-nu-01');
    const search = screen.getByLabelText('Thêm món: tên sản phẩm hoặc SKU');
    await user.type(search, 'quần');
    await user.click(screen.getByRole('button', { name: 'Tìm' }));
    await user.click(await screen.findByRole('button', { name: 'Thêm Quần âu' }));
    await user.clear(search);
    await user.type(search, 'giày');
    await user.click(screen.getByRole('button', { name: 'Tìm' }));
    await user.click(await screen.findByRole('button', { name: 'Thêm Giày lười' }));
    await user.click(screen.getByRole('button', { name: 'Tạo bộ phối' }));

    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]!.body).toMatchObject({ slug: 'cong-so-nu-01' });
    expect(
      await screen.findAllByText('Đường dẫn này đã có bộ phối khác dùng. Hãy đặt tên khác.'),
    ).not.toHaveLength(0);
    expect(screen.getByLabelText(/^Đường dẫn \(không bắt buộc\)/)).toHaveValue('cong-so-nu-01');
  });

  it('Gỡ bộ từ danh sách: hộp xác nhận rồi gửi DELETE, hàng chuyển sang Đang tắt', async () => {
    const user = userEvent.setup();
    const { sent } = looksBackend([sampleLook()]);
    mountCatalog('/admin/looks');

    await user.click(await screen.findByRole('button', { name: 'Gỡ Công sở · Nữ 01' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/Gỡ bộ phối khỏi cửa hàng/)).toBeInTheDocument();
    expect(sent).toHaveLength(0);
    await user.click(within(dialog).getByRole('button', { name: 'Gỡ bộ phối' }));

    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]!.method).toBe('DELETE');
    expect(sent[0]!.path).toBe('/api/admin/looks/look-1');
    expect(
      await screen.findByText('Đã gỡ bộ "Công sở · Nữ 01" khỏi cửa hàng.'),
    ).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Bật Công sở · Nữ 01' })).toBeInTheDocument();
  });

  it('Bật lại bộ đang tắt gửi PATCH isActive kèm expectedUpdatedAt', async () => {
    const user = userEvent.setup();
    const { sent } = looksBackend([
      sampleLook({ isActive: false, publiclyVisible: false, source: 'ADMIN' }),
    ]);
    mountCatalog('/admin/looks');

    await user.click(await screen.findByRole('button', { name: 'Bật Công sở · Nữ 01' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Bật bộ phối' }));

    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]!.method).toBe('PATCH');
    expect(sent[0]!.body).toEqual({
      isActive: true,
      expectedUpdatedAt: '2026-12-10T01:00:00.000Z',
    });
  });
});
