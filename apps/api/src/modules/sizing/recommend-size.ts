import type { SizeChartResponse } from '../products/index.js';
import type { FitSummaryResponse } from '../reviews/index.js';
import type { BodyMeasurementsDto, SizeRecommendationResponse } from './sizing.dto.js';

const FIT_EDGE = 0.8;
export const MIN_FIT_FEEDBACK = 10;
export const FIT_FEEDBACK_THRESHOLD = 0.6;
const inputFields = {
  HEIGHT: 'heightCm',
  WEIGHT: 'weightKg',
  CHEST: 'chestCm',
  WAIST: 'waistCm',
  HIP: 'hipCm',
} as const;

function unavailable(explanation: string): SizeRecommendationResponse {
  return { sizeCode: null, alternateSizeCode: null, inStock: null, explanation };
}

export function recommendSize(
  chart: SizeChartResponse | null,
  input: BodyMeasurementsDto,
  stock: ReadonlyMap<string, boolean | null>,
  fit?: FitSummaryResponse,
): SizeRecommendationResponse {
  if (!chart) return unavailable('Sản phẩm chưa có bảng cỡ phù hợp với lựa chọn này.');
  const bodyCodes = new Set(
    chart.measurements.filter(({ kind }) => kind === 'BODY').map(({ code }) => code),
  );
  const provided = Object.entries(inputFields).flatMap(([code, field]) => {
    const value = input[field];
    return bodyCodes.has(code) && value !== null && value !== undefined ? [{ code, value }] : [];
  });
  if (!Number.isFinite(input.heightCm) || !Number.isFinite(input.weightKg)) {
    return unavailable('Cần chiều cao và cân nặng để đối chiếu bảng cỡ.');
  }
  if (!bodyCodes.has('HEIGHT') || !bodyCodes.has('WEIGHT')) {
    return unavailable('Bảng cỡ này chưa có đủ khoảng chiều cao và cân nặng để gợi ý.');
  }

  const ranges = new Map(
    chart.entries.map((range) => [`${range.sizeId}/${range.measurementCode}`, range]),
  );
  const candidates = chart.sizes.flatMap((size, index) => {
    const offsets: number[] = [];
    for (const { code, value } of provided) {
      const range = ranges.get(`${size.id}/${code}`);
      if (!range || value < range.minValue || value > range.maxValue) return [];
      const center = (range.minValue + range.maxValue) / 2;
      const halfWidth = (range.maxValue - range.minValue) / 2 || 1;
      offsets.push((value - center) / halfWidth);
    }
    const score = offsets.reduce((sum, offset) => sum + Math.abs(offset), 0) / offsets.length;
    return [{ size, index, offsets, score }];
  });
  const best = [...candidates].sort((a, b) => a.score - b.score || a.index - b.index)[0];
  if (!best) return unavailable('Chưa tìm thấy cỡ khớp với số đo. Bạn có thể đối chiếu bảng cỡ.');

  let position = best.index;
  const notes = [`cỡ khớp số đo ${input.heightCm} cm, ${input.weightKg} kg là ${best.size.code}`];
  const preference = input.fitPreference === 'LOOSE' ? 1 : input.fitPreference === 'TIGHT' ? -1 : 0;
  if (
    preference &&
    best.offsets.some((offset) => offset * preference >= FIT_EDGE) &&
    candidates.some(
      ({ index, size }) => index === position + preference && size.system === best.size.system,
    )
  ) {
    position += preference;
    notes.push(preference > 0 ? 'ưu tiên mặc rộng ở biên số đo' : 'ưu tiên mặc ôm ở biên số đo');
  }

  if (fit && fit.total >= MIN_FIT_FEEDBACK) {
    const small = fit.tooSmall / fit.total;
    const large = fit.tooLarge / fit.total;
    const shift = small > FIT_FEEDBACK_THRESHOLD ? 1 : large > FIT_FEEDBACK_THRESHOLD ? -1 : 0;
    const neighbor = chart.sizes[position + shift];
    const percent = (ratio: number) => Math.round(ratio * 100);
    if (shift && neighbor?.system === best.size.system) {
      position += shift;
      notes.push(
        `${percent(shift > 0 ? small : large)}% trong ${fit.total} phản hồi nói ${shift > 0 ? 'chật nên gợi ý lên' : 'rộng nên gợi ý xuống'} một cỡ`,
      );
    } else if (fit.trueToSize > 0) {
      notes.push(`${percent(fit.trueToSize / fit.total)}% trong ${fit.total} phản hồi nói vừa`);
    }
  }

  const chosen = chart.sizes[position];
  const inStock = stock.get(chosen.id) ?? null;
  const alternative =
    inStock === false
      ? [chart.sizes[position + 1], chart.sizes[position - 1]].find(
          (size) => size && size.system === chosen.system && stock.get(size.id) === true,
        )
      : undefined;
  if (inStock === false) {
    notes.push(
      alternative
        ? `cỡ này đã hết hàng, có thể cân nhắc cỡ ${alternative.code}`
        : 'cỡ này đã hết hàng',
    );
  }
  return {
    sizeCode: chosen.code,
    inStock,
    alternateSizeCode: alternative?.code ?? null,
    explanation: `${chosen.code} · ${notes.join(' · ')}.`,
  };
}
