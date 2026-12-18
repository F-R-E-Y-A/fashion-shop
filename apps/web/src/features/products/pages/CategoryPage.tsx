import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';

import { ApiError, pageTitle } from '@/core';
import { Empty, ErrorNote, Pager, SkeletonGrid } from '@/ui';

import {
  categoryKeys,
  getCategories,
  getCategory,
  listProducts,
  type ListProductsParams,
  productKeys,
  type ProductSort,
} from '../api/index.js';
import { CategoryChips } from '../components/CategoryChips.js';
import { ListHead } from '../components/ListHead.js';
import { ProductGrid } from '../components/ProductGrid.js';
import { SortSelect } from '../components/SortSelect.js';
import { activeFilters } from '../filters/active-filters.js';
import { AudienceShortcuts } from '../filters/AudienceShortcuts.js';
import { FilteredResults, FilterToggle } from '../filters/FilteredResults.js';
import { FilterPanel } from '../filters/FilterPanel.js';
import { useFilterSheet } from '../filters/useFilterSheet.js';
import { countActiveFilters, patchCatalogParams } from '../lib/catalog-params.js';
import { useCatalogUrl } from '../lib/useCatalogUrl.js';
import { InterpretationChips } from '../search/InterpretationChips.js';
import { MIN_QUERY_LENGTH } from '../search/search-content.js';
import { SearchForm } from '../search/SearchForm.js';
import styles from './CategoryPage.module.css';

const PAGE_SIZE = 20;
const FILTERS_ID = 'category-filters';
/** Y do cau tim sinh ra ma bo loc cung the hien (dem vao so tren nut Loc), nhu trang tim kiem. */
const FILTER_CHIP_KINDS = new Set(['category', 'color', 'size', 'audience', 'price']);

