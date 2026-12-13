import { SearchIcon } from '@/ui';

import { CloseIcon } from '../components/icons.js';
import styles from './SearchForm.module.css';

/**
 * O tim trong danh sach dang xem, nam trong thanh cong cu canh nut Loc: giu cau hien tai, gui lai
 * duoc; de trong roi Enter (hoac bam nut xoa) la bo tu khoa.
 */
export function SearchForm({
  q,
  onSubmit,
  label = 'Tìm sản phẩm',
  placeholder = 'Tìm theo tên, màu, giá',
}: {
  q: string;
  onSubmit: (q: string) => void;
  label?: string;
  placeholder?: string;
}) {
  return (
    <form
      className={styles.form}
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(String(new FormData(event.currentTarget).get('q') ?? '').trim());
      }}
    >
      <label htmlFor="search-page-q" className="sr-only">
        {label}
      </label>
      <button type="submit" className={styles.submit} aria-label="Tìm">
        <SearchIcon />
      </button>
      <input
        // Doi key khi cau doi tu ngoai (bo chip) de o nhap hien dung cau moi.
        key={q}
        id="search-page-q"
        name="q"
        type="search"
        autoComplete="off"
        enterKeyHint="search"
        maxLength={120}
        defaultValue={q}
        placeholder={placeholder}
      />
      {q && (
        <button
          type="button"
          className={styles.clear}
          aria-label="Xoá từ khoá"
          onClick={() => onSubmit('')}
        >
          <CloseIcon size={14} />
        </button>
      )}
    </form>
  );
}
