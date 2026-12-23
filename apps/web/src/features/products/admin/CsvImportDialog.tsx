import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type ChangeEvent, useState } from 'react';

import { ApiError, classifyRequestError } from '@/core';
import { useAdminForbidden, useAuth } from '@/features/account';

import { adminCatalogKeys, type ImportProductsCsvResult } from './admin-catalog.api.js';
import styles from './AdminCatalog.module.css';

const CSV_TEMPLATE = [
  'name,slug,category_slug,sku,color_code,size_code,list_price,sale_price,is_active,stock',
  'Áo thun cơ bản,ao-thun-co-ban,ao-thun,SKU-DEMO-001,BLK,M,250000,199000,true,20',
].join('\n');

export function CsvImportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user, authenticatedRequest: request, getSessionEpoch } = useAuth();
  const queryClient = useQueryClient();
  const { markForbidden } = useAdminForbidden(user?.id ?? '', getSessionEpoch);

  const [csv, setCsv] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [result, setResult] = useState<ImportProductsCsvResult | null>(null);

  const mutation = useMutation({
    mutationFn: (dryRun: boolean) =>
      request<ImportProductsCsvResult>('/admin/products/import-csv', {
        method: 'POST',
        body: { csv, dryRun },
      }),
    onMutate: () => {
      setErrorText(null);
    },
    onSuccess: (data) => {
      setErrorText(null);
      setResult(data);
      if (!data.dryRun && (data.createdCount > 0 || data.updatedCount > 0)) {
        void queryClient.invalidateQueries({ queryKey: adminCatalogKeys.all(user?.id ?? '') });
      }
    },
    onError: (err) => {
      setResult(null);
      if (classifyRequestError(err, 'mutation') === 'forbidden') {
        markForbidden();
        onClose();
        return;
      }
      setErrorText(
        err instanceof ApiError && err.message
          ? err.message
          : 'Không thể xử lý tệp CSV. Kiểm tra định dạng và thử lại.',
      );
    },
  });

  if (!open) return null;

  const onFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > 1_000_000) {
      setFileName(file.name);
      setCsv('');
      setResult(null);
      setErrorText('Tệp CSV vượt quá giới hạn 1MB.');
      return;
    }
    setFileName(file.name);
    setCsv('');
    setErrorText(null);
    setResult(null);
    const text = await file.text();
    setCsv(text);
  };

  const downloadTemplate = () => {
    const blob = new Blob([`\uFEFF${CSV_TEMPLATE}\n`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'products-import-template.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1_000);
  };

  return (
    <div
      className={styles.modalBackdrop}
      role="dialog"
      aria-modal="true"
      aria-labelledby="csv-import-title"
    >
      <div className={styles.modalCard}>
        <div className={styles.modalHeader}>
          <h2 id="csv-import-title" className={styles.modalTitle}>
            Nhập sản phẩm từ CSV
          </h2>
          <button type="button" className={styles.linkBtn} onClick={onClose}>
            Đóng
          </button>
        </div>
        <p className={styles.hint}>
          Cột bắt buộc:{' '}
          <code>name, slug, category_slug, sku, color_code, size_code, list_price</code>. Tùy chọn:{' '}
          <code>sale_price, brand_slug, description, material, is_active, stock</code>.
        </p>
        <div className={styles.csvActions}>
          <label className={styles.secondaryBtn}>
            Chọn tệp .csv
            <input
              type="file"
              accept=".csv,text/csv"
              className={styles.fileInput}
              onChange={(e) => void onFileChange(e)}
            />
          </label>
          <button type="button" className={styles.secondaryBtn} onClick={downloadTemplate}>
            Tải mẫu CSV
          </button>
          {fileName && <span className={styles.sub}>Đã chọn: {fileName}</span>}
        </div>
        <label className={styles.bulkField}>
          <span>Nội dung CSV (có thể dán trực tiếp để kiểm tra nhanh)</span>
          <textarea
            className={styles.csvTextarea}
            rows={6}
            value={csv}
            onChange={(e) => {
              setCsv(e.target.value);
              setErrorText(null);
              setResult(null);
            }}
            placeholder={CSV_TEMPLATE}
          />
        </label>

        {errorText && (
          <p role="alert" className={styles.fieldError}>
            {errorText}
          </p>
        )}

        <div className={styles.csvActions}>
          <button
            type="button"
            className={styles.secondaryBtn}
            disabled={!csv.trim() || mutation.isPending}
            onClick={() => mutation.mutate(true)}
          >
            {mutation.isPending ? 'Đang kiểm tra…' : 'Kiểm tra trước (Dry-run)'}
          </button>
          <button
            type="button"
            className={styles.primaryBtn}
            disabled={!csv.trim() || mutation.isPending}
            onClick={() => mutation.mutate(false)}
          >
            {mutation.isPending ? 'Đang nhập…' : 'Nhập dữ liệu thật'}
          </button>
        </div>

        {result && (
          <div className={styles.csvResult} role="status">
            <p>
              <strong>
                {result.dryRun ? 'Kết quả xem trước (chưa ghi DB):' : 'Đã hoàn tất nhập CSV:'}
              </strong>{' '}
              Tổng {result.totalRows} dòng · Tạo mới {result.createdCount} · Cập nhật{' '}
              {result.updatedCount} · Lỗi {result.errorCount}
            </p>
            <div className={styles.csvResultTableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Dòng</th>
                    <th scope="col">Slug</th>
                    <th scope="col">SKU</th>
                    <th scope="col">Kết quả</th>
                    <th scope="col">Chi tiết</th>
                  </tr>
                </thead>
                <tbody>
                  {result.results.map((row) => (
                    <tr key={`${row.rowNumber}:${row.sku}`}>
                      <td data-label="Dòng">{row.rowNumber}</td>
                      <td data-label="Slug">{row.slug || '—'}</td>
                      <td data-label="SKU">{row.sku || '—'}</td>
                      <td data-label="Kết quả">
                        <span
                          className={styles.badge}
                          data-tone={row.status === 'error' ? 'muted' : 'accent'}
                        >
                          {row.status === 'created'
                            ? 'Tạo mới'
                            : row.status === 'updated'
                              ? 'Cập nhật'
                              : 'Lỗi'}
                        </span>
                      </td>
                      <td data-label="Chi tiết">{row.message ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
