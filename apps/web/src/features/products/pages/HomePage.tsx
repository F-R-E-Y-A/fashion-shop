import { STORE_NAME } from '@/core';
import { usePublicShopSettings } from '@/features/settings';

import { useHome } from '../api/index.js';
import { CategoryTiles } from '../home/CategoryTiles.js';
import { HeroSearch } from '../home/HeroSearch.js';
import { HomeLooks } from '../home/HomeLooks.js';
import { HomeEmpty, HomeError, HomeSkeleton } from '../home/HomeStates.js';
import { OccasionTiles } from '../home/OccasionTiles.js';
import { ProductBlock } from '../home/ProductBlock.js';

const DESCRIPTION =
  'F.R.E.Y.A. — Kiêu hãnh qua sự hiện diện. Khám phá thời trang nam và nữ, tìm trang phục phù hợp với gu và dịp mặc của bạn.';

/**
 * Trang chu V2.1 trong mot loi goi GET /home (ADR-218): hero → theo dip → khoi san pham dau tien
 * (mac dinh "Hang moi ve") → phoi do → danh muc → cac khoi san pham con lai. Cong tac hien/an va
 * viec bo khoi rong da ap trong `useHome`. Trong luc tai, hero dung cau hinh cua hang ma khung
 * StoreLayout da nap (khong goi them) de khong nhay chu khi du lieu toi.
 */
export function HomePage() {
  const settings = usePublicShopSettings();
  const home = useHome();
  const view = home.data;

  return (
    <>
      <title>{settings.shopName || STORE_NAME}</title>
      <meta name="description" content={DESCRIPTION} />
      <HeroSearch hero={view?.hero ?? settings.homepage.hero} summary={view?.summary ?? null} />
      {home.isPending && <HomeSkeleton />}
      {home.isError && !view && <HomeError onRetry={() => void home.refetch()} />}
      {view &&
        (view.isEmpty ? (
          <HomeEmpty />
        ) : (
          <>
            <OccasionTiles tiles={view.occasionTiles} />
            {view.lead && <ProductBlock block={view.lead} lead />}
            <HomeLooks looks={view.looks} />
            <CategoryTiles
              tiles={view.categoryTiles}
              summary={view.summary}
              audienceLinks={view.audienceLinks}
            />
            {view.blocks.map((block) => (
              <ProductBlock key={block.id} block={block} />
            ))}
          </>
        ))}
    </>
  );
}
