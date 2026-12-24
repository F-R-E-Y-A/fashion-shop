import { useQuery } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';

import { shouldRetryAdminQuery, useAdminForbidden, useAuth } from '@/features/account';

import {
  type AdminCatalogDetail,
  type AdminCatalogPage,
  type AdminOccasionOption,
  styleNumberLabel,
} from './admin-catalog.api.js';
import { slugifyCategoryName } from './admin-categories.api.js';
import {
  type AdminLook,
  adminLooksKeys,
  type CreateLookPayload,
  LOOK_AUDIENCE_OPTIONS,
  LOOK_COVER_URL_MAX,
  LOOK_COVER_URL_PATTERN,
  LOOK_MAX_ITEMS,
  LOOK_MIN_ITEMS,
  LOOK_NOTE_MAX,
  LOOK_SLUG_MAX,
  LOOK_SLUG_PATTERN,
  LOOK_SORT_MAX,
  LOOK_TITLE_MAX,
  type LookAudience,
  type LookItemPayload,
  type UpdateLookPayload,
} from './admin-looks.api.js';
import styles from './AdminLooks.module.css';
import { useAdminCatalog } from './use-admin-catalog.js';

export interface LookFormItem {
  productId: string;
  productName: string;
  styleNumber: number | null;
  imageUrl: string | null;
  colorCode: string | null;
  /** false: san pham dang an tren cua hang nen bo khong hien cong khai; null: chua biet. */
  productVisible: boolean | null;
}

export interface LookFormState {
  title: string;
  /** Chi dung khi tao; rong = may chu sinh tu ten. */
  slug: string;
  note: string;
  audience: '' | LookAudience;
  occasionCode: string;
  coverImageUrl: string;
  /** Rong khi tao = may chu xep cuoi. */
  sortOrder: string;
  isActive: boolean;
  items: LookFormItem[];
}

export type LookFormErrors = Partial<
  Record<'title' | 'slug' | 'note' | 'coverImageUrl' | 'sortOrder' | 'items', string>
>;

export function emptyLookForm(): LookFormState {
  return {
    title: '',
    slug: '',
    note: '',
    audience: '',
    occasionCode: '',
    coverImageUrl: '',
    sortOrder: '',
    isActive: true,
    items: [],
  };
}

export function lookToForm(look: AdminLook): LookFormState {
  return {
    title: look.title,
    slug: look.slug,
    note: look.note ?? '',
    audience: look.audience ?? '',
    occasionCode: look.occasion?.code ?? '',
    coverImageUrl: look.coverImageUrl ?? '',
    sortOrder: String(look.sortOrder),
    isActive: look.isActive,
    items: look.items.map((item) => ({
      productId: item.productId,
      productName: item.productName,
      styleNumber: item.styleNumber,
      imageUrl: item.imageUrl,
      colorCode: item.colorCode,
      productVisible: item.productVisible,
    })),
  };
}

export function validateLookForm(form: LookFormState, mode: 'create' | 'edit'): LookFormErrors {
  const errors: LookFormErrors = {};
  const title = form.title.trim();
  if (!title) errors.title = 'Tên bộ không được để trống.';
  else if (title.length > LOOK_TITLE_MAX) errors.title = `Tên bộ tối đa ${LOOK_TITLE_MAX} ký tự.`;
  const slug = form.slug.trim();
  if (mode === 'create' && slug) {
    if (slug.length > LOOK_SLUG_MAX) errors.slug = `Đường dẫn tối đa ${LOOK_SLUG_MAX} ký tự.`;
    else if (!LOOK_SLUG_PATTERN.test(slug)) {
      errors.slug = 'Đường dẫn chỉ gồm chữ thường không dấu, số và gạch ngang.';
    }
  }
  if (form.note.trim().length > LOOK_NOTE_MAX) {
    errors.note = `Ghi chú tối đa ${LOOK_NOTE_MAX} ký tự.`;
  }
  const cover = form.coverImageUrl.trim();
  if (cover.length > LOOK_COVER_URL_MAX) {
    errors.coverImageUrl = `URL ảnh bìa tối đa ${LOOK_COVER_URL_MAX} ký tự.`;
  } else if (cover && !LOOK_COVER_URL_PATTERN.test(cover)) {
    errors.coverImageUrl = 'URL ảnh bìa phải bắt đầu bằng http://, https:// hoặc "/".';
  }
  const sort = form.sortOrder.trim();
  if (mode === 'edit' || sort) {
    const value = /^\d+$/.test(sort) ? Number(sort) : NaN;
    if (!Number.isInteger(value) || value > LOOK_SORT_MAX) {
      errors.sortOrder = `Thứ tự là số nguyên từ 0 đến ${LOOK_SORT_MAX}.`;
    }
  }
  if (form.items.length < LOOK_MIN_ITEMS || form.items.length > LOOK_MAX_ITEMS) {
    errors.items = `Một bộ cần từ ${LOOK_MIN_ITEMS} đến ${LOOK_MAX_ITEMS} món.`;
  }
  return errors;
}

