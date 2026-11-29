import {
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useRef,
} from 'react';

import styles from './ConfirmDialog.module.css';

/** O nhap trong children (ly do, so tien) cung nam trong vong Tab cua hop. */
const FOCUSABLE =
  'button:not([disabled]), a[href], input:not([disabled]), textarea:not([disabled]), select:not([disabled])';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  subject: string;
  impacts: readonly string[];
  confirmLabel: string;
  /** Nhan nut dong hop luc chua gui; mac dinh la Huy. Dang gui thi luon la Dong. */
  cancelLabel?: string;
  pendingLabel: string;
  tone: 'danger' | 'primary';
  pending: boolean;
  confirmDisabled?: boolean;
  onConfirm(): void;
  /** Dong hop: Huy, Esc hay trinh duyet tu dong. Khi dang xu ly, dong KHONG huy thao tac o may chu. */
  onClose(): void;
  /**
   * Nut da mo hop. Truyen ro thay vi doc document.activeElement: Safari khong dat focus vao nut
   * khi click, nen phan tu dang focus luc mo co the la body.
   */
  returnFocusRef?: RefObject<HTMLElement | null>;
  /** Vi tri du phong neu nut mo hop khong con trong DOM khi dong hop. */
  fallbackFocusRef?: RefObject<HTMLElement | null>;
  children?: ReactNode;
}

/**
 * Hop xac nhan dung <dialog> native mo bang showModal(): trinh duyet dua hop len top layer, lam
 * phan con lai cua trang inert va phat su kien `cancel` khi bam Esc. Them o day nhung thu native
 * chua lam: focus dau tien vao Huy, Tab vong trong hop, khoa cuon nen, tra focus ve nut da mo hop.
 */
export function ConfirmDialog({
  open,
  title,
  subject,
  impacts,
  confirmLabel,
  cancelLabel = 'Hủy',
  pendingLabel,
  tone,
  pending,
  confirmDisabled,
  onConfirm,
  onClose,
  returnFocusRef,
  fallbackFocusRef,
  children,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !open) return;

    openerRef.current =
      returnFocusRef?.current ??
      (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    const opener = openerRef.current;
    const fallbackEl = fallbackFocusRef?.current ?? null;
    const root = document.documentElement;
    const previousOverflow = root.style.overflow;
    root.style.overflow = 'hidden';
    if (!dialog.open) dialog.showModal();
    // preventScroll: hop co form dai (tra hang) van mo o dau hop; focus van o Huy.
    cancelRef.current?.focus({ preventScroll: true });

    // Trinh duyet co the tu dong hop (vd Chrome bo qua preventDefault khi Esc lap lai): bao cha.
    // Su kien `close` duoc trinh duyet xep hang, nen close() o cleanup cua lan effect truoc (StrictMode
    // chay effect hai lan khi mount) toi SAU khi hop da mo lai: hop con mo thi bo qua.
    const onNativeClose = () => {
      if (!dialog.open) onCloseRef.current();
    };
    dialog.addEventListener('close', onNativeClose);

    return () => {
      dialog.removeEventListener('close', onNativeClose);
      if (dialog.open) dialog.close();
      root.style.overflow = previousOverflow;
      if (opener?.isConnected) {
        opener.focus();
      } else if (opener) {
        const fallback =
          (fallbackEl?.isConnected ? fallbackEl : null) ??
          document.querySelector<HTMLElement>('main h1, main');
        if (fallback) {
          if (!fallback.hasAttribute('tabindex')) fallback.setAttribute('tabindex', '-1');
          fallback.focus();
        }
      }
    };
  }, [fallbackFocusRef, open, returnFocusRef]);

  function onKeyDown(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key !== 'Tab') return;
    const focusables = Array.from(
      dialogRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [],
    );
    const first = focusables[0];
    const last = focusables.at(-1);
    if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  if (!open) return null;

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      data-tone={tone}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={(event) => {
        // Esc: tu dong hop theo state cua cha, khong de trinh duyet dong rieng.
        event.preventDefault();
        onClose();
      }}
      onKeyDown={onKeyDown}
    >
      <h2 id={titleId} className={styles.title}>
        {title}
      </h2>
      <p className={styles.subject}>{subject}</p>
      <ul id={descriptionId} className={styles.impacts}>
        {impacts.map((impact) => (
          <li key={impact}>{impact}</li>
        ))}
      </ul>
      {children}
      {pending && (
        <p className={styles.pendingNote} role="status">
          Đang gửi yêu cầu. Đóng hộp này không hủy thao tác; kết quả sẽ hiện trên trang.
        </p>
      )}
      <div className={styles.actions}>
        <button ref={cancelRef} type="button" className={styles.cancel} onClick={onClose}>
          {pending ? 'Đóng' : cancelLabel}
        </button>
        {/* aria-disabled thay vi disabled: nut giu focus khi dang xu ly, khong roi focus ve body. */}
        <button
          type="button"
          className={tone === 'danger' ? styles.danger : styles.primary}
          disabled={confirmDisabled}
          aria-disabled={pending || confirmDisabled}
          aria-busy={pending}
          onClick={() => {
            if (!pending && !confirmDisabled) onConfirm();
          }}
        >
          {pending ? pendingLabel : confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
