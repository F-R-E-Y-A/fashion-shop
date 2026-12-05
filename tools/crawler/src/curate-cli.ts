import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import rules from '../curation/rules.json' with { type: 'json' };
import { payloadChecksum, type RawProductEnvelope } from './contracts/raw-product.ts';
import { words } from './curation/attributes.ts';
import { curateColorPalette } from './curation/color-palette.ts';
import { type CuratedCandidate, selectCatalog } from './curation/select.ts';
import { cleanDescriptionHtml } from './normalization/html-description.ts';

interface EditorialCopy {
  sourceProductId: string;
  name: string;
  description: string;
}

const curations = fileURLToPath(new URL('../curation/', import.meta.url));

async function readJsonLines<T>(path: string): Promise<T[]> {
  return (await readFile(path, 'utf8'))
    .split(/\r?\n/u)
    .filter(Boolean)
    .map((line, index) => {
      try {
        return JSON.parse(line) as T;
      } catch (error) {
        throw new Error(path + ':' + (index + 1) + ' không phải JSON hợp lệ', { cause: error });
      }
    });
}

function importRow(
  candidate: CuratedCandidate,
  copy: EditorialCopy,
  runId: string,
  palette: ReturnType<typeof curateColorPalette>,
) {
  const firstSize = candidate.sizes[0]!;
  return {
    sourceKey: 'YODY:' + candidate.sourceProductId,
    name: copy.name,
    description: copy.description,
    categorySlug: candidate.categorySlug,
    ...(candidate.materials.length ? { material: candidate.materials.join(', ') } : {}),
    attributes: {
      source: {
        provider: 'YODY',
        productId: candidate.sourceProductId,
        url: candidate.sourceUrl,
        runId,
      },
      originalValues: {
        category: { slug: candidate.sourceCategorySlug, name: candidate.sourceCategoryName },
        colors: candidate.colors.map(({ code, originalName }) => ({ code, name: originalName })),
      },
      audience: candidate.audience,
      fit: candidate.fit,
      materials: candidate.materials,
      occasions: candidate.occasions,
      style: candidate.style,
      styleDetails: candidate.styleDetails,
      colors: candidate.colors.map(({ code }) => palette.get(code)!),
      sizeSystem: firstSize.system,
      sizes: candidate.sizes,
      weightGrams: candidate.weightGrams,
      weightEstimated: true,
      demoPriceSkus: candidate.variants
        .filter((variant) => variant.priceRule === 'category-demo')
        .map(({ sku }) => sku),
    },
    images: candidate.images.map(({ url, colorCode }) => ({
      url,
      colorCode,
      alt: copy.name + ' – ' + palette.get(colorCode)!.name,
    })),
    variants: candidate.variants.map(({ sku, color, size, listPrice, salePrice }) => {
      const { code, name, hex } = palette.get(color.code)!;
      return {
        sku,
        color: { code, name, hex },
        sizeCode: size.code,
        listPrice,
        ...(salePrice ? { salePrice } : {}),
      };
    }),
  };
}

function copiedPhrase(description: string, source: RawProductEnvelope): boolean {
  const original = [
    source.product.description,
    source.product.unicorn_description,
    source.product.quality_description,
  ].map((value) => ' ' + words(cleanDescriptionHtml(value)) + ' ');
  const tokens = words(description).split(' ');
  const comparisonLength = 10;
  return tokens.some(
    (_, index) =>
      index + comparisonLength <= tokens.length &&
      original.some((text) =>
        text.includes(' ' + tokens.slice(index, index + comparisonLength).join(' ') + ' '),
      ),
  );
}

