import { Link } from 'react-router-dom';

import { isExternalHttpUrl } from '@/features/settings';

import styles from './HomeSectionHeader.module.css';

/** Mui ten nho di sau chu cua lien ket "Xem tat ca". */
export function ArrowIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      aria-hidden="true"
    >
      <path d="M4 12h16M14 6l6 6-6 6" />
    </svg>
  );
}

/** Dau khoi trang chu V2.1: nhan mono, tit lon in hoa va mot lien ket ben phai (URL ngoai mo the moi). */
export function HomeSectionHeader({
  eyebrow,
  title,
  titleId,
  link,
}: {
  eyebrow?: string;
  title: string;
  titleId: string;
  link?: { label: string; url: string };
}) {
  return (
    <div className={styles.head}>
      {eyebrow && <p className={styles.eyebrow}>{eyebrow}</p>}
      <h2 id={titleId} className={styles.title}>
        {title}
      </h2>
      {link &&
        (isExternalHttpUrl(link.url) ? (
          <a className={styles.more} href={link.url} target="_blank" rel="noopener noreferrer">
            {link.label}
            <ArrowIcon />
          </a>
        ) : (
          <Link className={styles.more} to={link.url}>
            {link.label}
            <ArrowIcon />
          </Link>
        ))}
    </div>
  );
}
