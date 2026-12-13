import { type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { STORE_TAGLINE } from '@/core';
import { DEFAULT_HOMEPAGE_CMS, isExternalHttpUrl, isSafeSettingUrl } from '@/features/settings';
import { SearchIcon } from '@/ui';

import type { HomeHero, HomeSummary } from '../api/index.js';
import { useSearchHints } from '../search/useSearchHints.js';
import { HeroEmblem } from './HeroEmblem.js';
import styles from './HeroSearch.module.css';
import {
  AUDIENCE_LABELS,
  HERO,
  HERO_HINTS,
  LEGACY_HERO_IMAGE,
  searchLink,
} from './home-content.js';

/** "Nam và Nữ" theo doi tuong that co san pham; mot doi tuong thi chi hien ten doi tuong do. */
function audienceText(summary: HomeSummary): string {
  const values = summary.audiences.map((audience) => audience.value);
  const names = (['nam', 'nu'] as const)
    .filter((value) => values.includes(value))
    .map((value) => AUDIENCE_LABELS[value].short);
  return names.join(' và ');
}

/**
 * Hero dang bia tap chi V2.1: dong meta, bieu tuong thuong hieu kho lon, cau hoi va o tim bang cau noi.
 * Quan tri dat anh hero rieng thi anh dung truoc, bieu tuong lui lam nen mo. Noi dung lay tu GET /home;
 * `summary` null (dang tai, cua hang rong) thi dong meta chi con khau hieu, khong hien so bia.
 */
export function HeroSearch({ hero, summary }: { hero?: HomeHero; summary: HomeSummary | null }) {
  const navigate = useNavigate();
  const cfg = hero ?? DEFAULT_HOMEPAGE_CMS.hero;
  const defaults = DEFAULT_HOMEPAGE_CMS.hero;
  const placeholder = cfg.searchPlaceholder || HERO.placeholder;
  // Anh rong hoac anh mac dinh cu (hero.webp, da bo) thi dung bieu tuong; chi anh quan tri tu dat moi hien.
  const imageUrl = cfg.imageUrl.trim();
  const artSrc =
    imageUrl && imageUrl !== LEGACY_HERO_IMAGE && isSafeSettingUrl(imageUrl) ? imageUrl : null;
  const isDefaultTitle = cfg.title === defaults.title;
  const subtitle = cfg.subtitle !== defaults.subtitle ? cfg.subtitle.trim() : '';
  const hasCta = Boolean(cfg.ctaLabel.trim() && cfg.ctaUrl.trim() && isSafeSettingUrl(cfg.ctaUrl));
  const hints = useSearchHints(HERO_HINTS, HERO_HINTS.length);
  const audiences = summary ? audienceText(summary) : '';

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const typed = String(new FormData(event.currentTarget).get('q') ?? '').trim();
    // O trong thi tim theo cau goi y dang hien trong o.
    void navigate(searchLink(typed || placeholder));
  };

  return (
    <section className={styles.hero} aria-labelledby="hero-title">
      <div className={artSrc ? `${styles.cover} ${styles.withArt}` : styles.cover}>
        <p className={styles.meta}>
          <span>{STORE_TAGLINE}</span>
          {summary && (
            <span>
              {summary.productCount} món{audiences && ` · ${audiences}`}
            </span>
          )}
        </p>
        <HeroEmblem className={styles.emblem} decorative={artSrc !== null} label={HERO.emblemAlt} />
        {artSrc && (
          <figure className={styles.art}>
            <img
              src={artSrc}
              alt={cfg.imageAlt}
              width={1024}
              height={1280}
              fetchPriority="high"
              decoding="async"
            />
          </figure>
        )}
        <div className={styles.lead}>
          <h1
            id="hero-title"
            className={isDefaultTitle ? styles.title : `${styles.title} ${styles.titleCustom}`}
          >
            {isDefaultTitle ? (
              <>
                <span>{HERO.titleLines[0]}</span> <span>{HERO.titleLines[1]}</span>
              </>
            ) : (
              cfg.title
            )}
          </h1>
          {subtitle && <p className={styles.sub}>{subtitle}</p>}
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
        </div>
        <div className={styles.ask}>
          <form className={styles.form} role="search" onSubmit={submit}>
            <SearchIcon />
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
            <button type="submit" aria-label="Tìm">
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                aria-hidden="true"
              >
                <path d="M4 12h16M14 6l6 6-6 6" />
              </svg>
            </button>
          </form>
          <ul className={styles.hints} aria-label="Câu tìm gợi ý">
            <li className={styles.hintLabel} aria-hidden="true">
              Hay thử:
            </li>
            {hints.map((hint) => (
              <li key={hint}>
                <Link className={styles.hint} to={searchLink(hint)}>
                  {hint}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
