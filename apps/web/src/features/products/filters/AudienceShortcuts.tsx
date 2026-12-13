import type { CatalogFacets, SearchInterpretation } from '../api/index.js';
import type { CatalogParams } from '../lib/catalog-params.js';
import styles from './AudienceShortcuts.module.css';
import { AUDIENCES } from './FilterGroups.js';
import { toggleFacet } from './toggle-facet.js';

/**
 * Loi tat Nu/Nam tren thanh cong cu: bat tat dung bo loc "Doi tuong" cua lop noi bo loc, cung mot
 * luat dong bo voi cau tim (toggleFacet). Lua chon khong con mon nao thi khoa, tru khi dang chon.
 */
export function AudienceShortcuts({
  facets,
  interpretation,
  params,
  onChange,
}: {
  facets: CatalogFacets | undefined;
  interpretation: SearchInterpretation | undefined;
  params: CatalogParams;
  onChange: (next: CatalogParams) => void;
}) {
  const asked = params.audience ?? interpretation?.audience ?? null;
  return (
    <div className={styles.group} role="group" aria-label="Lọc nhanh theo đối tượng">
      {AUDIENCES.map(({ value, label }) => {
        const pressed = asked === value;
        const count = facets?.audience.find((a) => a.value === value)?.count;
        return (
          <button
            key={value}
            type="button"
            className={styles.item}
            aria-pressed={pressed}
            disabled={count === 0 && !pressed}
            onClick={() => onChange(toggleFacet(params, interpretation, 'audience', value))}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}
