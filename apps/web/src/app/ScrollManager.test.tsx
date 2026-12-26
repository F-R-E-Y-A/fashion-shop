import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ScrollManager } from './ScrollManager.js';

function CatalogPage() {
  const navigate = useNavigate();
  return (
    <>
      <button onClick={() => navigate('/catalog?color=den', { replace: true })}>Chọn màu</button>
      <button onClick={() => navigate('/catalog?q=ao', { state: { scrollToTop: true } })}>
        Tìm mới
      </button>
      <button onClick={() => navigate('/product')}>Mở sản phẩm</button>
    </>
  );
}

function ProductPage() {
  const navigate = useNavigate();
  return <button onClick={() => navigate(-1)}>Quay lại</button>;
}

describe('ScrollManager', () => {
  afterEach(() => vi.restoreAllMocks());

  it('starts pushed routes at the top and restores the saved position on Back', () => {
    let scrollY = 0;
    Object.defineProperty(window, 'scrollY', {
      configurable: true,
      get: () => scrollY,
    });
    const scrollTo = vi.fn((options: ScrollToOptions) => {
      scrollY = options.top ?? scrollY;
    });
    vi.stubGlobal('scrollTo', scrollTo);

    render(
      <MemoryRouter initialEntries={['/catalog']}>
        <ScrollManager />
        <Routes>
          <Route path="/catalog" element={<CatalogPage />} />
          <Route path="/product" element={<ProductPage />} />
        </Routes>
      </MemoryRouter>,
    );

    scrollTo.mockClear();
    scrollY = 270;
    fireEvent.scroll(window);
    fireEvent.click(screen.getByRole('button', { name: 'Mở sản phẩm' }));
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 0, top: 0, behavior: 'instant' });

    scrollY = 340;
    fireEvent.scroll(window);
    fireEvent.click(screen.getByRole('button', { name: 'Quay lại' }));
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 0, top: 270, behavior: 'instant' });
  });

  it('keeps scroll when only search params change on the same pathname unless scrollToTop is set', () => {
    let scrollY = 0;
    Object.defineProperty(window, 'scrollY', {
      configurable: true,
      get: () => scrollY,
    });
    const scrollTo = vi.fn((options: ScrollToOptions) => {
      scrollY = options.top ?? scrollY;
    });
    vi.stubGlobal('scrollTo', scrollTo);

    render(
      <MemoryRouter initialEntries={['/catalog']}>
        <ScrollManager />
        <Routes>
          <Route path="/catalog" element={<CatalogPage />} />
        </Routes>
      </MemoryRouter>,
    );

    scrollTo.mockClear();
    scrollY = 420;
    fireEvent.scroll(window);
    fireEvent.click(screen.getByRole('button', { name: 'Chọn màu' }));
    expect(scrollTo).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Tìm mới' }));
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 0, top: 0, behavior: 'instant' });
  });

  it('does not override native browser scroll on same-path hash anchor jumps via POP', () => {
    let scrollY = 0;
    Object.defineProperty(window, 'scrollY', {
      configurable: true,
      get: () => scrollY,
    });
    const scrollTo = vi.fn((options: ScrollToOptions) => {
      scrollY = options.top ?? scrollY;
    });
    vi.stubGlobal('scrollTo', scrollTo);

    function SettingsAnchorsPage() {
      const navigate = useNavigate();
      return (
        <>
          <button onClick={() => navigate('/admin/settings#section-payment')}>Jump 1</button>
          <button onClick={() => navigate('/admin/settings#section-shipping')}>Jump 2</button>
          <button onClick={() => navigate(-1)}>Back hash</button>
          <button onClick={() => navigate(-2)}>Back non-hash</button>
        </>
      );
    }

    render(
      <MemoryRouter initialEntries={['/admin/settings']}>
        <ScrollManager />
        <Routes>
          <Route path="/admin/settings" element={<SettingsAnchorsPage />} />
        </Routes>
      </MemoryRouter>,
    );

    scrollTo.mockClear();
    scrollY = 180;
    fireEvent.scroll(window);

    // Push to #section-payment then #section-shipping -> keeps native hash jump (no window.scrollTo)
    fireEvent.click(screen.getByRole('button', { name: 'Jump 1' }));
    expect(scrollTo).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Jump 2' }));
    expect(scrollTo).not.toHaveBeenCalled();

    // POP back to #section-payment (same path, different non-empty hash) -> should NOT snap to saved scroll
    fireEvent.click(screen.getByRole('button', { name: 'Back hash' }));
    expect(scrollTo).not.toHaveBeenCalled();

    // POP back to /admin/settings (empty hash) -> restores saved scrollY=180
    fireEvent.click(screen.getByRole('button', { name: 'Jump 2' }));
    fireEvent.click(screen.getByRole('button', { name: 'Back non-hash' }));
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 0, top: 180, behavior: 'instant' });
  });
});
