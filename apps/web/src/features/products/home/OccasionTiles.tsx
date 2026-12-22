import { Link } from 'react-router-dom';

import { responsiveImageProps, retryOriginalImage } from '@/core';

import type { HomeOccasionTile } from '../api/index.js';
import { occasionParam } from '../lib/product-labels.js';
import { internalPath, OCCASION_LINES } from './home-content.js';
import styles from './OccasionTiles.module.css';

const TILE_SIZES = '(min-width: 1024px) 25vw, (min-width: 768px) 38vw, 64vw';
const SKELETON_TILES = 4;

/** May chu dung san `href`; gia tri la (khong phai duong dan noi bo) thi tu dung tu ma dip. */
const tileHref = (tile: HomeOccasionTile) =>
  internalPath(tile.href) ?? `/tim-kiem?occasions=${occasionParam(tile.occasion.code)}`;

/**
 * Bon dip mac sat nhau ngay duoi hero (ban mau V2.1 `H.occ`). O, anh va so mon lay tu GET /home
 * (`occasionTiles`); bam o thi tim theo dip. Noi goi da bo o khong co mon; khong con o nao thi an.
 */
export function OccasionTiles({ tiles }: { tiles: readonly HomeOccasionTile[] }) {
  if (tiles.length === 0) return null;
  return (
    <section aria-labelledby="home-occ-title">
      <h2 id="home-occ-title" className="sr-only">
        Khám phá theo dịp mặc
      </h2>
      <ul className={styles.row}>
        {tiles.map((tile, index) => {
          const line = OCCASION_LINES[tile.occasion.code];
          return (
            <li key={tile.id}>
              <Link className={styles.tile} to={tileHref(tile)}>
                <span className={styles.pic}>
                  {tile.imageUrl && (
                    <img
                      {...responsiveImageProps(tile.imageUrl, TILE_SIZES, [480, 960])}
                      alt=""
                      width={720}
                      height={960}
                      loading={index < 2 ? 'eager' : 'lazy'}
                      decoding="async"
                      onError={(event) => retryOriginalImage(event.currentTarget)}
                    />
                  )}
                </span>
                <span className={styles.text}>
                  <span className={styles.index} aria-hidden="true">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <b className={styles.title}>{tile.label}</b>
                  {line && <span className={styles.line}>{line}</span>}
                  <span className={styles.count}>{tile.count} món</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Khung xuong cua hang o dip khi trang chu dang tai: giu chieu cao de trang khong nhay. */
export function OccasionTilesSkeleton() {
  return (
    <div className={styles.row} aria-hidden="true">
      {Array.from({ length: SKELETON_TILES }, (_, index) => (
        <div key={index} className={styles.tile}>
          <span className={styles.pic} />
          <span className={styles.textLoading} />
        </div>
      ))}
    </div>
  );
}
