import { createHash } from 'node:crypto';

import rules from '../../curation/rules.json' with { type: 'json' };
import type { JsonObject, RawProductEnvelope } from '../contracts/raw-product.ts';
import { normalizeYodyColor } from '../normalization/color.ts';
import { normalizeSku } from '../normalization/sku.ts';
import { normalizedText } from '../normalization/text.ts';
import {
  classifyCategory,
  cleanPrice,
  compare,
  extractAttributes,
  normalizeSize,
  object,
  objects,
  words,
} from './attributes.ts';

const categoryDefaults: Record<string, { weightGrams: number }> = rules.categoryDefaults;
const quotas: Record<string, { target: number; max: number }> = rules.quotas;
const validExtension = new RegExp(rules.images.extensions, 'iu');

function reject(reason: string) {
  return { reason } as const;
}

function imageIdentity(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    const pathname = url.pathname.toLowerCase();
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      url.port ||
      !rules.images.hosts.includes(url.hostname) ||
      !validExtension.test(pathname) ||
      /placeholder|no[-_ ]?image/u.test(pathname)
    )
      return null;
    return url.hostname + url.pathname;
  } catch {
    return null;
  }
}

function readVariant(variant: JsonObject, categorySlug: string, sourceId: string) {
  if (variant.currency !== 'VND') return null;
  const colorSource = object(variant.color);
  const { color } = normalizeYodyColor(colorSource, 'color');
  const originalName = colorSource?.name;
  const size = normalizeSize(object(variant.size), categorySlug);
  const { sku, usedFallback, sourceSku } = normalizeSku({
    sourceSku: variant.sku,
    sourceProductId: sourceId,
    colorCode: color?.code ?? null,
    sizeCode: size?.code ?? null,
  });
  if (!size || !color || typeof originalName !== 'string' || !sku || usedFallback || !sourceSku)
    return null;
  const price = cleanPrice(variant.original_price, variant.sale_price, categorySlug);
  return { sku, sourceSku, size, color, originalName, ...price };
}

function prepare(raw: RawProductEnvelope, seed: string) {
  const { product, sourceProductId } = raw;
  const sourceTitle = normalizedText(product.name);
  if (raw.source !== 'YODY' || !/^\d+$/u.test(sourceProductId) || !sourceTitle)
    return reject('identity');
  const sourceVariants = objects(product.variants).filter((variant) => variant.status === true);
  if (product.status !== true || !sourceVariants.length) return reject('no-active-variants');
  const category = classifyCategory(product);
  if (!category) return reject('out-of-scope-category-or-audience');
  const { categorySlug, audience, source, style } = category;

  const variants = [];
  const colors = new Map<
    string,
    { code: string; name: string; hex: string | null; originalName: string }
  >();
  const sizes = new Map<string, NonNullable<ReturnType<typeof normalizeSize>>>();
  const imageOptions = new Map<
    string,
    { colorCode: string; identity: string; url: string; position: number }
  >();
  const pairs = new Set<string>();
  const skus = new Set<string>();
  for (const sourceVariant of sourceVariants) {
    const variant = readVariant(sourceVariant, categorySlug, sourceProductId);
    if (!variant) return reject('invalid-size-color-sku-or-currency');
    const { color, originalName, size, sku } = variant;
    const pair = color.code + '/' + size.code;
    if (pairs.has(pair) || skus.has(sku)) return reject('duplicate-variant');
    pairs.add(pair);
    skus.add(sku);
    variants.push(variant);
    const previousColor = colors.get(color.code);
    if (previousColor && (previousColor.name !== color.name || previousColor.hex !== color.hex)) {
      return reject('conflicting-color');
    }
    colors.set(color.code, {
      ...color,
      originalName:
        previousColor && compare(previousColor.originalName, originalName) < 0
          ? previousColor.originalName
          : originalName,
    });
    sizes.set(size.code, size);

    for (const image of objects(sourceVariant.images)) {
      const identity = imageIdentity(image.image_url);
      if (!identity || typeof image.image_url !== 'string') continue;
      const incoming = {
        colorCode: color.code,
        identity,
        url: image.image_url,
        position: typeof image.position === 'number' ? image.position : Number.MAX_SAFE_INTEGER,
      };
      const key = color.code + '/' + identity;
      const previous = imageOptions.get(key);
      if (
        !previous ||
        incoming.position < previous.position ||
        (incoming.position === previous.position && compare(incoming.url, previous.url) < 0)
      ) {
        imageOptions.set(key, incoming);
      }
    }
  }
  const sizeSystems = new Set([...sizes.values()].map(({ system }) => system));
  if (
    sizeSystems.size !== 1 ||
    pairs.size !== colors.size * sizes.size ||
    (sizes.size < 2 && !rules.sizes.singleSizeCategories.includes(categorySlug))
  ) {
    return reject('incomplete-color-size-matrix');
  }
  const images = [...imageOptions.values()].sort(
    (a, b) => compare(a.colorCode, b.colorCode) || a.position - b.position || compare(a.url, b.url),
  );
  if (
    [...colors.keys()].some(
      (code) => images.filter((image) => image.colorCode === code).length < rules.minImagesPerColor,
    )
  ) {
    return reject('missing-color-images');
  }
  // A common SKU stem, shared photo path, or matching descriptive title can identify a relisted style.
  const modelKeys = [
    ...new Set(
      variants
        .map(({ sourceSku }) => sourceSku.toUpperCase().split('-')[0]!)
        .filter((stem) => /[A-Z]{2,}\d{3,}/u.test(stem)),
    ),
  ];
  const titleTokens = new Set(
    words(sourceTitle.replace(/\s+\([a-z]{2,}\d{3,}\s*\)$/iu, '')).split(' '),
  );
  const attributes = extractAttributes(product);
  const quality =
    Number(Boolean(attributes.materials.length)) +
    Number(Boolean(attributes.fit)) +
    Number(Boolean(attributes.occasions.length)) +
    Number(variants.some(({ priceRule }) => priceRule !== 'category-demo'));

  return {
    candidate: {
      sourceProductId,
      sourceTitle,
      sourceUrl: raw.sourceUrl,
      sourceCategorySlug: String(source?.slug ?? ''),
      sourceCategoryName: String(source?.name ?? ''),
      categorySlug,
      audience,
      style,
      ...attributes,
      weightGrams: categoryDefaults[categorySlug]!.weightGrams,
      colors: [...colors.values()].sort((a, b) => compare(a.code, b.code)),
      sizes: [...sizes.values()].sort((a, b) => a.sortOrder - b.sortOrder),
      variants: variants.sort((a, b) => compare(a.sku, b.sku)),
      images,
      modelKeys,
      titleTokens,
      quality,
      rank: createHash('sha256')
        .update(seed + '/' + sourceProductId)
        .digest('hex'),
    },
  } as const;
}

