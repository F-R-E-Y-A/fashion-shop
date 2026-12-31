import { type KeyboardEvent, useEffect, useId, useMemo, useRef, useState } from 'react';

import styles from './Combobox.module.css';

export interface ComboboxOption {
  value: string;
  label: string;
}

interface ComboboxProps {
  /** Khop voi htmlFor cua nhan ben ngoai: danh sach khong duoc nam trong <label>. */
  id: string;
  /** Ten danh sach cho trinh doc man hinh, thuong trung voi nhan cua o. */
  label: string;
  options: readonly ComboboxOption[];
  value: string;
  onChange(value: string): void;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  /** Tien to bo qua khi so khop (chuoi da bo dau, chu thuong), vd "phuong ", "xa ". */
  ignorePrefix?: RegExp;
  emptyText?: string;
  'aria-invalid'?: true;
  'aria-describedby'?: string;
}

const MARKS = /\p{M}/gu;
/** Chu thuong, bo dau, "đ" thanh "d": go khong dau van tim thay. */
const fold = (text: string) =>
  text.toLowerCase().normalize('NFD').replace(MARKS, '').replace(/đ/g, 'd').trim();

/**
 * Loc theo dau tu, khong phan biet dau; ten bat dau bang chuoi go dung truoc. Khach moi go tien to
 * ("phuong") thi chua co ten nao khop: khi do giu cac muc co nhan bat dau bang chuoi go.
 */
export function filterOptions(
  options: readonly ComboboxOption[],
  query: string,
  ignorePrefix?: RegExp,
): readonly ComboboxOption[] {
  const folded = fold(query);
  if (!folded) return options;
  const strip = (text: string) => (ignorePrefix ? text.replace(ignorePrefix, '') : text);
  const needle = strip(folded);
  const starts: ComboboxOption[] = [];
  const inside: ComboboxOption[] = [];
  for (const option of options) {
    const name = strip(fold(option.label));
    if (name.startsWith(needle)) starts.push(option);
    else if (` ${name}`.includes(` ${needle}`)) inside.push(option);
  }
  if (starts.length || inside.length) return [...starts, ...inside];
  return options.filter((option) => fold(option.label).startsWith(folded));
}

/**
 * O chon co go de tim (mau combobox cua WAI-ARIA). Danh sach nam ngay duoi o va tu cuon, khong tran
 * man hinh nhu <select> cua he dieu hanh khi co hang tram muc.
 */
export function Combobox({
  id,
  label,
  options,
  value,
  onChange,
  placeholder,
  disabled = false,
  required = false,
  ignorePrefix,
  emptyText = 'Không tìm thấy. Thử gõ tên khác.',
  ...aria
}: ComboboxProps) {
  const listId = useId();
  const listRef = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  /** null: khach chua go gi, o hien ten muc dang chon. */
  const [query, setQuery] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const selected = options.find((option) => option.value === value);
  const matches = useMemo(
    () => filterOptions(options, query ?? '', ignorePrefix),
    [options, query, ignorePrefix],
  );
  const expanded = open && !disabled;
  const activeOption = expanded ? matches[active] : undefined;

  useEffect(() => {
    if (!expanded) return;
    // jsdom khong co scrollIntoView.
    listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView?.({ block: 'nearest' });
  }, [expanded, active, matches]);

  const show = () => {
    if (disabled || open) return;
    const index = query === null ? options.findIndex((option) => option.value === value) : 0;
    setActive(Math.max(0, index));
    setOpen(true);
  };
  const close = () => {
    setOpen(false);
    setQuery(null);
  };
  const choose = (option: ComboboxOption) => {
    if (option.value !== value) onChange(option.value);
    close();
  };

  const onBlur = () => {
    if (query !== null) {
      const typed = fold(query);
      const exact = matches.find((option) => fold(option.label) === typed);
      if (!typed) {
        if (value) onChange('');
      } else if (exact ?? matches.length === 1) {
        choose(exact ?? matches[0]!);
        return;
      }
    }
    close();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // Dang go bo dau tieng Viet: Enter va mui ten la cua bo go.
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!expanded) return show();
      if (!matches.length) return;
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((current) => (current + step + matches.length) % matches.length);
    } else if (event.key === 'Enter' && expanded) {
      event.preventDefault();
      if (activeOption) choose(activeOption);
    } else if (event.key === 'Escape' && expanded) {
      event.stopPropagation();
      close();
    }
  };

  return (
    <div className={styles.root}>
      <input
        {...aria}
        id={id}
        className={styles.input}
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={listId}
        aria-activedescendant={activeOption ? `${listId}-${active}` : undefined}
        autoComplete="off"
        spellCheck={false}
        value={query ?? selected?.label ?? ''}
        placeholder={placeholder}
        disabled={disabled}
        required={required}
        onFocus={(event) => event.currentTarget.select()}
        onClick={show}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
          setOpen(true);
        }}
        onKeyDown={onKeyDown}
        onBlur={onBlur}
      />
      {expanded && (
        // Giu focus o o nhap khi bam vao danh sach hay keo thanh cuon.
        <div className={styles.popup} onMouseDown={(event) => event.preventDefault()}>
          <ul ref={listRef} id={listId} className={styles.list} role="listbox" aria-label={label}>
            {matches.map((option, index) => (
              <li
                key={option.value}
                id={`${listId}-${index}`}
                className={styles.option}
                role="option"
                aria-selected={option.value === value}
                data-active={index === active}
                onClick={() => choose(option)}
              >
                {option.label}
              </li>
            ))}
          </ul>
          {matches.length === 0 && (
            <p className={styles.empty} role="status">
              {emptyText}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
