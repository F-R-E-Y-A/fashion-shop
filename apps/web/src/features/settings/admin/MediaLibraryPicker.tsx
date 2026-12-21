import { useInfiniteQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';

import styles from './AdminSettingsPage.module.css';

/** Thu muc quan tri lo ra thu vien; trung LIBRARY_FOLDERS cua may chu. */
export type LibraryFolder = 'homepage' | 'product';

export interface LibraryImage {
  key: string;
  url: string;
  thumbnailUrl: string;
  width: number | null;
  height: number | null;
}

export interface LibraryPage {
  items: LibraryImage[];
  nextCursor: string | null;
}

export type LoadLibrary = (
  folder: LibraryFolder,
  cursor: string | null,
  options: { signal: AbortSignal; fresh: boolean },
) => Promise<LibraryPage>;

const FOLDER_LABEL: Record<LibraryFolder, string> = {
  homepage: 'Ảnh trang chủ',
  product: 'Ảnh sản phẩm',
};

/**
 * Luoi chon anh da co tren kho (GET /admin/settings/media-library). Nhanh nho: may chu cache 5 phut,
 * trinh duyet giu ket qua 5 phut, chi tai khi mo hop, moi trang 48 anh vuong 160 px, anh tai luoi.
 */
export function MediaLibraryPicker({
  load,
  queryKeyBase,
  selectedUrl,
  onPick,
  onClose,
}: {
  load: LoadLibrary;
  queryKeyBase: readonly unknown[];
  selectedUrl: string;
  onPick: (url: string) => void;
  onClose: () => void;
}) {
  const [folder, setFolder] = useState<LibraryFolder>('product');
  // Ref, khong phai state: refetch() chay ngay bang queryFn cua lan render truoc, nen state vua dat
  // chua kip vao closure va may chu van tra cache 5 phut. Ref doc gia tri luc goi.
  const fresh = useRef(false);
  const query = useInfiniteQuery({
    queryKey: [...queryKeyBase, 'media-library', folder],
    queryFn: ({ pageParam, signal }) => load(folder, pageParam, { signal, fresh: fresh.current }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    staleTime: 300_000,
    retry: false,
  });
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];

  const reload = () => {
    fresh.current = true;
    void query.refetch().finally(() => {
      fresh.current = false;
    });
  };

  return (
    <div className={styles.libraryPanel} role="dialog" aria-label="Thư viện ảnh">
      <div className={styles.libraryToolbar}>
        <div role="tablist" className={styles.blockControls}>
          {(Object.keys(FOLDER_LABEL) as LibraryFolder[]).map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={folder === key}
              className={folder === key ? styles.libraryTabActive : styles.smallButton}
              onClick={() => setFolder(key)}
            >
              {FOLDER_LABEL[key]}
            </button>
          ))}
        </div>
        <div className={styles.blockControls}>
          <button
            type="button"
            className={styles.smallButton}
            onClick={reload}
            disabled={query.isFetching}
          >
            Tải lại
          </button>
          <button type="button" className={styles.smallButton} onClick={onClose}>
            Đóng
          </button>
        </div>
      </div>

      {query.isPending && <p className={styles.hint}>Đang tải thư viện ảnh…</p>}
      {query.isError && (
        <p className={styles.warningText} role="alert">
          Không tải được thư viện ảnh. Vẫn dán URL ảnh được như cũ.
        </p>
      )}
      {query.isSuccess && items.length === 0 && (
        <p className={styles.hint}>Thư mục này chưa có ảnh nào.</p>
      )}

      {items.length > 0 && (
        <ul className={styles.libraryGrid}>
          {items.map((image) => {
            const active = image.url === selectedUrl;
            return (
              <li key={image.key}>
                <button
                  type="button"
                  className={active ? styles.libraryItemActive : styles.libraryItem}
                  aria-pressed={active}
                  title={image.key}
                  onClick={() => onPick(image.url)}
                >
                  <img
                    src={image.thumbnailUrl}
                    alt={`Ảnh ${image.key.split('/').pop() ?? ''}`}
                    width={80}
                    height={80}
                    loading="lazy"
                    decoding="async"
                  />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {query.hasNextPage && (
        <button
          type="button"
          className={styles.smallButton}
          onClick={() => void query.fetchNextPage()}
          disabled={query.isFetchingNextPage}
        >
          {query.isFetchingNextPage ? 'Đang tải…' : 'Xem thêm ảnh'}
        </button>
      )}
    </div>
  );
}
