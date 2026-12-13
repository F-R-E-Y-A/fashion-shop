import type { Look } from '../api/index.js';
import { LookCard } from '../looks/LookCard.js';
import styles from './HomeLooks.module.css';
import { HomeSectionHeader } from './HomeSectionHeader.js';

/**
 * Khoi "Phoi do" cua trang chu (ban mau V2.1 `H.look`): dai mau espresso doi nhip giua "Hang moi ve" va
 * "Danh muc", toi da bon the bo phoi tu GET /home. Man hep cuon ngang, tu 768px la luoi.
 * Khong co bo nao (hoac quan tri tat `showLooks`) thi an ca khoi, khong de tit tro.
 */
export function HomeLooks({ looks }: { looks: readonly Look[] }) {
  if (looks.length === 0) return null;
  return (
    <section className={styles.band} aria-labelledby="home-look-title">
      <HomeSectionHeader
        eyebrow="Áo này mặc với quần nào?"
        title="Mặc cùng nhau"
        titleId="home-look-title"
      />
      <ul className={styles.rail} aria-label="Các bộ phối">
        {looks.map((look) => (
          <li key={look.id}>
            <LookCard look={look} />
          </li>
        ))}
      </ul>
    </section>
  );
}
