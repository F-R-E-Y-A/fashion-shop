import { type ReactNode, useId, useState } from 'react';

import styles from './Accordion.module.css';

/**
 * Mot muc xep gap cua trang chi tiet (Mo ta, Chat lieu, Bang co, Giao hang). Noi dung chi dung khi
 * muc mo lan dau roi giu nguyen: muc con gap khong goi API (ho so so do) va mo lai khong mat du lieu
 * dang nhap. Truyen `open` + `onToggle` khi trang can tu mo muc (lien ket "Xem bang co").
 */
export function Accordion({
  title,
  id,
  defaultOpen = false,
  open,
  onToggle,
  children,
}: {
  title: string;
  /** id cua khoi, de trang cuon toi. */
  id?: string;
  defaultOpen?: boolean;
  open?: boolean;
  onToggle?: (open: boolean) => void;
  children: ReactNode;
}) {
  const baseId = useId();
  const [ownOpen, setOwnOpen] = useState(defaultOpen);
  const isOpen = open ?? ownOpen;
  const [mounted, setMounted] = useState(isOpen);
  // State dan xuat tu props: trang mo muc tu ben ngoai thi noi dung cung duoc dung.
  if (isOpen && !mounted) setMounted(true);
  const toggle = () => {
    setOwnOpen(!isOpen);
    onToggle?.(!isOpen);
  };
  return (
    <section className={styles.item} id={id}>
      <h2 className={styles.title}>
        <button
          type="button"
          id={`${baseId}-button`}
          aria-expanded={isOpen}
          aria-controls={`${baseId}-panel`}
          onClick={toggle}
        >
          <span>{title}</span>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="1.5" />
          </svg>
        </button>
      </h2>
      <div
        id={`${baseId}-panel`}
        role="region"
        aria-labelledby={`${baseId}-button`}
        className={styles.body}
        hidden={!isOpen}
      >
        {mounted && children}
      </div>
    </section>
  );
}
