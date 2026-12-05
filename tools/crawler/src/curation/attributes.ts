import rules from '../../curation/rules.json' with { type: 'json' };
import type { JsonObject } from '../contracts/raw-product.ts';
import { cleanDescriptionHtml } from '../normalization/html-description.ts';
import { foldedText } from '../normalization/text.ts';

export type SizeSystem = 'ALPHA' | 'NUMERIC_WAIST' | 'FREE';
export type Audience = 'nam' | 'nu';

export const compare = (left: string, right: string) => (left < right ? -1 : left > right ? 1 : 0);

export function object(value: unknown): JsonObject | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as JsonObject)
    : null;
}

export function objects(value: unknown): JsonObject[] {
  return Array.isArray(value) ? value.map(object).filter((entry) => entry !== null) : [];
}

export function words(value: unknown): string {
  return foldedText(value)
    .replaceAll('đ', 'd')
    .replaceAll(/[^a-z0-9]+/gu, ' ')
    .trim();
}

function classifiers(entries: string[][]) {
  return entries.map(([label, pattern]) => [label!, new RegExp(pattern!, 'u')] as const);
}

const fits = classifiers(rules.fits);
const materials = classifiers(rules.materials);
const occasions = classifiers(rules.occasions);
const details = classifiers(rules.styleDetails);
const families = classifiers(rules.colorFamilies);
const categoryRules = rules.categoryRules.map((rule) => ({
  ...rule,
  pattern: new RegExp(rule.source, 'u'),
}));
const titleRules = rules.titleRules.map((rule) => ({
  ...rule,
  pattern: new RegExp(rule.title, 'u'),
}));
const sizeAliases: Record<string, string> = rules.sizes.aliases;

function matches(ruleset: ReturnType<typeof classifiers>, input: string): string[] {
  return ruleset.filter(([, pattern]) => pattern.test(input)).map(([label]) => label);
}

export function classifyCategory(product: JsonObject) {
  const source = object(product.category);
  const sourceSlug = foldedText(source?.slug);
  const audience: Audience | undefined = sourceSlug.endsWith('-nam')
    ? 'nam'
    : sourceSlug.endsWith('-nu')
      ? 'nu'
      : undefined;
  const rule = categoryRules.find(({ pattern }) => pattern.test(sourceSlug));
  if (!rule || !audience) return null;
  const correction = titleRules.find(
    ({ catalog, pattern }) => catalog === rule.category && pattern.test(words(product.name)),
  );
  return {
    categorySlug: correction?.category ?? rule.category,
    style: correction?.style ?? rule.style,
    audience,
    source,
  };
}

export function normalizeSize(size: JsonObject | null, category: string) {
  const raw = typeof size?.name === 'string' ? size.name.toUpperCase().trim() : '';
  const code = sizeAliases[raw] ?? raw;
  let system: SizeSystem;
  let sortOrder: number;
  if (rules.sizes.alpha.includes(code)) {
    system = 'ALPHA';
    sortOrder = (rules.sizes.alpha.indexOf(code) + 1) * 10;
  } else if (
    (code === 'FREE' && rules.sizes.singleSizeCategories.includes(category)) ||
    (!code && size?.id === 0 && rules.sizes.emptySizeMeansFree.includes(category))
  ) {
    return { code: 'FREE', system: 'FREE' as const, sortOrder: 900 };
  } else if (
    rules.sizes.waistCategories.includes(category) &&
    /^\d{2}$/u.test(code) &&
    Number(code) >= rules.sizes.waistMin &&
    Number(code) <= rules.sizes.waistMax
  ) {
    system = 'NUMERIC_WAIST';
    const waist = Number(code);
    sortOrder = waist < 29 ? 95 + (waist - 24) * 5 : 120 + (waist - 29) * 10;
  } else {
    return null;
  }
  return { code, system, sortOrder };
}

export function extractAttributes(product: JsonObject) {
  const name = words(product.name);
  const denimLook = /\bdenim\s*like\b/u.test(name);
  const materialLabels = (value: unknown) =>
    matches(materials, words(value)).filter((material) => material !== 'Denim' || !denimLook);
  const materialFields = object(product.material);
  const description = [
    product.description,
    product.unicorn_description,
    product.quality_description,
  ]
    .flatMap((value) => cleanDescriptionHtml(value)?.split('\n') ?? [])
    .map(words)
    .filter(Boolean);
  const explicit = description
    .slice(0, 18)
    .find(
      (line) =>
        /\b(?:thanh phan|chat lieu|det tu|may tu)\b|\b\d{1,3}\s+(?:cotton|polyester|viscose|spandex)\b/u.test(
          line,
        ) && materialLabels(line).length,
    );
  const material =
    [materialFields?.component, materialFields?.name, name, explicit]
      .map(materialLabels)
      .find((labels) => labels.length) ?? [];

  // Title takes precedence. Prose only counts an explicit fit phrase and skips styling suggestions.
  const fitInProse = description
    .slice(0, 12)
    .filter(
      (line) =>
        !/\b(?:phoi|ket hop|cung voi)\b/u.test(line) &&
        /\b(?:phom|form|fit|oversize|skinny)\b/u.test(line),
    )
    .flatMap((line) => matches(fits, line));
  const fitInTitle = matches(fits, name);
  const fit = [...new Set(fitInTitle.length ? fitInTitle : fitInProse)];
  return {
    materials: material,
    fit: fit.length === 1 ? fit[0]! : null,
    occasions: matches(occasions, [name, ...description.slice(0, 10)].join(' ')),
    styleDetails: matches(details, name),
  };
}

export function familyFor(colorName: string): string {
  const key = words(colorName).replace(/^(?:(?:ke|soc|hoa tiet|phoi mau|mau)\s+)+/u, '');
  return matches(families, key)[0] ?? 'khac';
}

function parsedPrice(raw: unknown): number | null {
  const text = String(raw ?? '').trim();
  if (!/^\d+(?:\.\d+)?$/u.test(text)) return null;
  const value = Number(text);
  // VND is integer. Round only sub-dong precision; preserve legitimate whole VND discounts.
  return Number.isFinite(value) && value > 0 && value <= 20_000_000 ? Math.round(value) : null;
}

export type PriceRule =
  'source' | 'sub-dong-rounded' | 'original-discarded' | 'sale-discarded' | 'category-demo';

export function cleanPrice(original: unknown, sale: unknown, category: string) {
  const settings = rules.categoryDefaults[category as keyof typeof rules.categoryDefaults];
  const list = parsedPrice(original);
  const requestedSale = parsedPrice(sale);
  const effective = requestedSale ?? list;
  const rounded =
    (list !== null && list !== Number(original)) ||
    (requestedSale !== null && requestedSale !== Number(sale));
  let priceRule: PriceRule = rounded ? 'sub-dong-rounded' : 'source';
  let listPrice: number;
  let salePrice: number | undefined;
  if (effective === null || effective < settings.minPrice) {
    listPrice = settings.demoPrice;
    priceRule = 'category-demo';
  } else if (requestedSale !== null && (list === null || list < requestedSale)) {
    listPrice = requestedSale;
    priceRule = 'original-discarded';
  } else {
    listPrice = list ?? effective;
    if (requestedSale !== null && requestedSale < listPrice) salePrice = requestedSale;
    if (requestedSale === null && sale !== undefined && sale !== null && sale !== '') {
      priceRule = 'sale-discarded';
    }
  }
  return {
    listPrice: String(listPrice),
    ...(salePrice === undefined ? {} : { salePrice: String(salePrice) }),
    priceRule,
  };
}