async function main() {
  const [
    sourceDirectory,
    mode = '--build',
    output = resolve(curations, 'catalog.jsonl'),
    ...extras
  ] = process.argv.slice(2);
  if (!sourceDirectory || !['--build', '--review'].includes(mode) || extras.length) {
    throw new Error(
      'Dùng: node tools/crawler/src/curate-cli.ts <thư-mục-run> [--review | --build [catalog.jsonl]]',
    );
  }
  const sourceRun = JSON.parse(
    await readFile(resolve(sourceDirectory, 'run-summary.json'), 'utf8'),
  ) as {
    runId: string;
    source: string;
    uniqueProducts: number;
  };
  const raw = await readJsonLines<RawProductEnvelope>(
    resolve(sourceDirectory, 'raw-products.jsonl'),
  );
  const manifest = await readJsonLines<{
    status: string;
    url: string;
    sourceProductId?: string;
    payloadChecksum?: string;
  }>(resolve(sourceDirectory, 'manifest.jsonl'));
  if (sourceRun.source !== 'YODY' || !sourceRun.runId || raw.length !== sourceRun.uniqueProducts) {
    throw new Error('raw-products, manifest và run-summary không thuộc cùng run YODY.');
  }
  const successes = new Map(
    manifest.filter(({ status }) => status === 'succeeded').map((entry) => [entry.url, entry]),
  );
  const confirmed = raw.filter(({ sourceUrl, sourceProductId, product }) => {
    const entry = successes.get(sourceUrl);
    return (
      entry?.sourceProductId === sourceProductId &&
      entry.payloadChecksum === payloadChecksum(product)
    );
  });

  const { products, stats } = selectCatalog(confirmed);
  console.log(
    JSON.stringify(
      { rawProducts: raw.length, notConfirmedByManifest: raw.length - confirmed.length, ...stats },
      null,
      2,
    ),
  );
  if (products.length !== rules.count) throw new Error('Thiếu sản phẩm đủ tiêu chí trong hạn mức.');
  if (mode === '--review') {
    for (const item of products) {
      console.log(
        [
          item.sourceProductId,
          item.sourceTitle,
          item.materials.join(', '),
          item.fit ?? '',
          item.colors.map(({ name }) => name).join(', '),
          item.style,
        ].join('\t'),
      );
    }
    return;
  }

  const copy = await readJsonLines<EditorialCopy>(resolve(curations, 'content.jsonl'));
  const byId = new Map(copy.map((row) => [row.sourceProductId, row]));
  if (copy.length !== products.length || byId.size !== products.length) {
    throw new Error('Tệp biên tập phải có đúng một dòng cho mỗi sản phẩm được chọn.');
  }
  const rawById = new Map(raw.map((record) => [record.sourceProductId, record]));
  const palette = curateColorPalette(products.map((product) => product.colors));
  const names = new Set<string>();
  const descriptions = new Set<string>();
  const rows = products.map((product) => {
    const entry = byId.get(product.sourceProductId);
    if (!entry || !entry.name?.trim() || !entry.description?.trim()) {
      throw new Error('Thiếu nội dung biên tập cho ' + product.sourceProductId);
    }
    const name = words(entry.name);
    const description = words(entry.description);
    if (
      name === words(product.sourceTitle) ||
      names.has(name) ||
      descriptions.has(description) ||
      /[<>]/u.test(entry.name + entry.description) ||
      copiedPhrase(entry.description, rawById.get(product.sourceProductId)!)
    ) {
      throw new Error('Nội dung trùng hoặc còn markup tại ID ' + product.sourceProductId);
    }
    names.add(name);
    descriptions.add(description);
    return importRow(product, entry, sourceRun.runId, palette);
  });
  const counts = (predicate: (entry: CuratedCandidate) => boolean) =>
    products.filter(predicate).length;
  const prices: Record<string, number> = {};
  for (const { variants } of products) {
    for (const { priceRule } of variants) prices[priceRule] = (prices[priceRule] ?? 0) + 1;
  }
  const data = rows.map((row) => JSON.stringify(row)).join('\n') + '\n';
  await writeFile(output, data, 'utf8');
  console.log(
    JSON.stringify(
      {
        variants: rows.reduce((sum, row) => sum + row.variants.length, 0),
        images: rows.reduce((sum, row) => sum + row.images.length, 0),
        productsWithDemoPrice: rows.filter((row) => row.attributes.demoPriceSkus.length).length,
        missing: {
          material: counts((entry) => !entry.materials.length),
          fit: counts((entry) => !entry.fit),
          occasion: counts((entry) => !entry.occasions.length),
          style: counts((entry) => !entry.style),
          styleDetail: counts((entry) => !entry.styleDetails.length),
          colorName: rows.filter((row) => row.attributes.colors.some(({ name }) => !name)).length,
          colorFamily: rows.filter((row) =>
            row.attributes.colors.some(({ family }) => family === 'khac'),
          ).length,
          colorHex: rows.filter((row) => row.attributes.colors.some(({ hex }) => !hex)).length,
          size: counts((entry) => !entry.sizes.length),
          sizeSystem: counts((entry) => !entry.sizes[0]?.system),
          category: counts((entry) => !entry.categorySlug),
          weightEstimate: counts((entry) => !entry.weightGrams),
        },
        prices,
        bytes: Buffer.byteLength(data),
        sha256: createHash('sha256').update(data).digest('hex'),
      },
      null,
      2,
    ),
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
