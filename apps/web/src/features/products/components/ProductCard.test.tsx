import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';

import { ProductCard } from './ProductCard.js';

const baseProduct = {
  id: 'p-1',
  name: 'Áo thun cotton basic',
  slug: 'ao-thun-cotton-basic',
  description: null,
  price: '199000',
  listPrice: null,
  hasPriceRange: false,
  imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/freya/p1.webp',
  hoverImageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/freya/p1-hover.webp',
  categoryName: 'Áo',
  categorySlug: 'ao',
  brandName: null,
  colorSwatches: [],
  colorCount: 0,
  stockStatus: 'IN_STOCK' as const,
};

describe('ProductCard', () => {
  it('tai ngay anh chinh cho the uu tien (LCP) va lazy cho cac the sau', () => {
    const { container, rerender } = render(
      <MemoryRouter>
        <ul>
          <ProductCard product={baseProduct} imageLoading="high" />
        </ul>
      </MemoryRouter>,
    );

    const highImg = screen.getByAltText('Áo thun cotton basic');
    expect(highImg).toHaveAttribute('loading', 'eager');
    expect(highImg).toHaveAttribute('fetchpriority', 'high');
    // Anh hover chua duoc mount truoc khi nguoi dung re chuot/focus.
    expect(container.querySelectorAll('img')).toHaveLength(1);

    rerender(
      <MemoryRouter>
        <ul>
          <ProductCard product={baseProduct} imageLoading="lazy" />
        </ul>
      </MemoryRouter>,
    );

    const lazyImg = screen.getByAltText('Áo thun cotton basic');
    expect(lazyImg).toHaveAttribute('loading', 'lazy');
    expect(lazyImg).not.toHaveAttribute('fetchpriority');
  });

  it('chi mount anh hover khi re chuot vao the', () => {
    const { container } = render(
      <MemoryRouter>
        <ul>
          <ProductCard product={baseProduct} />
        </ul>
      </MemoryRouter>,
    );

    expect(container.querySelectorAll('img')).toHaveLength(1);
    const card = container.querySelector('li');
    expect(card).not.toBeNull();
    fireEvent.mouseEnter(card!);
    expect(container.querySelectorAll('img')).toHaveLength(2);
  });
});
