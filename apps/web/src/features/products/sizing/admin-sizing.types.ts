import type { ChartCell, ChartFit, ChartSize, Measurement, SizeChart } from './sizing.types.js';

export interface ChartSummary {
  id: string;
  name: string;
  fit: ChartFit;
  isActive: boolean;
}

export interface AdminChart extends SizeChart {
  categoryId: string | null;
  isActive: boolean;
  version: number;
}

export interface ChartOptions {
  sizes: ChartSize[];
  measurements: Measurement[];
  categories: { id: string; name: string; slug: string; defaultSizeChartId: string | null }[];
}

export interface ChartProduct {
  id: string;
  name: string;
  sizeChartId: string | null;
  inherited: boolean;
}

export interface ChartInput {
  name: string;
  fit: ChartFit;
  categoryId: string | null;
  note: string | null;
  isActive: boolean;
  entries: ChartCell[];
}

export const chartFitLabels: Record<ChartFit, string> = {
  SLIM: 'Ôm',
  REGULAR: 'Tiêu chuẩn',
  OVERSIZE: 'Rộng',
};
