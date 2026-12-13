import { Link, Navigate, useLocation, useParams } from 'react-router-dom';

import { formatDateTime, formatPrice } from '@/core';
import { AdminForbidden, useAuth } from '@/features/account';
import { Empty, ErrorNote, Loading } from '@/ui';

import {
  type AdminCatalogDetail,
  adminCatalogKeys,
  attributeSourceLabel,
  catalogErrorText,
  catalogStatusLabel,
  fitLabel,
  styleNumberLabel,
} from './admin-catalog.api.js';
import styles from './AdminCatalog.module.css';
import { catalogListPath, catalogSearch, parseCatalogQuery } from './catalog-query.js';
import {
  fitSourceLabel,
  ProductContentButton,
  ProductContentFeedback,
  useProductContentAction,
} from './product-content-action.js';
import {
  ProductMediaFeedback,
  ProductMediaSection,
  useProductMediaAction,
} from './product-media-action.js';
import {
  ProductStatusButton,
  ProductStatusFeedback,
  useProductStatusAction,
} from './product-status-action.js';
import {
  AddVariantButton,
  EditVariantButton,
  ProductVariantFeedback,
  useProductVariantAction,
} from './product-variant-action.js';
import { useAdminCatalog } from './use-admin-catalog.js';

export function AdminCatalogDetailPage() {
  const { user, getSessionEpoch } = useAuth();
  const { id = '' } = useParams();
  return <CatalogDetail key={`${user?.id}:${getSessionEpoch()}:${id}`} id={id} />;
}
function CatalogDetail({ id }: { id: string }) {
  const statusAction = useProductStatusAction();
  const contentAction = useProductContentAction();
  const variantAction = useProductVariantAction(id);
  const { user } = useAuth();
  const location = useLocation();
  const query = parseCatalogQuery(location.search);
  const canonical = catalogSearch(query);
  const path = `/admin/products/${encodeURIComponent(id)}`;
  const { result, data, forbidden } = useAdminCatalog<AdminCatalogDetail>(
    adminCatalogKeys.detail(user?.id ?? '', id),
    path,
    canonical === location.search,
  );
  const mediaAction = useProductMediaAction(data);
  if (forbidden) return <AdminForbidden />;
  if (canonical !== location.search) return <Navigate replace to={`${path}${canonical}`} />;
  return (
    <div className={styles.page}>
      <Link className={styles.back} to={catalogListPath(query)}>
        ← Về danh sách sản phẩm
      </Link>
      <ProductStatusFeedback action={statusAction} />
      <ProductContentFeedback action={contentAction} />
      <ProductVariantFeedback action={variantAction} />
      <ProductMediaFeedback action={mediaAction} />
      {result.isPending && <Loading label="Đang tải chi tiết sản phẩm…" />}
      {result.isError && (
        <ErrorNote
          label={catalogErrorText(result.error, 'detail')}
          onRetry={() => void result.refetch()}
        />
      )}
      {data && (
        <>
          <header className={styles.header}>
            <p className={styles.eyebrow}>
              {/* Nhan rieng mot the: e2e admin-product-status tim header theo dung chu nay. */}
              <span>Chi tiết sản phẩm</span>
              {styleNumberLabel(data.styleNumber) && (
                <>
                  {' · '}
                  <span className={styles.styleNo}>{styleNumberLabel(data.styleNumber)}</span>
                </>
              )}
            </p>
            <h1 className={styles.title}>{data.name}</h1>
            <p className={styles.slug}>{data.slug}</p>
            <span className={styles.badge} data-tone={data.isActive ? 'accent' : 'muted'}>
              {catalogStatusLabel(data)}
            </span>
            <div className={styles.actionGroup}>
              <ProductStatusButton product={data} action={statusAction} />
              <ProductContentButton product={data} action={contentAction} />
              <AddVariantButton product={data} action={variantAction} />
            </div>
          </header>
          <div className={styles.detailGrid}>
            <section className={styles.panel} aria-labelledby="catalog-info">
              <h2 id="catalog-info" className={styles.panelTitle}>
                Thông tin sản phẩm
              </h2>
              <dl className={styles.facts}>
                <Fact label="ID">{data.id}</Fact>
                <Fact label="Số hiệu (No.)">
                  {styleNumberLabel(data.styleNumber) ?? 'Chưa đánh số'}
                </Fact>
                <Fact label="Danh mục">
                  {data.category.name}
                  {!data.category.isActive && ' · Đã ẩn'}
                </Fact>
                <Fact label="Thương hiệu">{data.brand?.name ?? 'Chưa có'}</Fact>
                <Fact label="Giá tổng hợp đang lưu">{formatPrice(data.priceFrom)}</Fact>
                <Fact label="Nổi bật">{data.isFeatured ? 'Có' : 'Không'}</Fact>
                <Fact label="Đối tượng">
                  {{ nam: 'Nam', nu: 'Nữ', unisex: 'Unisex' }[data.audience ?? ''] ??
                    'Chưa xác định'}
                </Fact>
                <Fact label="Chất liệu">{data.material ?? 'Chưa có'}</Fact>
                <Fact label="Hướng dẫn bảo quản">{data.careInstructions ?? 'Chưa có'}</Fact>
                <Fact label="Dáng">
                  <span className={styles.sourceLine}>
                    {fitLabel(data.fit)}
                    {fitSourceLabel(data) && (
                      <span className={styles.badge} data-tone="muted">
                        {fitSourceLabel(data)}
                      </span>
                    )}
                  </span>
                </Fact>
                <Fact label="Dịp mặc">
                  {(data.occasions ?? []).length === 0 ? (
                    'Chưa có'
                  ) : (
                    <ul className={styles.occasionList}>
                      {(data.occasions ?? []).map((occasion) => (
                        <li key={occasion.code} className={styles.sourceLine}>
                          {occasion.name}
                          <span className={styles.badge} data-tone="muted">
                            {attributeSourceLabel(occasion.source)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </Fact>
                <Fact label="Nội dung giữ khi nhập lại">
                  {data.adminContentFields.length > 0
                    ? data.adminContentFields
                        .map(
                          (field) =>
                            ({
                              name: 'Tên sản phẩm',
                              description: 'Mô tả',
                              material: 'Chất liệu',
                              careInstructions: 'Hướng dẫn bảo quản',
                              fit: 'Dáng',
                              occasions: 'Dịp mặc',
                            })[field] ?? 'Nội dung khác',
                        )
                        .join(', ')
                    : 'Chưa có trường nào'}
                </Fact>
                <Fact label="Ngày tạo">{formatDateTime(data.createdAt)}</Fact>
                <Fact label="Cập nhật">{formatDateTime(data.updatedAt)}</Fact>
              </dl>
              <p className={styles.hint}>
                Cờ hoạt động và giá tổng hợp không đảm bảo sản phẩm còn hàng hoặc mua được.
              </p>
            </section>
            <section className={styles.panel} aria-labelledby="catalog-description">
              <h2 id="catalog-description" className={styles.panelTitle}>
                Mô tả
              </h2>
              <p className={styles.description}>{data.description ?? 'Chưa có mô tả.'}</p>
            </section>
          </div>
          <section aria-labelledby="catalog-variants" className={styles.section}>
            <h2 id="catalog-variants" className={styles.panelTitle}>
              Biến thể ({data.variants.length})
            </h2>
            {data.variants.length === 0 ? (
              <Empty label="Chưa có biến thể." />
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <caption className="sr-only">Các biến thể, bao gồm biến thể ngừng bán</caption>
                  <thead>
                    <tr>
                      <th scope="col">SKU</th>
                      <th scope="col">Màu / Cỡ</th>
                      <th scope="col">Giá niêm yết</th>
                      <th scope="col">Giá giảm</th>
                      <th scope="col">Cờ hoạt động</th>
                      <th scope="col">Nguồn / Bảo vệ</th>
                      <th scope="col">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.variants.map((variant) => (
                      <tr key={variant.id}>
                        <td data-label="SKU">
                          <span className={styles.sku}>{variant.sku}</span>
                        </td>
                        <td data-label="Màu / Cỡ">
                          {variant.color.name} / {variant.sizeCode}
                        </td>
                        <td data-label="Giá niêm yết">{formatPrice(variant.listPrice)}</td>
                        <td data-label="Giá giảm">
                          {variant.salePrice === null ? 'Không có' : formatPrice(variant.salePrice)}
                        </td>
                        <td data-label="Cờ hoạt động">
                          <span
                            className={styles.badge}
                            data-tone={variant.isActive ? 'accent' : 'muted'}
                          >
                            {variant.isActive ? 'Đang bật' : 'Đã ngừng bán'}
                          </span>
                        </td>
                        <td data-label="Nguồn / Bảo vệ">
                          {variant.isCustom ? 'Tự tạo' : 'Từ nguồn'}
                          {variant.adminManagedFields && variant.adminManagedFields.length > 0 && (
                            <span className={styles.sub}>
                              Khóa: {variant.adminManagedFields.join(', ')}
                            </span>
                          )}
                        </td>
                        <td data-label="Thao tác">
                          <EditVariantButton
                            product={data}
                            variant={variant}
                            action={variantAction}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          <ProductMediaSection product={data} action={mediaAction} />
        </>
      )}
    </div>
  );
}
function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
