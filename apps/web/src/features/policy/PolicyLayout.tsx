import { type ReactNode, useEffect } from 'react';
import { NavLink } from 'react-router-dom';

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
  useEffect(() => {
    document.title = pageTitle(title);
  }, [title]);

  return (
    <section className={styles.page}>
      <header className={styles.header}>
        <p className={styles.eyebrow}>{eyebrow}</p>
        <h1>{title}</h1>
        <p className={styles.lead}>{lead}</p>
      </header>
      <div className={styles.grid}>
        <nav className={styles.nav} aria-label="Trang chính sách và hỗ trợ">
          {POLICY_LINKS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) => (isActive ? styles.active : '')}
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
        <article className={styles.content}>{children}</article>
      </div>
    </section>
  );
}
