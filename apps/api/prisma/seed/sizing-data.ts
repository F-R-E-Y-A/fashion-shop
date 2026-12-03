import type { MeasurementKind, SizeSystem } from '../../src/generated/prisma/enums.js';

export const REFERENCE_NOTE =
  'Số đo tham khảo, đối chiếu lại với thông số thực tế của sản phẩm trước khi chốt cỡ.';

export function sizeSystemOf(code: string): SizeSystem {
  if (code === 'FREE') return 'FREE';
  return /^\d+$/.test(code) ? 'NUMERIC_WAIST' : 'ALPHA';
}

export const measurements = [
  ['HEIGHT', 'Chiều cao', 'BODY', 'cm', 'Đứng thẳng, bỏ giày và đo từ sàn đến đỉnh đầu.'],
  ['WEIGHT', 'Cân nặng', 'BODY', 'kg', 'Đứng lên cân khi mặc đồ nhẹ.'],
  ['CHEST', 'Vòng ngực', 'BODY', 'cm', 'Quấn thước ngang qua phần đầy nhất của ngực.'],
  ['WAIST', 'Vòng eo', 'BODY', 'cm', 'Quấn thước ngang eo tự nhiên, giữ thước vừa chạm người.'],
  ['HIP', 'Vòng hông', 'BODY', 'cm', 'Đo ngang quanh phần rộng nhất của hông.'],
  [
    'GARMENT_CHEST',
    'Ngang ngực áo',
    'GARMENT',
    'cm',
    'Trải phẳng áo, đo ngang từ nách này sang nách kia.',
  ],
  ['GARMENT_WAIST', 'Ngang eo', 'GARMENT', 'cm', 'Cài khuy, trải phẳng và đo ngang cạp.'],
  ['LENGTH', 'Dài sản phẩm', 'GARMENT', 'cm', 'Trải phẳng; đo từ vai hoặc cạp xuống gấu.'],
  ['SHOULDER', 'Ngang vai', 'GARMENT', 'cm', 'Đo khoảng cách giữa hai đường may vai.'],
  ['SLEEVE', 'Dài tay', 'GARMENT', 'cm', 'Đo từ đường may vai đến cửa tay áo.'],
  ['INSEAM', 'Dài trong ống', 'GARMENT', 'cm', 'Đo từ đường may đáy đến gấu theo mép trong ống.'],
] as const satisfies ReadonlyArray<readonly [string, string, MeasurementKind, 'cm' | 'kg', string]>;

type MeasurementCode = (typeof measurements)[number][0];
type RangeSeries = readonly [start: number, step: number, width: number];

export interface ReferenceChart {
  key: string;
  name: string;
  categorySlugs: readonly string[];
  sizes: readonly string[];
  ranges: Partial<Record<MeasurementCode, RangeSeries>>;
}

const alpha = ['S', 'M', 'L', 'XL'];
const alphaXs = ['XS', ...alpha];
const male = { HEIGHT: [155, 5, 10], WEIGHT: [48, 7, 12], CHEST: [82, 5, 8] } as const;
const female = { HEIGHT: [147, 4, 10], WEIGHT: [40, 5, 9], CHEST: [74, 4, 7] } as const;

