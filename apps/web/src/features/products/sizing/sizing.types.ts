export type ChartFit = 'SLIM' | 'REGULAR' | 'OVERSIZE';
export type FitPreference = 'TIGHT' | 'REGULAR' | 'LOOSE';

export interface Measurement {
  code: string;
  name: string;
  kind: 'BODY' | 'GARMENT';
  unit: string;
  howToMeasure: string;
  sortOrder: number;
}

export interface ChartSize {
  id: string;
  code: string;
  system: 'ALPHA' | 'NUMERIC_WAIST' | 'FREE';
  sortOrder: number;
}

export interface ChartCell {
  sizeId: string;
  measurementCode: string;
  minValue: number;
  maxValue: number;
}

export interface SizeChart {
  id: string;
  name: string;
  fit: ChartFit;
  note: string | null;
  sizes: ChartSize[];
  measurements: Measurement[];
  entries: ChartCell[];
}

export interface BodyMeasurements {
  heightCm: number;
  weightKg: number;
  chestCm: number | null;
  waistCm: number | null;
  hipCm: number | null;
  fitPreference: FitPreference;
}

export interface SizeRecommendation {
  sizeCode: string | null;
  inStock: boolean | null;
  alternateSizeCode: string | null;
  explanation: string;
}
