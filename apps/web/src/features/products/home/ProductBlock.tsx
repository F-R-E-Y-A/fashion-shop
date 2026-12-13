import { isSafeSettingUrl } from '@/features/settings';

import type { HomeProductBlock } from '../api/index.js';
import { ProductCard } from '../components/ProductCard.js';
import { HomeSectionHeader } from './HomeSectionHeader.js';
import styles from './ProductBlock.module.css';

const GHOST_CARDS = 4;

/** id cua tit: giu id cu cua hai khoi mac dinh de lien ket neo va kiem thu khong doi. */
function titleIdOf(block: HomeProductBlock, lead: boolean): string {
  if (lead) return block.id === 'newest' ? 'home-new-title' : `home-block-${block.id}`;
  return block.id === 'featured' ? 'home-feat-title' : `home-grid-${block.id}`;
}

/**
 * Khoi san pham cua trang chu V2.1: dau muc tit lon va luoi anh canh thang sat nhau. San pham co
 * san trong GET /home (`blocks`), khoi rong da bi bo truoc khi toi day. `lead` la khoi dau tien
 * (mac dinh "Hang moi ve"): lien ket luon co, mac dinh ve /tim-kiem; khoi sau chi co lien ket khi
 * quan tri dat ca chu va duong dan an toan.
 */
export function ProductBlock({ block, lead = false }: { block: HomeProductBlock; lead?: boolean }) {
  const titleId = titleIdOf(block, lead);
  const safeUrl = block.linkUrl.trim() && isSafeSettingUrl(block.linkUrl) ? block.linkUrl : '';
  const link = lead
    ? { label: block.linkLabel || 'Xem tất cả', url: safeUrl || '/tim-kiem' }
    : block.linkLabel.trim() && safeUrl
      ? { label: block.linkLabel, url: safeUrl }
      : undefined;

  return (
    <section className={styles.block} aria-labelledby={titleId}>
      <HomeSectionHeader
        eyebrow={block.eyebrow}
        title={block.title}
        titleId={titleId}
        link={link}
      />
      <ul className={styles.grid} aria-label={block.title}>
        {block.items.map((product, index) => (
          <ProductCard
            key={product.id}
            product={product}
            imageLoading={lead && index < 4 ? 'eager' : 'lazy'}
          />
        ))}
      </ul>
    </section>
  );
}

/** Khung xuong cua mot khoi san pham khi trang chu dang tai. */
export function ProductBlockSkeleton() {
  return (
    <div className={styles.block} aria-hidden="true">
      <div className={styles.grid}>
        {Array.from({ length: GHOST_CARDS }, (_, index) => (
          <div key={index} className={styles.ghost} />
        ))}
      </div>
    </div>
  );
}
