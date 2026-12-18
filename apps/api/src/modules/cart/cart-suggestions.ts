import type {
  LookCompanion,
  ProductResponse,
  SuggestionCandidate,
  SuggestionContext,
} from '../products/index.js';

/**
 * Luat goi y mua them trong gio (ADR-219), ham thuan de kiem thu khong can DB:
 *   1. Mon cung bo phoi voi mon trong gio (theo thu tu bo, roi thu tu mon trong bo).
 *   2. Mon o danh muc goc gio CHUA co (gio co ao thi quan, phu kien), cung doi tuong, xen ke tung
 *      danh muc goc de khong ra bon cai quan lien.
 *   3. Du phong (de xuat sau ADR-219): con cho thi lay mon o danh muc goc gio DA co, cung doi tuong,
 *      cung xen ke. Gio da du ao, quan, phu kien van con goi y, khoi khong bien mat trong khi nhan
 *      freeship/ma giam gia van giuc mua them.
 * Ca hai nhom: bo mon da trong gio, bo mon het hang (stockStatus OUT_OF_STOCK; chua biet ton thi giu,
 * cung luat bo loc tim kiem), khong lap mon, toi da `limit`.
 */

const CONCRETE_AUDIENCES = new Set(['nu', 'nam']);

export interface SuggestionFilters {
  /** Danh muc goc gio dang co: nhom 2 bo qua. */
  cartRoots: string[];
  /** Doi tuong cu the (nu/nam) cua mon trong gio; rong = khong loc theo doi tuong. */
  audiences: string[];
}

export function suggestionFilters(context: readonly SuggestionContext[]): SuggestionFilters {
  return {
    cartRoots: [...new Set(context.map((item) => item.rootCategorySlug))],
    audiences: [
      ...new Set(
        context
          .map((item) => item.audience)
          .filter((audience): audience is string => CONCRETE_AUDIENCES.has(audience ?? '')),
      ),
    ],
  };
}

/** Mon unisex hay chua gan doi tuong hop moi gio; gio chi co mon unisex thi khong loc. */
export function audienceMatches(candidate: string | null, audiences: readonly string[]): boolean {
  return (
    audiences.length === 0 ||
    candidate === null ||
    candidate === 'unisex' ||
    audiences.includes(candidate)
  );
}

export function rankCartSuggestions(input: {
  cartProductIds: readonly string[];
  filters: SuggestionFilters;
  companions: readonly LookCompanion[];
  pool: readonly SuggestionCandidate[];
  limit: number;
}): ProductResponse[] {
  const { filters, limit } = input;
  const skip = new Set(input.cartProductIds);
  const picked: ProductResponse[] = [];
  const take = (product: ProductResponse) => {
    if (picked.length >= limit || skip.has(product.id)) return;
    if (product.stockStatus === 'OUT_OF_STOCK') return;
    skip.add(product.id);
    picked.push(product);
  };

  for (const companion of input.companions) take(companion.product);

  const otherRoots = new Map<string, ProductResponse[]>();
  const cartRoots = new Map<string, ProductResponse[]>();
  for (const candidate of input.pool) {
    if (!audienceMatches(candidate.audience, filters.audiences)) continue;
    const target = filters.cartRoots.includes(candidate.rootCategorySlug) ? cartRoots : otherRoots;
    const group = target.get(candidate.rootCategorySlug) ?? [];
    group.push(candidate.product);
    target.set(candidate.rootCategorySlug, group);
  }
  for (const byRoot of [otherRoots, cartRoots]) {
    const queues = [...byRoot.values()];
    for (let round = 0; picked.length < limit && queues.some((q) => round < q.length); round++) {
      for (const queue of queues) {
        const product = queue[round];
        if (product) take(product);
      }
    }
  }
  return picked;
}