const itemPayload = (items: LookFormItem[]): LookItemPayload[] =>
  items.map((item) => ({ productId: item.productId, colorCode: item.colorCode }));

export function toCreatePayload(form: LookFormState): CreateLookPayload {
  const slug = form.slug.trim();
  const sort = form.sortOrder.trim();
  return {
    title: form.title.trim(),
    ...(slug ? { slug } : {}),
    note: form.note.trim() || null,
    audience: form.audience || null,
    occasionCode: form.occasionCode || null,
    coverImageUrl: form.coverImageUrl.trim() || null,
    ...(sort ? { sortOrder: Number(sort) } : {}),
    isActive: form.isActive,
    items: itemPayload(form.items),
  };
}

/** Chi gui truong khac ban dang xem; `items` gui ca danh sach khi thu tu, mon hay mau doi. */
export function toUpdatePayload(form: LookFormState, look: AdminLook): UpdateLookPayload {
  const next = toCreatePayload({ ...form, slug: '' });
  const items = itemPayload(form.items);
  const sameItems =
    items.length === look.items.length &&
    items.every(
      (item, index) =>
        item.productId === look.items[index]?.productId &&
        item.colorCode === (look.items[index]?.colorCode ?? null),
    );
  return {
    ...(next.title !== look.title ? { title: next.title } : {}),
    ...(next.note !== look.note ? { note: next.note } : {}),
    ...(next.audience !== look.audience ? { audience: next.audience } : {}),
    ...(next.occasionCode !== (look.occasion?.code ?? null)
      ? { occasionCode: next.occasionCode }
      : {}),
    ...(next.coverImageUrl !== look.coverImageUrl ? { coverImageUrl: next.coverImageUrl } : {}),
    ...(next.sortOrder !== look.sortOrder ? { sortOrder: next.sortOrder } : {}),
    ...(next.isActive !== look.isActive ? { isActive: next.isActive } : {}),
    ...(sameItems ? {} : { items }),
    expectedUpdatedAt: look.updatedAt,
  };
}

export function hasLookChanges(payload: UpdateLookPayload): boolean {
  return Object.keys(payload).some((key) => key !== 'expectedUpdatedAt');
}

type FieldKey = Exclude<keyof LookFormState, 'items'>;

