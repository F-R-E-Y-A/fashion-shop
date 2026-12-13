import {
  CategoryRule,
  MinItemCountRule,
  MinOrderAmountRule,
} from '../rules/cart-conditions.rule.js';
import {
  AndCompositeRule,
  NotRule,
  OrCompositeRule,
  PassAllRule,
} from '../rules/composite.rule.js';
import { CustomerSegmentRule } from '../rules/customer-segment.rule.js';
import type { PromotionRule } from '../rules/rule.interface.js';
import { TimeWindowRule } from '../rules/time-schedule.rule.js';

const MAX_RULE_DEPTH = 10;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export class PromotionRuleFactory {
  static createRule(config?: Record<string, unknown> | null, depth = 0): PromotionRule {
    if (depth > MAX_RULE_DEPTH || !isPlainRecord(config)) {
      return new PassAllRule();
    }

    const type = typeof config.type === 'string' ? config.type.trim().toUpperCase() : undefined;

    switch (type) {
      case 'AND': {
        const rules = Array.isArray(config.rules)
          ? config.rules.filter(isPlainRecord).map((r) => this.createRule(r, depth + 1))
          : [];
        return new AndCompositeRule(rules);
      }
      case 'OR': {
        const rules = Array.isArray(config.rules)
          ? config.rules.filter(isPlainRecord).map((r) => this.createRule(r, depth + 1))
          : [];
        return new OrCompositeRule(rules);
      }
      case 'NOT': {
        const rule = isPlainRecord(config.rule)
          ? this.createRule(config.rule, depth + 1)
          : new PassAllRule();
        return new NotRule(rule);
      }
      case 'CUSTOMER_SEGMENT': {
        return new CustomerSegmentRule({
          segment: typeof config.segment === 'string' ? config.segment : 'ALL',
          minSpent:
            typeof config.minSpent === 'string' || typeof config.minSpent === 'number'
              ? config.minSpent
              : undefined,
          minOrders: typeof config.minOrders === 'number' ? config.minOrders : undefined,
          userIds: Array.isArray(config.userIds)
            ? config.userIds.filter((id): id is string => typeof id === 'string')
            : undefined,
        });
      }
      case 'MIN_ORDER_AMOUNT': {
        const rawValue =
          typeof config.value === 'string' || typeof config.value === 'number' ? config.value : 0;
        return new MinOrderAmountRule(rawValue);
      }
      case 'MIN_ITEM_COUNT': {
        return new MinItemCountRule(typeof config.minItems === 'number' ? config.minItems : 1);
      }
      case 'CATEGORY': {
        const categorySlugs = Array.isArray(config.categorySlugs)
          ? config.categorySlugs.filter((s): s is string => typeof s === 'string')
          : [];
        return new CategoryRule(categorySlugs);
      }
      case 'TIME_WINDOW': {
        return new TimeWindowRule({
          startHour: typeof config.startHour === 'number' ? config.startHour : undefined,
          endHour: typeof config.endHour === 'number' ? config.endHour : undefined,
          daysOfWeek: Array.isArray(config.daysOfWeek)
            ? config.daysOfWeek.filter((d): d is number => typeof d === 'number')
            : undefined,
        });
      }
      default: {
        if (Array.isArray(config.and)) {
          return new AndCompositeRule(
            config.and.filter(isPlainRecord).map((r) => this.createRule(r, depth + 1)),
          );
        }
        if (Array.isArray(config.or)) {
          return new OrCompositeRule(
            config.or.filter(isPlainRecord).map((r) => this.createRule(r, depth + 1)),
          );
        }
        return new PassAllRule();
      }
    }
  }
}
