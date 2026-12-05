import { type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import {
  DEFAULT_HOMEPAGE_CMS,
  type HomepageHeroConfig,
  isExternalHttpUrl,
  isSafeSettingUrl,
} from '@/features/settings';

import { useSearchHints } from '../search/useSearchHints.js';
import styles from './HeroSearch.module.css';
import { HERO, HERO_HINTS, searchLink } from './home-content.js';

/** Hero toan khung voi o tim kiem bang cau noi tu nhien: diem nhan duy nhat cua trang chu. */
export function HeroSearch({ hero }: { hero?: HomepageHeroConfig }) {
  const navigate = useNavigate();
  const cfg = hero ?? DEFAULT_HOMEPAGE_CMS.hero;
  const placeholder = cfg.searchPlaceholder || HERO.placeholder;
  const imageSrc =
    cfg.imageUrl && isSafeSettingUrl(cfg.imageUrl) ? cfg.imageUrl : '/images/home/hero.webp';
  const isDefaultTitle = cfg.title === DEFAULT_HOMEPAGE_CMS.hero.title;
  const hasCta = Boolean(cfg.ctaLabel.trim() && cfg.ctaUrl.trim() && isSafeSettingUrl(cfg.ctaUrl));
  const hints = useSearchHints(HERO_HINTS, HERO_HINTS.length);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const typed = String(new FormData(event.currentTarget).get('q') ?? '').trim();
    // O trong thi tim theo cau goi y dang hien trong o.
    void navigate(searchLink(typed || placeholder));
  };

  return (
    <section className={styles.hero} aria-labelledby="hero-title">
      <img
        className={styles.image}
        src={imageSrc}
        alt={cfg.imageAlt || HERO.imageAlt}
        width={HERO.width}
        height={HERO.height}
        fetchPriority="high"
      />
      <div className={styles.inner}>
        <h1 id="hero-title" className={styles.title}>
          {isDefaultTitle ? (
            <>
              <span>Kiêu hãnh</span>{' '}
              <span>
                <em>qua sự hiện diện.</em>
              </span>
            </>
          ) : (
            cfg.title
          )}
        </h1>
        {cfg.subtitle && <p className={styles.sub}>{cfg.subtitle}</p>}
        {hasCta &&
          (isExternalHttpUrl(cfg.ctaUrl) ? (
            <a className={styles.cta} href={cfg.ctaUrl} target="_blank" rel="noopener noreferrer">
              {cfg.ctaLabel}
            </a>
          ) : (
            <Link className={styles.cta} to={cfg.ctaUrl}>
              {cfg.ctaLabel}
            </Link>
          ))}
        <form className={styles.form} role="search" onSubmit={submit}>
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="6.5" />
            <path d="M20 20l-4.2-4.2" />
          </svg>
          <label htmlFor="hero-q" className="sr-only">
            Tìm sản phẩm bằng câu nói tự nhiên
          </label>
          <input
            id="hero-q"
            name="q"
            type="search"
            autoComplete="off"
            maxLength={120}
            placeholder={placeholder}
          />
          <button type="submit">Tìm</button>
        </form>
        <ul className={styles.hints}>
          {hints.map((hint) => (
            <li key={hint}>
              <Link to={searchLink(hint)}>{hint}</Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
