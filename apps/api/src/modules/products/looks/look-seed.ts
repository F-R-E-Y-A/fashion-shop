import { keyOf } from '../search/product-attributes.js';

/**
 * Luat ghep bo phoi tu san pham that (ADR-217), ham thuan: scripts/seed-looks.ts va bai kiem thu dung
 * chung. Bo do luat ghep chi la diem khoi dau; quan tri nen soan lai (sua thi bo thanh ADMIN va
 * script khong dung toi nua).
 *
 * Moi bo: mot ao + mot quan (+ mot phu kien neu co), cung doi tuong, cung dip cua bo. Lan luot tung
 * cap (dip theo thu tu bang occasions, doi tuong nu roi nam) moi vong mot bo, toi khi du `max` hoac
 * het mon ghep duoc. Uu tien mon con hang, roi so hieu nho; moi mon chi vao mot bo. Ten bo chi la
 * dip + doi tuong + so thu tu, khong viet cau chuyen.
 */

export const LOOK_SEED_MAX = 8;
const AUDIENCES = [
  { value: 'nu', label: 'Nữ' },
  { value: 'nam', label: 'Nam' },
] as const;
const TOP_ROOT = 'ao';
const BOTTOM_ROOT = 'quan';
const ACCESSORY_ROOT = 'phu-kien';

export interface LookSeedProduct {
  id: string;
  styleNumber: number | null;
  audience: string | null;
  rootCategorySlug: string;
  occasionCodes: readonly string[];
  inStock: boolean;
}

export interface LookSeedOccasion {
  code: string;
  name: string;
}

export interface PlannedLook {
  slug: string;
  title: string;
  audience: 'nu' | 'nam';
  occasionCode: string;
  sortOrder: number;
  productIds: string[];
}

const pad2 = (n: number) => String(n).padStart(2, '0');

function byPreference(a: LookSeedProduct, b: LookSeedProduct): number {
  return (
    Number(b.inStock) - Number(a.inStock) ||
    (a.styleNumber ?? Number.MAX_SAFE_INTEGER) - (b.styleNumber ?? Number.MAX_SAFE_INTEGER) ||
    a.id.localeCompare(b.id)
  );
}

export function planLooks(
  products: readonly LookSeedProduct[],
  occasions: readonly LookSeedOccasion[],
  max = LOOK_SEED_MAX,
): PlannedLook[] {
  const ranked = [...products].sort(byPreference);
  const used = new Set<string>();
  const counts = new Map<string, number>();
  const looks: PlannedLook[] = [];
  const pick = (root: string, audience: string, occasion: string) =>
    ranked.find(
      (p) =>
        !used.has(p.id) &&
        p.rootCategorySlug === root &&
        p.audience === audience &&
        p.occasionCodes.includes(occasion),
    );

  const pairs = occasions.flatMap((occasion) =>
    AUDIENCES.map((audience) => ({ occasion, audience })),
  );
  let progressed = true;
  while (looks.length < max && progressed) {
    progressed = false;
    for (const { occasion, audience } of pairs) {
      if (looks.length >= max) break;
      const top = pick(TOP_ROOT, audience.value, occasion.code);
      const bottom = pick(BOTTOM_ROOT, audience.value, occasion.code);
      if (!top || !bottom) continue;
      used.add(top.id);
      used.add(bottom.id);
      const accessory = pick(ACCESSORY_ROOT, audience.value, occasion.code);
      if (accessory) used.add(accessory.id);

      const pairKey = `${occasion.code}:${audience.value}`;
      const n = (counts.get(pairKey) ?? 0) + 1;
      counts.set(pairKey, n);
      looks.push({
        slug: `${keyOf(occasion.code)}-${audience.value}-${pad2(n)}`,
        title: `${occasion.name} · ${audience.label} ${pad2(n)}`,
        audience: audience.value,
        occasionCode: occasion.code,
        sortOrder: looks.length,
        productIds: [top.id, bottom.id, ...(accessory ? [accessory.id] : [])],
      });
      progressed = true;
    }
  }
  return looks;
}
