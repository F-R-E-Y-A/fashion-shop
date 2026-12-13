import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { emptyCatalogParams } from '../lib/catalog-params.js';
import { facets } from '../test-support/catalog-fixtures.js';
import { activeFilters } from './active-filters.js';
import { AttributeFilterGroups } from './AttributeFilterGroups.js';

const withAttrs = {
  ...facets,
  materials: [
    { value: 'cotton', label: 'Cotton', count: 6 },
    { value: 'nylon', label: 'Nylon', count: 0 },
  ],
  occasions: [{ value: 'cong-so', label: 'Công sở', count: 3 }],
};

describe('AttributeFilterGroups (UC-03.2/AC13)', () => {
  it('khong co du lieu thuoc tinh thi khong ve gi', () => {
    const { container } = render(
      <AttributeFilterGroups facets={facets} params={emptyCatalogParams} onToggle={vi.fn()} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('ve nhom co du lieu, an lua chon dem 0 tru khi dang chon, bam goi onToggle', () => {
    const onToggle = vi.fn();
    render(
      <AttributeFilterGroups
        facets={withAttrs}
        params={{ ...emptyCatalogParams, occasions: ['cong-so'] }}
        onToggle={onToggle}
      />,
    );
    expect(screen.getByRole('heading', { name: 'Chất liệu' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Phom dáng' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Nylon/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Công sở/ })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: /Cotton/ }));
    expect(onToggle).toHaveBeenCalledWith('material', 'cotton');
  });

  it('chip bo loc dang bat dung nhan tu facet va go duoc', () => {
    const params = { ...emptyCatalogParams, materials: ['cotton'], fits: ['slim'] };
    const chips = activeFilters(params, withAttrs);
    expect(chips.map((c) => c.label)).toEqual(['Chất liệu cotton', 'Phom slim']);
    expect(chips[0].next.materials).toEqual([]);
  });
});
