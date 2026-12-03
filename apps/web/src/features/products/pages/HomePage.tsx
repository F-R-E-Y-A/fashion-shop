import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';

import { STORE_NAME } from '@/core';
import {
  type HomepageProductBlockConfig,
  isExternalHttpUrl,
  isSafeSettingUrl,
  usePublicShopSettings,
} from '@/features/settings';
import { ErrorNote, layout, SkeletonGrid } from '@/ui';

import { listProducts, productKeys } from '../api/index.js';
import { ProductGrid } from '../components/ProductGrid.js';
import { AudienceDuo } from '../home/AudienceDuo.js';
import { CategoryBento } from '../home/CategoryBento.js';
import { CategoryMarquee } from '../home/CategoryMarquee.js';
import { HeroSearch } from '../home/HeroSearch.js';
import { HomeSectionHeader } from '../home/HomeSectionHeader.js';
import { MaterialStory } from '../home/MaterialStory.js';
import { OccasionTiles } from '../home/OccasionTiles.js';
import { paramsForProductBlock, ProductRail } from '../home/ProductRail.js';
import styles from './HomePage.module.css';

const DESCRIPTION =
  'F.R.E.Y.A. — Kiêu hãnh qua sự hiện diện. Khám phá thời trang nam và nữ, tìm trang phục phù hợp với gu và dịp mặc của bạn.';

/** Khoi san pham dang luoi: an ca khoi khi chua co san pham khop. */
function CmsProductGrid({ block }: { block: HomepageProductBlockConfig }) {
  const params = paramsForProductBlock(block);
  const titleId = block.id === 'featured' ? 'home-feat-title' : `home-grid-${block.id}`;
  const query = useQuery({
    queryKey: productKeys.list(params),
    queryFn: () => listProducts(params),
  });
  if (query.data && query.data.items.length === 0) return null;
  const hasLink = Boolean(
    block.id !== 'featured' &&
    block.linkLabel.trim() &&
    block.linkUrl.trim() &&
    isSafeSettingUrl(block.linkUrl),
  );
  return (
    <section
      data-reveal
      className={`${layout.container} ${layout.section}`}
      aria-labelledby={titleId}
    >
      <HomeSectionHeader eyebrow={block.eyebrow} title={block.title} titleId={titleId}>
        {hasLink &&
          (isExternalHttpUrl(block.linkUrl) ? (
            <a
              className={styles.blockLink}
              href={block.linkUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              {block.linkLabel}
            </a>
          ) : (
            <Link className={styles.blockLink} to={block.linkUrl}>
              {block.linkLabel}
            </Link>
          ))}
      </HomeSectionHeader>
      {query.isPending && <SkeletonGrid count={4} />}
      {query.isError && (
        <ErrorNote
          label={
            block.id === 'featured'
              ? 'Không tải được mục nổi bật.'
              : `Không tải được mục ${block.title}.`
          }
          onRetry={() => void query.refetch()}
        />
      )}
      {query.data && query.data.items.length > 0 && <ProductGrid products={query.data.items} />}
    </section>
  );
}

export function HomePage() {
  const settings = usePublicShopSettings();
  const { homepage } = settings;
  const enabledBlocks = homepage.productBlocks.filter((block) => block.enabled);
  const [firstBlock, ...restBlocks] = enabledBlocks;
  const { announcement, visibility } = homepage;
  const showAnnouncement = Boolean(announcement.enabled && announcement.text.trim());
  const announcementHasLink = Boolean(
    announcement.linkUrl.trim() && isSafeSettingUrl(announcement.linkUrl),
  );

  return (
    <>
      <title>{settings.shopName || STORE_NAME}</title>
      <meta name="description" content={DESCRIPTION} />
      {showAnnouncement && (
        <div className={styles.announcement} role="region" aria-label="Thông báo cửa hàng">
          {announcementHasLink ? (
            isExternalHttpUrl(announcement.linkUrl) ? (
              <a
                className={styles.announcementLink}
                href={announcement.linkUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                {announcement.text}
              </a>
            ) : (
              <Link className={styles.announcementLink} to={announcement.linkUrl}>
                {announcement.text}
              </Link>
            )
          ) : (
            <span>{announcement.text}</span>
          )}
        </div>
      )}
      <HeroSearch hero={homepage.hero} />
      {visibility.showCategoryMarquee && <CategoryMarquee />}
      {/* data-reveal: lop nang cao theo cuon dinh nghia o styles.css — trinh duyet khong ho tro
          thi section van hien binh thuong, chi thieu hieu ung. Wrapper la div thuan khong style. */}
      {visibility.showCategoryBento && (
        <div data-reveal>
          <CategoryBento />
        </div>
      )}
      {firstBlock && (
        <div data-reveal>
          <ProductRail block={firstBlock} />
        </div>
      )}
      {visibility.showOccasionTiles && (
        <div data-reveal>
          <OccasionTiles />
        </div>
      )}
      {visibility.showAudienceDuo && (
        <div data-reveal>
          <AudienceDuo />
        </div>
      )}
      {visibility.showMaterialStory && (
        <div data-reveal>
          <MaterialStory />
        </div>
      )}
      {restBlocks.map((block) => (
        <CmsProductGrid key={block.id} block={block} />
      ))}
    </>
  );
}
