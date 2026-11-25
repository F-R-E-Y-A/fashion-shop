import type { Prisma } from '../../../generated/prisma/client.js';
import type { SizeChartResponse } from './sizing.dto.js';

export const chartInclude = {
  entries: { include: { size: true, measurement: true } },
} satisfies Prisma.SizeChartInclude;

type ChartRow = Prisma.SizeChartGetPayload<{ include: typeof chartInclude }>;

export function chartResponse(
  row: ChartRow,
  allowedSizes?: ReadonlySet<string>,
): SizeChartResponse {
  const entries = allowedSizes
    ? row.entries.filter(({ sizeId }) => allowedSizes.has(sizeId))
    : row.entries;
  const sizes = [...new Map(entries.map(({ size }) => [size.id, size])).values()]
    .sort((a, b) => a.sortOrder - b.sortOrder || a.code.localeCompare(b.code))
    .map(({ id, code, system, sortOrder }) => ({ id, code, system, sortOrder }));
  const measurements = [
    ...new Map(entries.map(({ measurement }) => [measurement.code, measurement])).values(),
  ].sort((a, b) => a.sortOrder - b.sortOrder || a.code.localeCompare(b.code));
  return {
    id: row.id,
    name: row.name,
    fit: row.fit,
    note: row.note,
    sizes,
    measurements,
    entries: entries.map(({ sizeId, measurementCode, minValue, maxValue }) => ({
      sizeId,
      measurementCode,
      minValue,
      maxValue,
    })),
  };
}

/** Use the explicit active chart first; otherwise resolve the product's exact category. */
export function productChart(
  explicit: ChartRow | null | undefined,
  fallback: ChartRow | null | undefined,
  sizeIds: readonly string[],
): SizeChartResponse | null {
  const active = explicit?.isActive ? explicit : fallback?.isActive ? fallback : null;
  if (!active) return null;
  const chart = chartResponse(active, new Set(sizeIds));
  return chart.entries.length ? chart : null;
}
