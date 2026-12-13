import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type ChangeEvent, useEffect, useRef, useState } from 'react';

import {
  ApiError,
  apiGet,
  classifyRequestError,
  postExternalForm,
  rateLimitedMessage,
  shouldRetryRequest,
} from '@/core';
import {
  adminAccessGeneration,
  SessionChangedError,
  useAdminForbidden,
  useAuth,
} from '@/features/account';

import {
  adminCatalogKeys,
  type UploadConfigResponse,
  type UploadTicketResponse,
} from './admin-catalog.api.js';
import {
  CATEGORY_IMAGE_ALT_MAX,
  CATEGORY_IMAGE_URL_MAX,
  CATEGORY_IMAGE_URL_REGEX,
} from './admin-categories.api.js';
import styles from './AdminCategories.module.css';

export interface CategoryImageErrors {
  imageUrl?: string;
  imageAlt?: string;
}

/** Anh vua tai len kho anh, chua luu: `key` gui len may chu, `previewUrl` chi de xem truoc. */
export interface UploadedCategoryImage {
  key: string;
  previewUrl: string;
}

/** Kiem tra o anh danh muc truoc khi gui, cung luat voi UpdateCategoryDto (ADR-216). */
export function validateCategoryImage(url: string, alt: string): CategoryImageErrors {
  const errors: CategoryImageErrors = {};
  const trimmedUrl = url.trim();
  if (trimmedUrl.length > CATEGORY_IMAGE_URL_MAX) {
    errors.imageUrl = `URL ảnh dài tối đa ${CATEGORY_IMAGE_URL_MAX} ký tự.`;
  } else if (trimmedUrl && !CATEGORY_IMAGE_URL_REGEX.test(trimmedUrl)) {
    errors.imageUrl = 'URL ảnh phải bắt đầu bằng http://, https:// hoặc "/".';
  }
  if (alt.trim().length > CATEGORY_IMAGE_ALT_MAX) {
    errors.imageAlt = `Mô tả ảnh dài tối đa ${CATEGORY_IMAGE_ALT_MAX} ký tự.`;
  }
  return errors;
}

const PHOTO_EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

function uploadProblem(file: File, config: UploadConfigResponse): string | null {
  const ext = PHOTO_EXTENSIONS[file.type];
  const allowed = config.formats.map((format) => format.toLowerCase());
  if (!ext || (!allowed.includes(ext) && !(ext === 'jpg' && allowed.includes('jpeg')))) {
    return 'Chỉ nhận ảnh JPG, PNG hoặc WebP.';
  }
  if (file.size > config.maxBytes) {
    return `Ảnh vượt quá ${Math.round(config.maxBytes / 1024 / 1024)} MB.`;
  }
  return null;
}

function localPreview(file: File): string {
  try {
    return URL.createObjectURL(file);
  } catch {
    return '';
  }
}

/**
 * Tai anh danh muc bang phieu anh quan tri cua san pham (`POST /admin/products/upload-tickets`),
 * cung luong voi product-media-action: may chu kiem `imageKey` luc luu (UpdateCategoryDto, ADR-218).
 * Ket qua cua phien cu hay sau 403 bi bo qua.
 */
function useCategoryImageUpload() {
  const client = useQueryClient();
  const { user, authenticatedRequest: request, getSessionEpoch } = useAuth();
  const actor = user?.id ?? '';
  const { forbidden, markForbidden } = useAdminForbidden(actor, getSessionEpoch);
  const config = useQuery<UploadConfigResponse>({
    queryKey: adminCatalogKeys.uploadConfig(actor),
    queryFn: ({ signal }) => apiGet<UploadConfigResponse>('/uploads/config', undefined, { signal }),
    enabled: Boolean(actor) && !forbidden,
    staleTime: 5 * 60_000,
    retry: shouldRetryRequest,
  });
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const upload = async (file: File): Promise<UploadedCategoryImage | null> => {
    if (!config.data) return null;
    const problem = uploadProblem(file, config.data);
    if (problem) {
      setError(problem);
      return null;
    }
    const epoch = getSessionEpoch();
    const access = adminAccessGeneration(client, actor);
    const current = () =>
      mounted.current &&
      epoch === getSessionEpoch() &&
      access === adminAccessGeneration(client, actor);
    setError(null);
    setUploading(true);
    try {
      const ticket = await request<UploadTicketResponse>('/admin/products/upload-tickets', {
        method: 'POST',
        body: {},
      });
      if (!current()) return null;
      const form = new FormData();
      for (const [key, value] of Object.entries(ticket.fields)) form.append(key, value);
      form.append('file', file);
      const stored = await postExternalForm<{ secure_url?: string; url?: string } | null>(
        ticket.uploadUrl,
        form,
      );
      if (!current()) return null;
      return {
        key: ticket.key,
        previewUrl: stored?.secure_url || stored?.url || localPreview(file),
      };
    } catch (err) {
      if (err instanceof SessionChangedError || !current()) return null;
      if (classifyRequestError(err, 'mutation') === 'forbidden') {
        markForbidden();
        return null;
      }
      setError(
        err instanceof ApiError && err.body.code === 'UPLOADS_DISABLED'
          ? 'Máy chủ chưa cấu hình kho ảnh.'
          : err instanceof ApiError && err.body.statusCode === 429
            ? rateLimitedMessage(err)
            : 'Không tải được ảnh lên kho ảnh. Kiểm tra kết nối rồi thử lại.',
      );
      return null;
    } finally {
      if (mounted.current) setUploading(false);
    }
  };

  return {
    enabled: config.data?.enabled === true && !config.isError,
    known: Boolean(config.data) || config.isError,
    uploading,
    error,
    upload,
  };
}

