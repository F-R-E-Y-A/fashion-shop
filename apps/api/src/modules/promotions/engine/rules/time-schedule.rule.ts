import type { PromotionContext } from '../promotion.context.js';
import type { PromotionRule, RuleEvaluationResult } from './rule.interface.js';

export interface TimeWindowConfig {
  startHour?: number; // 0-23
  endHour?: number; // 0-23
  daysOfWeek?: number[]; // 0: Chu nhat, 1: Thu 2, ..., 6: Thu 7
}

/** Gio chuan cua cua hang (Asia/Ho_Chi_Minh = UTC+7, khong co gio mua he DST) (BUG-038). */
const VIETNAM_UTC_OFFSET_MS = 7 * 60 * 60 * 1000;

function toVietnamClock(date: Date): { day: number; hour: number } {
  const shifted = new Date(date.getTime() + VIETNAM_UTC_OFFSET_MS);
  return {
    day: shifted.getUTCDay(),
    hour: shifted.getUTCHours(),
  };
}

export class TimeWindowRule implements PromotionRule {
  readonly type = 'TIME_WINDOW';

  constructor(private readonly config: TimeWindowConfig) {}

  isSatisfiedBy(context: PromotionContext): RuleEvaluationResult {
    const { day, hour: currentHour } = toVietnamClock(context.now);

    if (this.config.daysOfWeek && this.config.daysOfWeek.length > 0) {
      if (!this.config.daysOfWeek.includes(day)) {
        return {
          passed: false,
          reason: 'Khuyến mãi không áp dụng vào ngày hôm nay',
        };
      }
    }

    if (this.config.startHour !== undefined && this.config.endHour !== undefined) {
      const { startHour, endHour } = this.config;
      const inWindow =
        startHour < endHour
          ? currentHour >= startHour && currentHour < endHour
          : startHour > endHour
            ? currentHour >= startHour || currentHour < endHour
            : true;
      if (!inWindow) {
        return {
          passed: false,
          reason: `Khuyến mãi chỉ áp dụng trong khung giờ ${startHour}:00 - ${endHour}:00`,
        };
      }
    }

    return { passed: true };
  }
}