export function CategoryPage() {
  const { slug = '' } = useParams();
  const [params, setParams] = useCatalogUrl();
  const { sheetOpen, openSheet, closeSheet, attachToggle } = useFilterSheet();
  // Tim tai cho trong danh muc: cau `q` nam tren URL cua trang nay, gui `search` kem `categorySlug`.
  // May chu tu choi cau duoi 2 ky tu; nguoi dung chua go xong thi chua gui.
  const q = params.q.length >= MIN_QUERY_LENGTH ? params.q : undefined;
  // Khong co cau tim thi khong co "Lien quan nhat": mac dinh moi nhat.
  const askedSort = params.sort === 'relevance' && !q ? null : params.sort;

  const category = useQuery({
    queryKey: categoryKeys.detail(slug),
    queryFn: () => getCategory(slug),
    enabled: Boolean(slug),
    placeholderData: keepPreviousData,
  });
  const rootSlug = category.data?.breadcrumb[0]?.slug ?? '';
  const root = useQuery({
    queryKey: categoryKeys.detail(rootSlug),
    queryFn: () => getCategory(rootSlug),
    enabled: Boolean(rootSlug) && rootSlug !== slug,
  });
  const tree = useQuery({ queryKey: categoryKeys.tree(), queryFn: getCategories });
  const listParams = useMemo<ListProductsParams>(
    () => ({
      categorySlug: slug,
      search: q,
      audience: params.audience ?? undefined,
      colors: params.colors.length ? params.colors : undefined,
      sizes: params.sizes.length ? params.sizes : undefined,
      materials: params.materials.length ? params.materials : undefined,
      fits: params.fits.length ? params.fits : undefined,
      occasions: params.occasions.length ? params.occasions : undefined,
      styles: params.styles.length ? params.styles : undefined,
      minPrice: params.minPrice ?? undefined,
      maxPrice: params.maxPrice ?? undefined,
      // Co cau tim ma chua chon sap xep: de may chu xep lien quan nhat.
      sort: askedSort ?? (q ? undefined : 'featured'),
      page: params.page,
      pageSize: PAGE_SIZE,
      facets: true,
    }),
    [slug, q, params, askedSort],
  );
  const products = useQuery({
    queryKey: productKeys.list(listParams),
    // Nhu trang tim kiem: chi lan tai dau cua mot cau moi ghi vao nhat ky tim kiem.
    queryFn: ({ client, queryKey }) =>
      listProducts(
        q ? { ...listParams, log: client.getQueryData(queryKey) === undefined } : listParams,
      ),
    enabled: Boolean(slug),
    placeholderData: keepPreviousData,
  });
  const interpretation = q ? products.data?.interpretation : undefined;

  /** Loc dung MOT mau (ke ca mau doc ra tu cau tim) / MOT co: card gan deep-link de trang chi tiet
   *  mo san bien the do. Nhieu lua chon cung luc thi khong gan: khong doan thay nguoi dung. Dat
   *  tren dau component vi phia duoi co early return (luat hook phai chay cung thu tu moi render). */
  const variantQuery = useMemo(() => {
    const colorSet = new Set([...params.colors, ...(interpretation?.colorFamilies ?? [])]);
    const sp = new URLSearchParams();
    if (colorSet.size === 1) sp.set('color', [...colorSet][0]);
    if (params.sizes.length === 1) sp.set('size', params.sizes[0]);
    const qs = sp.toString();
    return qs ? `?${qs}` : undefined;
  }, [params.colors, params.sizes, interpretation]);

  if (category.isPending)
    return (
      <div className={styles.page}>
        <SkeletonGrid count={8} />
      </div>
    );
  if (category.isError) {
    const missing = category.error instanceof ApiError && category.error.body.statusCode === 404;
    return missing ? (
      <div className={styles.missing}>
        <h1 className={styles.missingTitle}>Không tìm thấy danh mục</h1>
        <Link className={styles.back} to="/">
          Về trang chủ
        </Link>
      </div>
    ) : (
      <div className={styles.error}>
        <ErrorNote label="Không tải được danh mục." onRetry={() => void category.refetch()} />
      </div>
    );
  }

  const rootCategory = rootSlug === slug ? category.data : root.data;
  const breadcrumb = [
    { name: 'Trang chủ', to: '/' },
    ...category.data.breadcrumb.map((item, index, arr) => ({
      name: item.name,
      to: index === arr.length - 1 ? undefined : `/danh-muc/${item.slug}`,
    })),
  ];
  const data = products.isError ? undefined : products.data;
  // Danh muc da nam tren duong dan, khong tinh la bo loc cua trang nay.
  const filterParams = { ...params, categories: [] };
  const filterCount =
    countActiveFilters(filterParams) +
    (interpretation?.chips.filter((chip) => FILTER_CHIP_KINDS.has(chip.kind)).length ?? 0);
  const filters = activeFilters(filterParams, data?.facets);
  const sort: ProductSort = askedSort ?? interpretation?.sort ?? (q ? 'relevance' : 'featured');
  const terms = interpretation?.termGroups.flat();
  // Tong mon cua danh muc goc cho chip "Tat ca": lay tu cay danh muc (header da tai san).
  const rootCount = Array.isArray(tree.data)
    ? tree.data.find((node) => node.slug === rootSlug)?.productCount
    : undefined;
  /** Xoa ca cau tim lan bo loc, giu sap xep. */
  const clearAll = () =>
    setParams(
      patchCatalogParams(params, {
        q: '',
        audience: null,
        colors: [],
        sizes: [],
        materials: [],
        fits: [],
        occasions: [],
        styles: [],
        minPrice: null,
        maxPrice: null,
      }),
    );

  return (
    <div className={styles.page}>
      <title>{pageTitle(category.data.name)}</title>
      <ListHead
        breadcrumb={breadcrumb}
        title={category.data.name.toUpperCase()}
        count={data ? `${data.total} sản phẩm` : '\u00A0'}
        countLive={Boolean(q)}
      >
        {rootCategory && (
          <CategoryChips root={rootCategory} activeSlug={slug} rootCount={rootCount} />
        )}
      </ListHead>
      <FilteredResults
        panel={
          <FilterPanel
            id={FILTERS_ID}
            facets={data?.facets}
            interpretation={interpretation}
            params={params}
            total={data?.total}
            activeCount={filterCount}
            sheetOpen={sheetOpen}
            onCloseSheet={closeSheet}
            onChange={setParams}
            onClear={clearAll}
            showCategories={false}
          />
        }
        toggle={
          <FilterToggle
            ref={attachToggle}
            count={filterCount}
            expanded={sheetOpen}
            controls={FILTERS_ID}
            onClick={openSheet}
          />
        }
        search={
          <SearchForm
            q={params.q}
            label={`Tìm trong ${category.data.name}`}
            placeholder={`Tìm trong ${category.data.name.toLowerCase()}`}
            onSubmit={(next) => setParams(patchCatalogParams(params, { q: next }))}
          />
        }
        shortcuts={
          <AudienceShortcuts
            facets={data?.facets}
            interpretation={interpretation}
            params={params}
            onChange={setParams}
          />
        }
        sort={
          <SortSelect
            value={sort}
            withRelevance={Boolean(q)}
            onChange={(next) => setParams(patchCatalogParams(params, { sort: next }))}
          />
        }
        notes={
          <>
            {params.q.length === 1 && (
              <p className={styles.hint}>Nhập ít nhất 2 ký tự để tìm theo câu.</p>
            )}
            <InterpretationChips
              interpretation={interpretation}
              filters={filters}
              params={params}
              colorHex={(family) => data?.facets?.colors.find((c) => c.family === family)?.hex}
              onChange={setParams}
              onClearAll={clearAll}
            />
            {q && data?.relaxed && data.relaxed.length > 0 && (
              <p className={styles.relaxed}>
                Không có sản phẩm nào khớp đủ mọi ý của câu. Cửa hàng đã {data.relaxed.join(', ')}{' '}
                và hiện các sản phẩm gần nhất trong {category.data.name.toLowerCase()}.
              </p>
            )}
          </>
        }
      >
        <h2 className="sr-only">Sản phẩm trong {category.data.name}</h2>
        {products.isPending && <SkeletonGrid count={8} />}
        {products.isError && !data && (
          <ErrorNote
            label={`Không tải được danh mục ${category.data.name}.`}
            onRetry={() => void products.refetch()}
          />
        )}
        {data?.items.length === 0 && (
          <div className={styles.empty}>
            <Empty
              label={
                q
                  ? `Không có sản phẩm nào khớp “${q}” trong ${category.data.name.toLowerCase()}.`
                  : filterCount > 0
                    ? 'Không có sản phẩm nào khớp bộ lọc.'
                    : 'Chưa có sản phẩm trong danh mục.'
              }
            />
            {(q || filterCount > 0) && (
              <button type="button" className={styles.reset} onClick={clearAll}>
                {q ? 'Xoá tìm kiếm và bộ lọc' : 'Xoá bộ lọc'}
              </button>
            )}
          </div>
        )}
        {data && data.items.length > 0 && (
          <div className={products.isPlaceholderData ? styles.stale : undefined}>
            <ProductGrid
              products={data.items}
              showBrand
              terms={terms}
              variantQuery={variantQuery}
            />
            <Pager
              variant="numbered"
              page={data.page}
              totalPages={data.totalPages}
              total={data.total}
              unit="sản phẩm"
              onChange={(next) => {
                setParams(patchCatalogParams(params, { page: next }));
                window.scrollTo({ top: 0 });
              }}
            />
          </div>
        )}
      </FilteredResults>
    </div>
  );
}