export type CuratedCandidate = Extract<
  ReturnType<typeof prepare>,
  { candidate: unknown }
>['candidate'];

function increment(counts: Record<string, number>, key: string) {
  counts[key] = (counts[key] ?? 0) + 1;
}

function similarTitle(a: CuratedCandidate, b: CuratedCandidate): boolean {
  if (a.audience !== b.audience || a.style !== b.style) return false;
  if ([...a.titleTokens].join(' ') === [...b.titleTokens].join(' ')) return true;
  const shared = [...a.titleTokens].filter((token) => b.titleTokens.has(token)).length;
  const union = a.titleTokens.size + b.titleTokens.size - shared;
  // Similar generic titles alone should not merge products with different colors.
  const matchingPalette =
    a.colors.map(({ code }) => code).join() === b.colors.map(({ code }) => code).join();
  return shared >= 6 && shared / union >= 0.85 && matchingPalette;
}

export function selectCatalog(
  records: RawProductEnvelope[],
  count = rules.count,
  seed = rules.seed,
) {
  const rejected: Record<string, number> = {};
  const candidates: CuratedCandidate[] = [];
  const ids = new Set<string>();
  for (const raw of records) {
    if (ids.has(raw.sourceProductId))
      throw new Error('Duplicate raw identity: ' + raw.sourceProductId);
    ids.add(raw.sourceProductId);
    const entry = prepare(raw, seed);
    if ('reason' in entry) increment(rejected, entry.reason);
    else candidates.push(entry.candidate);
  }
  candidates.sort(
    (a, b) =>
      b.quality - a.quality ||
      compare(a.rank, b.rank) ||
      compare(a.sourceProductId, b.sourceProductId),
  );

  const deduped: CuratedCandidate[] = [];
  const identities = new Set<string>();
  for (const candidate of candidates) {
    const keys = [
      ...candidate.modelKeys.map((key) => 'model/' + key),
      ...candidate.variants.map(({ sku }) => 'sku/' + sku),
      ...candidate.images.map(({ identity }) => 'image/' + identity),
    ];
    if (
      keys.some((key) => identities.has(key)) ||
      deduped.some((other) => similarTitle(candidate, other))
    ) {
      increment(rejected, 'duplicate-or-near-duplicate');
      continue;
    }
    keys.forEach((key) => identities.add(key));
    deduped.push(candidate);
  }

  const groupOf = (candidate: CuratedCandidate) =>
    candidate.categorySlug + '/' + candidate.audience;
  const byGroup: Record<string, number> = {};
  const available: Record<string, number> = {};
  for (const candidate of deduped) increment(available, groupOf(candidate));
  const selected = new Set<CuratedCandidate>();
  for (const limit of ['target', 'max'] as const) {
    for (const candidate of deduped) {
      if (selected.size === count) break;
      const group = groupOf(candidate);
      if (!selected.has(candidate) && (byGroup[group] ?? 0) < (quotas[group]?.[limit] ?? 0)) {
        increment(byGroup, group);
        selected.add(candidate);
      }
    }
  }
  const products = [...selected].sort(
    (a, b) =>
      compare(groupOf(a), groupOf(b)) ||
      compare(a.style, b.style) ||
      compare(a.sourceProductId, b.sourceProductId),
  );
  return {
    products,
    stats: {
      seed,
      sourceProducts: records.length,
      eligibleBeforeDeduplication: candidates.length,
      available,
      rejected: Object.fromEntries(Object.entries(rejected).sort(([a], [b]) => compare(a, b))),
      selected: products.length,
      byGroup,
      eligibleNotSelected: deduped.length - products.length,
    },
  };
}