export function LookDetailsFields({
  form,
  errors,
  mode,
  occasions,
  occasionsFailed,
  disabled,
  onChange,
}: {
  form: LookFormState;
  errors: LookFormErrors;
  mode: 'create' | 'edit';
  occasions: AdminOccasionOption[] | undefined;
  occasionsFailed: boolean;
  disabled: boolean;
  onChange: <K extends FieldKey>(key: K, value: LookFormState[K]) => void;
}) {
  const occasionOptions = [...(occasions ?? [])];
  // Dip dang gan ma da tat (hoac danh sach chua tai) van hien de khong mat gia tri dang luu.
  if (form.occasionCode && !occasionOptions.some((o) => o.code === form.occasionCode)) {
    occasionOptions.push({ code: form.occasionCode, name: form.occasionCode });
  }
  const derivedSlug = slugifyCategoryName(form.title);
  const cover = form.coverImageUrl.trim();
  const fallbackCover = form.items[0]?.imageUrl ?? null;
  const previewUrl = cover && LOOK_COVER_URL_PATTERN.test(cover) ? cover : fallbackCover;
  const errorText = (key: keyof LookFormErrors) =>
    errors[key] ? (
      <p className={styles.fieldError} role="alert">
        {errors[key]}
      </p>
    ) : null;

  return (
    <div className={styles.formGrid}>
      <label className={`${styles.field} ${styles.full}`}>
        <span>Tên bộ</span>
        <input
          value={form.title}
          maxLength={LOOK_TITLE_MAX}
          disabled={disabled}
          aria-invalid={Boolean(errors.title)}
          placeholder="Ví dụ: Công sở · Nữ 02"
          onChange={(event) => onChange('title', event.target.value)}
        />
        {errorText('title')}
      </label>
      {mode === 'create' ? (
        <label className={`${styles.field} ${styles.full}`}>
          <span>Đường dẫn (không bắt buộc)</span>
          <input
            value={form.slug}
            maxLength={LOOK_SLUG_MAX}
            disabled={disabled}
            aria-invalid={Boolean(errors.slug)}
            placeholder={derivedSlug || 'tu-sinh-tu-ten'}
            onChange={(event) => onChange('slug', event.target.value)}
          />
          <span className={styles.hint}>
            Để trống sẽ tự tạo từ tên
            {derivedSlug ? ` (${derivedSlug}, thêm số nếu trùng)` : ''}. Không đổi được sau khi tạo.
          </span>
          {errorText('slug')}
        </label>
      ) : (
        <div className={`${styles.field} ${styles.full}`}>
          <span>Đường dẫn</span>
          <p className={styles.readonly}>{form.slug}</p>
        </div>
      )}
      <label className={`${styles.field} ${styles.full}`}>
        <span>Ghi chú (không bắt buộc)</span>
        <textarea
          rows={3}
          value={form.note}
          maxLength={LOOK_NOTE_MAX}
          disabled={disabled}
          aria-invalid={Boolean(errors.note)}
          onChange={(event) => onChange('note', event.target.value)}
        />
        {errorText('note')}
      </label>
      <label className={styles.field}>
        <span>Đối tượng</span>
        <select
          value={form.audience}
          disabled={disabled}
          onChange={(event) => onChange('audience', event.target.value as '' | LookAudience)}
        >
          <option value="">Chưa gắn</option>
          {LOOK_AUDIENCE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      <label className={styles.field}>
        <span>Dịp mặc</span>
        <select
          value={form.occasionCode}
          disabled={disabled}
          onChange={(event) => onChange('occasionCode', event.target.value)}
        >
          <option value="">Không gắn dịp</option>
          {occasionOptions.map((option) => (
            <option key={option.code} value={option.code}>
              {option.name}
            </option>
          ))}
        </select>
        {occasionsFailed && (
          <span className={styles.hint}>Không tải được danh sách dịp đang bật.</span>
        )}
      </label>
      <div className={`${styles.field} ${styles.full}`}>
        <label htmlFor="look-cover-url" className={styles.fieldLabel}>
          Ảnh bìa (URL, không bắt buộc)
        </label>
        <div className={styles.coverRow}>
          <span className={styles.coverPreview}>
            {previewUrl ? <img src={previewUrl} alt="" /> : <span>Chưa có ảnh</span>}
          </span>
          <div className={styles.coverInputs}>
            <input
              id="look-cover-url"
              type="url"
              inputMode="url"
              value={form.coverImageUrl}
              maxLength={LOOK_COVER_URL_MAX}
              disabled={disabled}
              aria-invalid={Boolean(errors.coverImageUrl)}
              aria-describedby="look-cover-hint"
              placeholder="https://… hoặc /images/…"
              onChange={(event) => onChange('coverImageUrl', event.target.value)}
            />
            <span id="look-cover-hint" className={styles.hint}>
              Để trống thì cửa hàng dùng ảnh của món đầu tiên trong bộ (ô bên cạnh đang xem trước
              ảnh đó).
            </span>
            {errorText('coverImageUrl')}
          </div>
        </div>
      </div>
      <label className={styles.field}>
        <span>Thứ tự hiển thị</span>
        <input
          type="number"
          min={0}
          max={LOOK_SORT_MAX}
          step={1}
          value={form.sortOrder}
          disabled={disabled}
          aria-invalid={Boolean(errors.sortOrder)}
          placeholder={mode === 'create' ? 'Để trống: xếp cuối' : undefined}
          onChange={(event) => onChange('sortOrder', event.target.value)}
        />
        <span className={styles.hint}>Số nhỏ hiện trước.</span>
        {errorText('sortOrder')}
      </label>
      <div className={styles.field}>
        <span>Trạng thái</span>
        <label className={styles.checkboxField}>
          <input
            type="checkbox"
            checked={form.isActive}
            disabled={disabled}
            onChange={(event) => onChange('isActive', event.target.checked)}
          />
          Bật trên cửa hàng
        </label>
        <span className={styles.hint}>Chỉ hiện công khai khi đang bật và mọi món còn bán.</span>
      </div>
    </div>
  );
}

interface ColorChoice {
  code: string;
  name: string;
}

function useProductColors(productId: string) {
  const { user, authenticatedRequest: request, getSessionEpoch } = useAuth();
  const actor = user?.id ?? '';
  const { forbidden, guardQuery } = useAdminForbidden(actor, getSessionEpoch);
  return useQuery({
    queryKey: adminLooksKeys.productColors(actor, productId),
    queryFn: ({ signal }) =>
      guardQuery(() =>
        request<AdminCatalogDetail>(`/admin/products/${encodeURIComponent(productId)}`, {
          signal,
        }),
      ),
    enabled: Boolean(actor) && !forbidden,
    staleTime: 60_000,
    retry: shouldRetryAdminQuery,
    select: (detail): ColorChoice[] => {
      const seen = new Map<string, ColorChoice>();
      for (const variant of detail.variants) {
        if (!seen.has(variant.color.code)) {
          seen.set(variant.color.code, { code: variant.color.code, name: variant.color.name });
        }
      }
      return [...seen.values()];
    },
  });
}

function LookItemRow({
  item,
  index,
  count,
  disabled,
  onColor,
  onMove,
  onRemove,
}: {
  item: LookFormItem;
  index: number;
  count: number;
  disabled: boolean;
  onColor: (code: string | null) => void;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
}) {
  const colors = useProductColors(item.productId);
  const options = [...(colors.data ?? [])];
  if (item.colorCode && !options.some((color) => color.code === item.colorCode)) {
    options.push({ code: item.colorCode, name: item.colorCode });
  }
  const no = styleNumberLabel(item.styleNumber);
  const selectId = `look-item-color-${item.productId}`;
  return (
    <li className={styles.itemRow}>
      <span className={styles.itemIndex} aria-hidden="true">
        {index + 1}
      </span>
      {item.imageUrl ? (
        <img className={styles.thumb} src={item.imageUrl} alt="" loading="lazy" />
      ) : (
        <span className={styles.noThumb}>Chưa có ảnh</span>
      )}
      <div className={styles.itemText}>
        <span className={styles.itemName}>{item.productName}</span>
        {no && <span className={styles.styleNo}>{no}</span>}
        {item.productVisible === false && (
          <span className={styles.itemWarning}>
            Đang ẩn trên cửa hàng: bộ sẽ không hiện công khai.
          </span>
        )}
      </div>
      <div className={styles.itemColor}>
        <label htmlFor={selectId} className={styles.fieldLabel}>
          Màu gợi ý
        </label>
        <select
          id={selectId}
          value={item.colorCode ?? ''}
          disabled={disabled}
          onChange={(event) => onColor(event.target.value || null)}
        >
          <option value="">Không chọn màu</option>
          {options.map((color) => (
            <option key={color.code} value={color.code}>
              {color.name}
            </option>
          ))}
        </select>
        {colors.isError && <span className={styles.hint}>Không tải được màu của món.</span>}
      </div>
      <div className={styles.itemActions}>
        <button
          type="button"
          className={styles.smallButton}
          disabled={disabled || index === 0}
          aria-label={`Đưa ${item.productName} lên trên`}
          onClick={() => onMove(-1)}
        >
          Lên
        </button>
        <button
          type="button"
          className={styles.smallButton}
          disabled={disabled || index === count - 1}
          aria-label={`Đưa ${item.productName} xuống dưới`}
          onClick={() => onMove(1)}
        >
          Xuống
        </button>
        <button
          type="button"
          className={styles.smallButton}
          disabled={disabled}
          aria-label={`Bỏ ${item.productName} khỏi bộ`}
          onClick={onRemove}
        >
          Bỏ
        </button>
      </div>
    </li>
  );
}

const PICKER_PAGE_SIZE = 8;

function ProductPicker({
  items,
  disabled,
  onAdd,
}: {
  items: LookFormItem[];
  disabled: boolean;
  onAdd: (item: LookFormItem) => void;
}) {
  const { user } = useAuth();
  const [draft, setDraft] = useState('');
  const [query, setQuery] = useState('');
  const params = new URLSearchParams({ q: query, pageSize: String(PICKER_PAGE_SIZE) });
  const { result, data } = useAdminCatalog<AdminCatalogPage>(
    adminLooksKeys.productSearch(user?.id ?? '', query),
    `/admin/products?${params}`,
    query.length > 0,
  );
  const full = items.length >= LOOK_MAX_ITEMS;
  const search = (event: FormEvent) => {
    event.preventDefault();
    setQuery(draft.trim().slice(0, 120));
  };
  return (
    <div className={styles.picker}>
      <form role="search" className={styles.searchForm} onSubmit={search}>
        <label className={styles.searchLabel} htmlFor="look-product-q">
          Thêm món: tên sản phẩm hoặc SKU
        </label>
        <div className={styles.searchRow}>
          <input
            id="look-product-q"
            className={styles.searchInput}
            value={draft}
            maxLength={120}
            disabled={disabled}
            placeholder="Ví dụ: sơ mi nữ"
            onChange={(event) => setDraft(event.target.value)}
          />
          <button className={styles.searchButton} type="submit" disabled={disabled}>
            Tìm
          </button>
        </div>
      </form>
      {full && (
        <p className={styles.hint}>Bộ đã đủ {LOOK_MAX_ITEMS} món; bỏ bớt để thêm món khác.</p>
      )}
      {query && result.isPending && <p className={styles.hint}>Đang tìm sản phẩm…</p>}
      {query && result.isError && (
        <p className={styles.fieldError} role="alert">
          Không tìm được sản phẩm. Kiểm tra kết nối rồi thử lại.
        </p>
      )}
      {data && data.items.length === 0 && (
        <p className={styles.hint}>Không có sản phẩm khớp “{query}”.</p>
      )}
      {data && data.items.length > 0 && (
        <ul className={styles.results} aria-label="Kết quả tìm sản phẩm">
          {data.items.map((product) => {
            const added = items.some((item) => item.productId === product.id);
            const no = styleNumberLabel(product.styleNumber);
            return (
              <li key={product.id} className={styles.resultRow}>
                {product.imageUrl ? (
                  <img className={styles.thumb} src={product.imageUrl} alt="" loading="lazy" />
                ) : (
                  <span className={styles.noThumb}>Chưa có ảnh</span>
                )}
                <div className={styles.itemText}>
                  <span className={styles.itemName}>{product.name}</span>
                  <span className={styles.sub}>
                    {[no, product.category.name, product.isActive ? null : 'Đang ẩn']
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </div>
                <button
                  type="button"
                  className={styles.smallButton}
                  disabled={disabled || added || full}
                  aria-label={added ? `${product.name} đã có trong bộ` : `Thêm ${product.name}`}
                  onClick={() =>
                    onAdd({
                      productId: product.id,
                      productName: product.name,
                      styleNumber: product.styleNumber ?? null,
                      imageUrl: product.imageUrl,
                      colorCode: null,
                      productVisible: product.isActive && product.category.isActive,
                    })
                  }
                >
                  {added ? 'Đã có' : 'Thêm'}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function LookItemsEditor({
  items,
  error,
  disabled,
  onChange,
}: {
  items: LookFormItem[];
  error?: string;
  disabled: boolean;
  onChange: (items: LookFormItem[]) => void;
}) {
  const move = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    const [moved] = next.splice(index, 1);
    if (moved) next.splice(target, 0, moved);
    onChange(next);
  };
  return (
    <div className={styles.itemsEditor}>
      <p className={styles.hint}>
        Một bộ cần {LOOK_MIN_ITEMS}–{LOOK_MAX_ITEMS} món, mỗi sản phẩm một lần. Thứ tự ở đây là thứ
        tự trên cửa hàng; màu gợi ý đổi ảnh của món trong bộ.
      </p>
      {items.length === 0 ? (
        <p className={styles.emptyItems}>Chưa có món nào. Tìm sản phẩm bên dưới để thêm.</p>
      ) : (
        <ol className={styles.itemList} aria-label="Các món trong bộ">
          {items.map((item, index) => (
            <LookItemRow
              key={item.productId}
              item={item}
              index={index}
              count={items.length}
              disabled={disabled}
              onColor={(colorCode) =>
                onChange(items.map((it, i) => (i === index ? { ...it, colorCode } : it)))
              }
              onMove={(direction) => move(index, direction)}
              onRemove={() => onChange(items.filter((_, i) => i !== index))}
            />
          ))}
        </ol>
      )}
      {error && (
        <p className={styles.fieldError} role="alert">
          {error}
        </p>
      )}
      <ProductPicker
        items={items}
        disabled={disabled}
        onAdd={(item) => onChange([...items, item])}
      />
    </div>
  );
}
