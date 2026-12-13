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
/**
 * Khoang cua co o vi tri `p`: dau = round(start + step * p), toi da `cap` neu co; cuoi = dau + width.
 * `cap` giu chieu cao khong tang mai o co lon (2XL tro len rong ra, khong cao them).
 */
type RangeSeries = readonly [start: number, step: number, width: number, cap?: number];

export interface ReferenceChart {
  key: string;
  name: string;
  categorySlugs: readonly string[];
  /** Co la vi tri 0 cua moi chuoi. Mac dinh co dau tien cua `sizes`; co dung truoc thi vi tri am. */
  origin?: string;
  sizes: readonly string[];
  ranges: Partial<Record<MeasurementCode, RangeSeries>>;
}

/** Hai thang co lien tiep: vi tri cua mot co tinh theo khoang cach toi `origin` tren cung thang. */
const ALPHA_LADDER = ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '4XL'] as const;
const WAIST_LADDER = ['25', '26', '27', '28', '29', '30', '31', '32', '33', '34'] as const;

const ladder = (from: string, to: string): string[] => {
  const steps: readonly string[] = (ALPHA_LADDER as readonly string[]).includes(from)
    ? ALPHA_LADDER
    : WAIST_LADDER;
  return steps.slice(steps.indexOf(from), steps.indexOf(to) + 1);
};

const alpha = ['S', 'M', 'L', 'XL'];
const alphaXs = ['XS', ...alpha];
// Chieu cao dung o khoang cua XL (nam 170-180, nu 163-173): co lon hon chi rong ra.
const male = { HEIGHT: [155, 5, 10, 170], WEIGHT: [48, 7, 12], CHEST: [82, 5, 8] } as const;
const female = { HEIGHT: [147, 4, 10, 163], WEIGHT: [40, 5, 9], CHEST: [74, 4, 7] } as const;
// Co theo so eo (inch): vong eo tang 2,54 cm, nua cap thanh pham tang 1,27 cm moi so.
const femaleWaist = {
  HEIGHT: [150, 2, 12],
  WEIGHT: [42, 4, 8],
  WAIST: [62, 2.54, 4],
  HIP: [84, 2.54, 5],
  GARMENT_WAIST: [31, 1.27, 1],
} as const;

export const referenceCharts: readonly ReferenceChart[] = [
  {
    key: 'men-tee',
    name: 'Áo thun nam regular',
    categorySlugs: ['ao-thun-nam', 'ao-thun'],
    sizes: ladder('S', '4XL'),
    ranges: { ...male, GARMENT_CHEST: [46, 2, 1], LENGTH: [64, 2, 1] },
  },
  {
    key: 'women-tee',
    name: 'Áo thun nữ regular',
    categorySlugs: ['ao-thun-nu'],
    sizes: ladder('XS', '3XL'),
    ranges: { ...female, GARMENT_CHEST: [40, 2, 1], LENGTH: [54, 2, 1] },
  },
  {
    key: 'shirt',
    name: 'Áo sơ mi regular',
    categorySlugs: ['ao-so-mi-nam', 'ao-so-mi', 'ao-somi'],
    origin: 'S',
    sizes: ladder('XS', '4XL'),
    ranges: { ...male, GARMENT_CHEST: [48, 2, 1], LENGTH: [67, 2, 1], SHOULDER: [41, 1, 1] },
  },
  {
    key: 'polo',
    name: 'Áo polo regular',
    categorySlugs: ['ao-polo-nam', 'ao-polo'],
    sizes: ladder('S', '4XL'),
    ranges: { ...male, GARMENT_CHEST: [47, 2, 1], LENGTH: [64, 2, 1] },
  },
  {
    key: 'jacket',
    name: 'Áo khoác regular',
    categorySlugs: ['ao-khoac-nam', 'ao-khoac'],
    sizes: ladder('S', '3XL'),
    ranges: { ...male, GARMENT_CHEST: [51, 2, 1], LENGTH: [63, 2, 1], SLEEVE: [57, 1, 1] },
  },
  {
    key: 'men-trousers',
    name: 'Jean / kaki nam theo số eo',
    categorySlugs: ['quan-jeans-nam', 'quan-kaki-nam', 'quan-dai-nam', 'quan-dai'],
    origin: '29',
    sizes: ladder('28', '34'),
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
  // Tu day tro xuong (ADR-222): bang theo so eo, gan rieng tung san pham, khong lam mac dinh danh muc.
  {
    key: 'women-trousers-waist',
    name: 'Quần dài nữ theo số eo',
    categorySlugs: [],
    sizes: ladder('25', '32'),
    ranges: { ...femaleWaist, INSEAM: [69, 0.5, 2] },
  },
  {
    key: 'men-shorts-waist',
    name: 'Quần short nam theo số eo',
    categorySlugs: [],
    sizes: ladder('28', '34'),
    ranges: {
      HEIGHT: [152, 3, 17],
      WEIGHT: [44, 5, 12],
      WAIST: [68, 3, 4],
      GARMENT_WAIST: [35, 1, 1],
      LENGTH: [45, 0.5, 2],
    },
  },
  {
    key: 'women-shorts-waist',
    name: 'Short jeans nữ theo số eo',
    categorySlugs: [],
    sizes: ladder('25', '30'),
    ranges: { ...femaleWaist, LENGTH: [30, 0.5, 2] },
  },
];

/** Dong so do cua mot bang mau: moi co x moi loai so do, tinh tu chuoi va vi tri co. */
export function referenceEntries(
  chart: ReferenceChart,
): Array<{ sizeCode: string; measurementCode: string; minValue: number; maxValue: number }> {
  const steps: readonly string[] = chart.sizes.every((code) =>
    (ALPHA_LADDER as readonly string[]).includes(code),
  )
    ? ALPHA_LADDER
    : WAIST_LADDER;
  const origin = steps.indexOf(chart.origin ?? chart.sizes[0] ?? '');
  return Object.entries(chart.ranges).flatMap(([measurementCode, [start, step, width, cap]]) =>
    chart.sizes.map((sizeCode) => {
      const raw = Math.round(start + step * (steps.indexOf(sizeCode) - origin));
      const minValue = cap === undefined ? raw : Math.min(raw, cap);
      return { sizeCode, measurementCode, minValue, maxValue: minValue + width };
    }),
  );
}

function normalize(value: string): string {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd');
}

/** Prefer known labels. Ambiguous products fall back only to a recognized category. */
export function referenceChartKey(product: {
  name: string;
  audience: string | null;
  category: { slug: string; parent: { slug: string } | null };
  /** Ma co dang ban: ban theo so eo thi chon bang theo so eo (ADR-222). */
  sizeCodes?: readonly string[];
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
  const codes = product.sizeCodes ?? [];
  const waistSized =
    codes.filter((code) => sizeSystemOf(code) === 'NUMERIC_WAIST').length >
    codes.filter((code) => sizeSystemOf(code) === 'ALPHA').length;
  if (/^quan[- ](?:jeans?|kaki)\b/.test(name) || category === 'quan-dai') {
    if (!femaleProduct) return 'men-trousers';
    return waistSized ? 'women-trousers-waist' : 'women-trousers';
  }
  if (/^(?:quan[- ])?short\b/.test(name) || category === 'quan-short') {
    if (!waistSized) return 'shorts';
    return femaleProduct ? 'women-shorts-waist' : 'men-shorts-waist';
  }
  return referenceCharts.find((chart) => chart.categorySlugs.includes(category))?.key;
}
