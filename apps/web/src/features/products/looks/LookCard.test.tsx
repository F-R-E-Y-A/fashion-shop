import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';

import type { Look } from '../api/index.js';
import { product } from '../test-support/catalog-fixtures.js';
import { look, lookItem } from '../test-support/home-fixtures.js';
import { LookCard } from './LookCard.js';

function renderCard(data: Look, currentProductId?: string) {
  return render(
    <MemoryRouter>
      <LookCard look={data} currentProductId={currentProductId} />
    </MemoryRouter>,
  );
}

/** Intl vi-VN dung khoang trang khong ngat truoc ky hieu tien; so sanh theo chu so. */
const digits = (text: string | null | undefined) => (text ?? '').replace(/\D/g, '');

describe('LookCard (ADR-217)', () => {
  it('tit mono, dong dip · doi tuong, tong gia ca bo; note null thi khong hien gi them', () => {
    const { container } = renderCard(look());
    const card = screen.getByRole('article', { name: 'Công sở · Nữ 01' });
    expect(within(card).getByRole('heading', { level: 3 })).toHaveTextContent('Công sở · Nữ 01');
    expect(within(card).getByText('Công sở · Nữ')).toBeInTheDocument();
    const sum = within(card).getByText('Cả bộ 2 món').closest('p');
    expect(digits(sum?.querySelector('b')?.textContent)).toBe('498000');
    // Bo do luat ghep khong co loi gioi thieu: khong co doan nao ngoai tit, dong meta va tong.
    expect(container.querySelectorAll('p')).toHaveLength(2);
  });

  it('mon het hang mo di, co chu an "het hang" va khong tinh vao tong', () => {
    const data = look({
      items: [
        look().items[0]!,
        lookItem({
          available: false,
          product: product({ id: 'quan-het', name: 'Quần hết', slug: 'quan-het', price: '300000' }),
        }),
      ],
    });
    renderCard(data);
    const out = screen.getByRole('link', { name: /Quần hết, hết hàng/ });
    expect(out.closest('li')?.className).toMatch(/out/);
    expect(
      screen.getByRole('link', { name: /Sơ mi nữ nơ hoa/ }).closest('li')?.className,
    ).not.toMatch(/out/);
    const sum = screen.getByText('1/2 món còn hàng').closest('p');
    expect(digits(sum?.querySelector('b')?.textContent)).toBe('229000');
  });

  it('ca bo het hang thi khong hien tong tien', () => {
    renderCard(look({ items: look().items.map((item) => ({ ...item, available: false })) }));
    expect(screen.getByText('Các món trong bộ đang hết hàng')).toBeInTheDocument();
    expect(screen.queryByText(/Cả bộ/)).not.toBeInTheDocument();
  });

  it('lien ket toi trang mon giu mau goi y (?color=), mon khong co mau goi y thi khong them', () => {
    const data = look();
    renderCard({
      ...data,
      items: [{ ...data.items[0]!, colorCode: 'be nhat' }, data.items[1]!],
    });
    expect(screen.getByRole('link', { name: /Sơ mi nữ nơ hoa/ })).toHaveAttribute(
      'href',
      '/san-pham/so-mi-nu-no-hoa?color=be%20nhat',
    );
    expect(screen.getByRole('link', { name: /Jeans nữ ống suông/ })).toHaveAttribute(
      'href',
      '/san-pham/jeans-nu-ong-suong',
    );
    expect(screen.getByText('No.229')).toBeInTheDocument();
  });

  it('mon dang xem danh dau "Dang xem" va khong phai lien ket; co gia tu thi tong la "Tu ..."', () => {
    const data = look();
    renderCard(
      {
        ...data,
        note: 'Phối cho buổi họp đầu tuần.',
        items: [
          data.items[0]!,
          { ...data.items[1]!, product: { ...data.items[1]!.product, hasPriceRange: true } },
        ],
      },
      'ao-1',
    );
    const current = screen.getByText('Đang xem').closest('[aria-current]');
    expect(current).toHaveTextContent('Sơ mi nữ nơ hoa');
    expect(screen.queryByRole('link', { name: /Sơ mi nữ nơ hoa/ })).not.toBeInTheDocument();
    expect(screen.queryByText('No.037')).not.toBeInTheDocument();
    expect(screen.getByText('Phối cho buổi họp đầu tuần.')).toBeInTheDocument();
    expect(screen.getByText('Cả bộ 2 món').nextElementSibling).toHaveTextContent(/^Từ /);
  });
});
