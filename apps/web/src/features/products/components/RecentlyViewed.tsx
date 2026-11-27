import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { type ApiRequestOptions, sessionQueryKeys, shouldRetryRequest } from '@/core';
import { useOptionalAuth } from '@/features/account';

import type { Product } from '../api/index.js';
import { ProductGrid } from './ProductGrid.js';
import { SectionHeader } from './SectionHeader.js';

type ViewerRequest = <T>(
  path: string,
  options?: Omit<ApiRequestOptions, 'accessToken'>,
) => Promise<T>;

/** So the hien thi. Xin them mot de bu cho san pham dang mo, von bi loai khoi danh sach. */
const SHOWN = 4;

/** Duoi goc `session`: het phien hay doi tai khoan thi AuthProvider xoa cung du lieu rieng khac. */
const recentlyViewedKey = (viewerId: string) =>
  [...sessionQueryKeys.scope('recently-viewed'), viewerId] as const;

/**
 * "Da xem gan day" tren trang chi tiet (UC-03.4/AC8-AC10, ADR-117): ghi luot xem cua san pham dang
 * mo roi hien cac san pham da xem truoc do. Khach vang lai khong goi API va khong thay muc nay.
 */
export function RecentlyViewed({ slug, className }: { slug: string; className?: string }) {
  const auth = useOptionalAuth();
  if (!auth?.user || !slug) return null;
  return (
    <ViewerRecentlyViewed
      viewerId={auth.user.id}
      request={auth.authenticatedRequest}
      slug={slug}
      className={className}
    />
  );
}

function ViewerRecentlyViewed({
  viewerId,
  request,
  slug,
  className,
}: {
  viewerId: string;
  request: ViewerRequest;
  slug: string;
  className?: string;
}) {
  const queryClient = useQueryClient();
  const view = `${viewerId}:${slug}`;
  const [recordedView, setRecordedView] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    // Ghi hong (mat mang, het phien) khong duoc lam hong trang: nuot loi, van tai danh sach cu.
    void request<void>('/recently-viewed', { method: 'POST', body: { slug } })
      .catch(() => undefined)
      .then(() => {
        if (!active) return;
        // Danh dau cu truoc khi bat query: mot luot xem chi keo theo dung mot lan tai danh sach.
        void queryClient.invalidateQueries({ queryKey: recentlyViewedKey(viewerId) });
        setRecordedView(`${viewerId}:${slug}`);
      });
    return () => {
      active = false;
    };
  }, [viewerId, slug, request, queryClient]);

  const list = useQuery({
    queryKey: recentlyViewedKey(viewerId),
    queryFn: ({ signal }) => request<Product[]>(`/recently-viewed?limit=${SHOWN + 1}`, { signal }),
    // Cho ghi xong moi tai: danh sach luon gom san pham vua roi khoi, khong can tai hai lan.
    enabled: recordedView === view,
    retry: shouldRetryRequest,
  });

  const products = (list.data ?? []).filter((product) => product.slug !== slug).slice(0, SHOWN);
  // Muc phu: dang tai, loi hay chua xem gi khac deu khong chiem cho tren trang.
  if (products.length === 0) return null;
  return (
    <section className={className}>
      <SectionHeader title="ĐÃ XEM GẦN ĐÂY" />
      <ProductGrid products={products} showBrand />
    </section>
  );
}
