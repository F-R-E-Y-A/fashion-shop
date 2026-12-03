import { useQuery } from '@tanstack/react-query';
import { useRef } from 'react';
import { Link } from 'react-router-dom';

import {
  DEFAULT_HOMEPAGE_CMS,
  type HomepageProductBlockConfig,
  isExternalHttpUrl,
  isSafeSettingUrl,
} from '@/features/settings';
import { Empty, ErrorNote, layout, SkeletonGrid } from '@/ui';

import { listProducts, type ListProductsParams, productKeys } from '../api/index.js';
import { ProductCard } from '../components/ProductCard.js';
import { HomeSectionHeader } from './HomeSectionHeader.js';
import styles from './ProductRail.module.css';

const SCROLL_STEP = 0.8;

export function paramsForProductBlock(block: HomepageProductBlockConfig): ListProductsParams {
  if (block.source === 'featured') {
    return { featured: true, pageSize: block.limit };
  }
  if (block.source === 'category' && block.query.trim()) {
    return { categorySlug: block.query.trim(), pageSize: block.limit };
  }
  if (block.source === 'search' && block.query.trim().length >= 2) {
    return { search: block.query.trim(), pageSize: block.limit, log: false };
  }
  return { sort: 'newest', pageSize: block.limit };
}

/** Dai san pham cuon ngang: dung cho khoi dau tien tren trang chu (mac dinh: Hang moi ve). */
export function ProductRail({ block }: { block?: HomepageProductBlockConfig }) {
  const railRef = useRef<HTMLUListElement>(null);
  const cfg = block ?? DEFAULT_HOMEPAGE_CMS.productBlocks[0]!;
  const params = paramsForProductBlock(cfg);
  const titleId = cfg.id === 'newest' ? 'home-new-title' : `home-block-${cfg.id}`;
  const linkUrl = cfg.linkUrl && isSafeSettingUrl(cfg.linkUrl) ? cfg.linkUrl : '/tim-kiem';
  const linkLabel = cfg.linkLabel || 'Xem tất cả';

  const products = useQuery({
    queryKey: productKeys.list(params),
    queryFn: () => listProducts(params),
  });

  const scroll = (direction: -1 | 1) => {
    const rail = railRef.current;
    rail?.scrollBy({ left: direction * rail.clientWidth * SCROLL_STEP, behavior: 'smooth' });
  };

  return (
    <section className={layout.section} aria-labelledby={titleId}>
      <div className={layout.container}>
        <HomeSectionHeader eyebrow={cfg.eyebrow} title={cfg.title} titleId={titleId}>
          <div className={styles.controls}>
            <button
              type="button"
              className={styles.round}
              aria-label="Cuộn về trước"
              onClick={() => scroll(-1)}
            >
              ←
            </button>
            <button
              type="button"
              className={styles.round}
              aria-label="Cuộn tiếp"
              onClick={() => scroll(1)}
            >
              →
            </button>
            {isExternalHttpUrl(linkUrl) ? (
              <a className={styles.all} href={linkUrl} target="_blank" rel="noopener noreferrer">
                {linkLabel}
              </a>
            ) : (
              <Link className={styles.all} to={linkUrl}>
                {linkLabel}
              </Link>
            )}
          </div>
        </HomeSectionHeader>
        {products.isPending && <SkeletonGrid count={4} />}
        {products.isError && (
          <ErrorNote label="Không tải được trang chủ." onRetry={() => void products.refetch()} />
        )}
        {products.data?.items.length === 0 && <Empty label="Chưa có sản phẩm để khám phá." />}
        {products.data && products.data.items.length > 0 && (
          <ul
            ref={railRef}
            className={styles.rail}
            tabIndex={0}
            aria-label={`${cfg.title}, cuộn ngang`}
          >
            {products.data.items.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