export const referenceCharts: readonly ReferenceChart[] = [
  {
    key: 'men-tee',
    name: 'Áo thun nam regular',
    categorySlugs: ['ao-thun-nam', 'ao-thun'],
    sizes: alpha,
    ranges: { ...male, GARMENT_CHEST: [46, 2, 1], LENGTH: [64, 2, 1] },
  },
  {
    key: 'women-tee',
    name: 'Áo thun nữ regular',
    categorySlugs: ['ao-thun-nu'],
    sizes: alphaXs,
    ranges: { ...female, GARMENT_CHEST: [40, 2, 1], LENGTH: [54, 2, 1] },
  },
  {
    key: 'shirt',
    name: 'Áo sơ mi regular',
    categorySlugs: ['ao-so-mi-nam', 'ao-so-mi', 'ao-somi'],
    sizes: alpha,
    ranges: { ...male, GARMENT_CHEST: [48, 2, 1], LENGTH: [67, 2, 1], SHOULDER: [41, 1, 1] },
  },
  {
    key: 'polo',
    name: 'Áo polo regular',
    categorySlugs: ['ao-polo-nam', 'ao-polo'],
    sizes: alpha,
    ranges: { ...male, GARMENT_CHEST: [47, 2, 1], LENGTH: [64, 2, 1] },
  },
  {
    key: 'jacket',
    name: 'Áo khoác regular',
    categorySlugs: ['ao-khoac-nam', 'ao-khoac'],
    sizes: alpha,
    ranges: { ...male, GARMENT_CHEST: [51, 2, 1], LENGTH: [63, 2, 1], SLEEVE: [57, 1, 1] },
  },
  {
    key: 'men-trousers',
    name: 'Jean / kaki nam theo số eo',
    categorySlugs: ['quan-jeans-nam', 'quan-kaki-nam', 'quan-dai-nam', 'quan-dai'],
    sizes: ['29', '30', '31', '32'],
    ranges: {
      HEIGHT: [155, 3, 17],
      WEIGHT: [49, 5, 12],
      WAIST: [71, 3, 4],
      GARMENT_WAIST: [36, 1, 1],
      INSEAM: [72, 1, 1],
    },
  },
  {
    key: 'women-trousers',
    name: 'Quần dài nữ regular',
    categorySlugs: ['quan-dai-nu', 'quan-nu'],
    sizes: alphaXs,
    ranges: {
      HEIGHT: [147, 4, 10],
      WEIGHT: [40, 5, 9],
      WAIST: [59, 4, 7],
      HIP: [82, 4, 7],
      GARMENT_WAIST: [30, 2, 1],
      INSEAM: [66, 1, 1],
    },
  },
  {
    key: 'shorts',
    name: 'Quần short regular',
    categorySlugs: ['quan-short-nam', 'quan-short'],
    sizes: alpha,
    ranges: {
      HEIGHT: [155, 5, 10],
      WEIGHT: [48, 7, 12],
      WAIST: [67, 5, 8],
      GARMENT_WAIST: [34, 2, 1],
      LENGTH: [42, 2, 1],
    },
  },
  {
    key: 'dress',
    name: 'Váy / đầm regular',
    categorySlugs: ['vay-dam', 'dam-nu', 'vay-nu', 'chan-vay'],
    sizes: alphaXs,
    ranges: {
      ...female,
      WAIST: [59, 4, 7],
      HIP: [82, 4, 7],
      GARMENT_CHEST: [40, 2, 1],
      LENGTH: [82, 3, 1],
    },
  },
  {
    key: 'kids',
    name: 'Đồ trẻ em regular',
    categorySlugs: ['tre-em', 'do-tre-em', 'ao-tre-em'],
    sizes: alpha,
    ranges: {
      HEIGHT: [95, 10, 15],
      WEIGHT: [13, 4, 7],
      CHEST: [50, 4, 7],
      GARMENT_CHEST: [27, 2, 1],
      LENGTH: [37, 3, 1],
    },
  },
];

function normalize(value: string): string {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd');
}

/** Prefer known labels. Ambiguous products fall back only to a recognized category. */
export function referenceChartKey(product: {
  name: string;
  audience: string | null;
  category: { slug: string; parent: { slug: string } | null };
}): string | undefined {
  const category = product.category.slug;
  const name = normalize(product.name);
  const femaleProduct =
    product.audience === 'nu' || /(?:^|[- ])nu(?:$|[- ])/.test(`${category} ${name}`);
  if (
    /tre[ -]em|\bbe trai\b|\bbe gai\b/.test(
      `${category} ${product.category.parent?.slug ?? ''} ${name}`,
    )
  )
    return 'kids';
  if (/^ao[- ]polo\b/.test(name)) return femaleProduct ? undefined : 'polo';
  if (/^ao[- ](?:thun|phong)\b/.test(name) || category === 'ao-thun')
    return femaleProduct ? 'women-tee' : 'men-tee';
  if (/^quan[- ](?:jeans?|kaki)\b/.test(name) || category === 'quan-dai')
    return femaleProduct ? 'women-trousers' : 'men-trousers';
  return referenceCharts.find((chart) => chart.categorySlugs.includes(category))?.key;
}
