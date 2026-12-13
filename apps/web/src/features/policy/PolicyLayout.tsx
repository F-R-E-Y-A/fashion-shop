import { type ReactNode, useEffect, useRef } from 'react';
import { NavLink, useLocation } from 'react-router-dom';

import { pageTitle } from '@/core';

import styles from './PolicyPages.module.css';

export const POLICY_LINKS = [
  { to: '/chinh-sach/tra-hang', label: 'Chính sách trả hàng & hoàn tiền' },
  { to: '/chinh-sach/giao-hang', label: 'Chính sách giao hàng' },
  { to: '/chinh-sach/bao-mat', label: 'Chính sách bảo mật & cookie' },
  { to: '/chinh-sach/dieu-khoan', label: 'Điều khoản sử dụng' },
  { to: '/hoi-dap', label: 'Câu hỏi thường gặp (FAQ)' },
  { to: '/lien-he', label: 'Liên hệ & hỗ trợ' },
] as const;

export function PolicyLayout({
  eyebrow,
  title,
  lead,
  children,
}: {
  eyebrow: string;
  title: string;
  lead: string;
  children: ReactNode;
}) {
  const navRef = useRef<HTMLElement>(null);
  const { pathname } = useLocation();

  useEffect(() => {
    document.title = pageTitle(title);
  }, [title]);

  // Man hep: hang chip cuon ngang, dua muc dang xem vao giua. Chi cuon hang chip, khong cuon trang.
  useEffect(() => {
    const nav = navRef.current;
    const active = nav?.querySelector<HTMLElement>('a[aria-current="page"]');
    if (!nav || !active || nav.scrollWidth <= nav.clientWidth) return;
    const navBox = nav.getBoundingClientRect();
    const box = active.getBoundingClientRect();
    nav.scrollLeft += box.left - navBox.left - (navBox.width - box.width) / 2;
  }, [pathname]);

  return (
    <section className={styles.page}>
      <header className={styles.header}>
        <p className={styles.eyebrow}>{eyebrow}</p>
        <h1 className={styles.title}>{title}</h1>
        <p className={styles.lead}>{lead}</p>
      </header>
      <div className={styles.grid}>
        <nav ref={navRef} className={styles.nav} aria-label="Trang chính sách và hỗ trợ">
          {POLICY_LINKS.map((item) => (
            <NavLink key={item.to} to={item.to} className={styles.navLink}>
              {item.label}
            </NavLink>
          ))}
        </nav>
        <article className={styles.content}>{children}</article>
      </div>
    </section>
  );
}
