import { Link } from 'react-router-dom';

import { responsiveImageProps, retryOriginalImage } from '@/core';

import type { HomeAudience, HomeCategoryTile, HomeSummary } from '../api/index.js';
import styles from './CategoryTiles.module.css';
import { AUDIENCE_LABELS } from './home-content.js';
import { ArrowIcon, HomeSectionHeader } from './HomeSectionHeader.js';

const TILE_SIZES = '(min-width: 1024px) 34vw, 100vw';

function Tile({ tile, index }: { tile: HomeCategoryTile; index: number }) {
  return (
    <li className={styles.item}>
      <Link
        className={styles.tile}
        to={`/danh-muc/${tile.slug}`}
        aria-label={`Xem tất cả ${tile.name.toLowerCase()}`}
      >
        <span className={styles.pic}>
          {tile.imageUrl && (
            <img
              {...responsiveImageProps(tile.imageUrl, TILE_SIZES, [640, 1200])}
              // Anh rieng cua danh muc co alt quan tri viet; anh muon tu mon la anh trang tri.
              alt={tile.imageAlt ?? ''}
              width={900}
              height={1125}
              loading="lazy"
              decoding="async"
              onError={(event) => retryOriginalImage(event.currentTarget)}
            />
          )}
        </span>
        <span className={styles.caption}>
          <span className={styles.index} aria-hidden="true">
            {String(index + 1).padStart(2, '0')}
          </span>
          <span className={styles.name}>{tile.name}</span>
          <span className={styles.count}>{tile.productCount}</span>
        </span>
      </Link>
      {tile.children.length > 0 && (
        <ul className={styles.links}>
          {tile.children.map((child) => (
            <li key={child.slug}>
              <Link to={`/danh-muc/${child.slug}`}>
                {child.name} · {child.productCount}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

/**
 * Khoi danh muc V2.1: ba o anh lon sat nhau, ten danh muc in hoa de len anh, nhom con nam duoi.
 * Du lieu tu GET /home (`categoryTiles`: anh danh muc, khong co thi anh mon ban chay). Cuoi khoi la
 * lien ket "Tat ca N mon" va Do nu / Do nam (`audienceLinks`, rong khi quan tri tat).
 */
export function CategoryTiles({
  tiles,
  summary,
  audienceLinks,
}: {
  tiles: readonly HomeCategoryTile[];
  summary: HomeSummary | null;
  audienceLinks: readonly HomeAudience[];
}) {
  if (tiles.length === 0) return null;
  return (
    <section className={styles.section} aria-labelledby="home-cat-title">
      <HomeSectionHeader eyebrow="Mua theo danh mục" title="Danh mục" titleId="home-cat-title" />
      <ol className={styles.grid}>
        {tiles.map((tile, index) => (
          <Tile key={tile.slug} tile={tile} index={index} />
        ))}
      </ol>
      <p className={styles.all}>
        <Link to="/tim-kiem">
          {summary ? `Tất cả ${summary.productCount} món` : 'Tất cả sản phẩm'}
          <ArrowIcon />
        </Link>
        {audienceLinks.map((audience) => (
          <Link key={audience.value} to={`/tim-kiem?audience=${audience.value}`}>
            {AUDIENCE_LABELS[audience.value].link}
            <ArrowIcon />
          </Link>
        ))}
      </p>
    </section>
  );
}