/**
 * O "Anh o danh muc": nhap URL hoac tai anh len, mo ta anh, xem truoc khung 4:5 va xoa anh. Chi sua
 * ban nhap; trang sua danh muc gui `imageUrl` (hoac `imageKey` cua anh vua tai) cung nut Luu.
 */
export function CategoryImageField({
  imageUrl,
  imageAlt,
  categoryName,
  disabled,
  errors,
  uploaded,
  onUploaded,
  onUrlChange,
  onAltChange,
  onClear,
}: {
  imageUrl: string;
  imageAlt: string;
  categoryName: string;
  disabled: boolean;
  errors: CategoryImageErrors;
  uploaded: UploadedCategoryImage | null;
  onUploaded: (image: UploadedCategoryImage) => void;
  onUrlChange: (value: string) => void;
  onAltChange: (value: string) => void;
  onClear: () => void;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const uploader = useCategoryImageUpload();
  const previewUrl = uploaded ? uploaded.previewUrl : imageUrl.trim();
  const canPreview =
    Boolean(previewUrl) && (Boolean(uploaded) || CATEGORY_IMAGE_URL_REGEX.test(previewUrl));
  const failed = canPreview && failedUrl === previewUrl;
  const hasImage = Boolean(uploaded) || Boolean(previewUrl);

  const pickFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const image = await uploader.upload(file);
    if (image) onUploaded(image);
  };

  return (
    <fieldset className={`${styles.formFieldFull} ${styles.imageEditor}`}>
      <legend className={styles.formLabel}>Ảnh ô danh mục</legend>
      <div className={styles.imagePreview} data-testid="category-image-preview">
        {canPreview && !failed ? (
          <img
            key={previewUrl}
            src={previewUrl}
            alt={imageAlt.trim() || categoryName}
            onError={() => setFailedUrl(previewUrl)}
          />
        ) : (
          <span className={styles.imagePreviewEmpty}>
            {uploaded
              ? 'Đã tải ảnh lên, chưa xem trước được.'
              : failed
                ? 'Không tải được ảnh từ URL này.'
                : previewUrl
                  ? 'URL chưa hợp lệ.'
                  : 'Chưa có ảnh riêng'}
          </span>
        )}
      </div>
      <div className={styles.imageInputs}>
        <div className={styles.formField}>
          <label htmlFor="edit-category-image-url" className={styles.formLabel}>
            URL ảnh
          </label>
          <input
            id="edit-category-image-url"
            type="url"
            inputMode="url"
            className={styles.formInput}
            value={imageUrl}
            maxLength={CATEGORY_IMAGE_URL_MAX}
            placeholder={uploaded ? 'Đang dùng ảnh vừa tải lên' : 'https://… hoặc /images/…'}
            disabled={disabled}
            aria-invalid={Boolean(errors.imageUrl)}
            aria-describedby="edit-category-image-hint"
            onChange={(e) => onUrlChange(e.target.value)}
          />
          {errors.imageUrl && (
            <p className={styles.formError} role="alert">
              {errors.imageUrl}
            </p>
          )}
        </div>
        <div className={styles.formField}>
          <label htmlFor="edit-category-image-alt" className={styles.formLabel}>
            Mô tả ảnh
          </label>
          <input
            id="edit-category-image-alt"
            className={styles.formInput}
            value={imageAlt}
            maxLength={CATEGORY_IMAGE_ALT_MAX}
            placeholder={categoryName}
            disabled={disabled || !hasImage}
            aria-invalid={Boolean(errors.imageAlt)}
            onChange={(e) => onAltChange(e.target.value)}
          />
          {errors.imageAlt && (
            <p className={styles.formError} role="alert">
              {errors.imageAlt}
            </p>
          )}
        </div>
        <p id="edit-category-image-hint" className={styles.formHint}>
          {uploaded
            ? 'Ảnh vừa tải lên: máy chủ kiểm ảnh và áp dụng khi bấm Lưu thay đổi. Nhập URL sẽ thay ảnh này.'
            : 'Khung 4:5 trên trang chủ. Để trống thì trang chủ dùng ảnh người mẫu của món bán chạy trong danh mục. Thay đổi chỉ áp dụng sau khi bấm Lưu thay đổi.'}
        </p>
        {uploader.error && (
          <p className={styles.formError} role="alert">
            {uploader.error}
          </p>
        )}
        <div className={styles.imageActions}>
          {uploader.enabled && (
            <>
              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                tabIndex={-1}
                aria-label="Chọn tệp ảnh ô danh mục để tải lên"
                disabled={disabled || uploader.uploading}
                onChange={(e) => void pickFile(e)}
              />
              <button
                type="button"
                className={styles.secondaryBtn}
                disabled={disabled || uploader.uploading}
                onClick={() => fileRef.current?.click()}
              >
                {uploader.uploading ? 'Đang tải ảnh…' : 'Tải ảnh lên'}
              </button>
            </>
          )}
          <button
            type="button"
            className={styles.secondaryBtn}
            disabled={disabled || uploader.uploading || (!imageUrl && !imageAlt && !uploaded)}
            onClick={onClear}
          >
            Xoá ảnh
          </button>
        </div>
        {uploader.known && !uploader.enabled && (
          <p className={styles.formHint}>Máy chủ chưa bật kho ảnh nên chỉ nhập được URL ảnh.</p>
        )}
      </div>
    </fieldset>
  );
}
