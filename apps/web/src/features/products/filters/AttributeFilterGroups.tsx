import type { CatalogFacets, FacetAttribute } from '../api/index.js';
import type { CatalogParams } from '../lib/catalog-params.js';
import styles from './FilterPanel.module.css';
import type { AttributeDimension } from './toggle-facet.js';

const GROUPS = [
  { dimension: 'material', facet: 'materials', title: 'Chất liệu' },
  { dimension: 'fit', facet: 'fits', title: 'Phom dáng' },
  { dimension: 'occasion', facet: 'occasions', title: 'Dịp mặc' },
  { dimension: 'style', facet: 'styles', title: 'Kiểu dáng' },
] as const;

/**
 * Nhom loc theo thuoc tinh (chat lieu, phom, dip mac, kieu dang). Nhom nao catalog chua co du
 * lieu thi khong ve, nen giao dien cu giu nguyen khi chua co facet moi.
 */
export function AttributeFilterGroups({
  facets,
  params,
  onToggle,
}: {
  facets: CatalogFacets;
  params: CatalogParams;
  onToggle: (dimension: AttributeDimension, value: string) => void;
}) {
  return (
    <>
      {GROUPS.map(({ dimension, facet, title }) => {
        const chosen = params[facet];
        const options: FacetAttribute[] = (facets[facet] ?? []).filter(
          (o) => o.count > 0 || chosen.includes(o.value),
        );
        if (options.length === 0) return null;
        return (
          <div className={styles.group} key={dimension}>
            <h3>{title}</h3>
            <div className={styles.options}>
              {options.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  className={`${styles.button} ${styles.option}`}
                  aria-pressed={chosen.includes(o.value)}
                  onClick={() => onToggle(dimension, o.value)}
                >
                  <span className={styles.label}>{o.label}</span>
                  <span className={styles.count}>{o.count}</span>
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </>
  );
}
