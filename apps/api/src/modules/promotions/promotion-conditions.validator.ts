import {
  registerDecorator,
  type ValidationArguments,
  type ValidationOptions,
} from 'class-validator';

import { CustomerSegment } from './engine/index.js';

/** Tran Decimal(12, 2) trong PostgreSQL: 9.999.999.999,99 (BUG-035). */
export const MAX_DECIMAL_12_2 = 9_999_999_999.99;
export const MAX_INT32 = 2_147_483_647;
export const MAX_PAGE = 100_000;
const MAX_CONDITION_DEPTH = 10;

const VALID_SEGMENTS = new Set<string>(Object.values(CustomerSegment));
const VALID_RULE_TYPES = new Set([
  'AND',
  'OR',
  'NOT',
  'CUSTOMER_SEGMENT',
  'MIN_ORDER_AMOUNT',
  'MIN_ITEM_COUNT',
  'CATEGORY',
  'TIME_WINDOW',
]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function parseNonNegativeMoney(value: unknown): number | null {
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0 || value > MAX_DECIMAL_12_2) return null;
    return value;
  }
  if (typeof value === 'string') {
    if (!/^\d+(\.\d{1,2})?$/u.test(value)) return null;
    const num = Number(value);
    if (!Number.isFinite(num) || num < 0 || num > MAX_DECIMAL_12_2) return null;
    return num;
  }
  return null;
}

/**
 * Kiem tra chuoi tien khong am va nam trong mien Decimal(12, 2) (BUG-035).
 * Van giu nguyen cac kiem tra nghiep vu (> 0, <= 100%...) trong service de thong bao khong doi.
 */
export function IsBoundedMoneyString(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isBoundedMoneyString',
      target: object.constructor,
      propertyName,
      options: validationOptions,
      validator: {
        validate(value: unknown) {
          return typeof value === 'string' && parseNonNegativeMoney(value) !== null;
        },
        defaultMessage(args: ValidationArguments) {
          return `${args.property} phải là chuỗi số không âm hợp lệ và không vượt quá 9.999.999.999,99`;
        },
      },
    });
  };
}

function validateTiers(rawTiers: unknown): string | null {
  if (!Array.isArray(rawTiers) || rawTiers.length === 0) {
    return 'Danh sách bậc giảm giá (tiers) phải là mảng không rỗng';
  }
  for (const tier of rawTiers) {
    if (!isPlainObject(tier)) {
      return 'Mỗi bậc trong tiers phải là một đối tượng hợp lệ';
    }
    if (parseNonNegativeMoney(tier.minAmount) === null) {
      return 'Mỗi bậc giảm giá phải có minAmount là số không âm hợp lệ';
    }
    const discount = parseNonNegativeMoney(tier.discount);
    if (discount === null || discount <= 0) {
      return 'Mỗi bậc giảm giá phải có discount lớn hơn 0 và hợp lệ';
    }
    if (tier.isPercentage !== undefined && typeof tier.isPercentage !== 'boolean') {
      return 'Thuộc tính isPercentage trong bậc giảm giá phải là kiểu boolean';
    }
    if (tier.isPercentage === true && discount > 100) {
      return 'Mức giảm phần trăm theo bậc không được vượt quá 100%';
    }
  }
  return null;
}

/**
 * Kiem tra de quy cau truc JsonB `conditions` khi tao/sua khuyen mai (BUG-028).
 * Tra null neu hop le, nguoc lai tra thong bao loi cu the de DTO/service tra 400.
 */
export function validatePromotionConditions(conditions: unknown, depth = 0): string | null {
  if (conditions === null || conditions === undefined) return null;
  if (depth > MAX_CONDITION_DEPTH) {
    return `Điều kiện khuyến mãi lồng quá sâu (tối đa ${MAX_CONDITION_DEPTH} cấp)`;
  }
  if (!isPlainObject(conditions)) {
    return 'Điều kiện khuyến mãi (conditions) phải là một đối tượng JSON hợp lệ';
  }

  const keys = Object.keys(conditions);
  if (keys.length === 0) return null;

  if ('tiers' in conditions && conditions.tiers !== undefined) {
    const tierError = validateTiers(conditions.tiers);
    if (tierError) return tierError;
  }

  if ('type' in conditions && conditions.type !== undefined) {
    if (typeof conditions.type !== 'string' || !conditions.type.trim()) {
      return 'Loại điều kiện (conditions.type) phải là chuỗi hợp lệ';
    }
    const ruleType = conditions.type.trim().toUpperCase();
    if (!VALID_RULE_TYPES.has(ruleType)) {
      return `Loại điều kiện không được hỗ trợ: ${conditions.type}`;
    }

    switch (ruleType) {
      case 'AND':
      case 'OR': {
        if (!Array.isArray(conditions.rules)) {
          return `Điều kiện ${ruleType} phải có mảng rules hợp lệ`;
        }
        for (const child of conditions.rules) {
          if (!isPlainObject(child)) {
            return `Mỗi phần tử trong ${ruleType}.rules phải là một đối tượng điều kiện`;
          }
          const err = validatePromotionConditions(child, depth + 1);
          if (err) return err;
        }
        return null;
      }
      case 'NOT': {
        if (!isPlainObject(conditions.rule)) {
          return 'Điều kiện NOT phải có thuộc tính rule là một đối tượng điều kiện';
        }
        return validatePromotionConditions(conditions.rule, depth + 1);
      }
      case 'CUSTOMER_SEGMENT': {
        if (conditions.segment !== undefined) {
          if (
            typeof conditions.segment !== 'string' ||
            !VALID_SEGMENTS.has(conditions.segment.toUpperCase())
          ) {
            return 'Phân khúc khách hàng (segment) trong điều kiện không hợp lệ';
          }
        }
        if (
          conditions.minSpent !== undefined &&
          parseNonNegativeMoney(conditions.minSpent) === null
        ) {
          return 'Điều kiện minSpent phải là số tiền không âm hợp lệ';
        }
        if (
          conditions.minOrders !== undefined &&
          (typeof conditions.minOrders !== 'number' ||
            !Number.isInteger(conditions.minOrders) ||
            conditions.minOrders < 0 ||
            conditions.minOrders > MAX_INT32)
        ) {
          return 'Điều kiện minOrders phải là số nguyên không âm hợp lệ';
        }
        if (
          conditions.userIds !== undefined &&
          (!Array.isArray(conditions.userIds) ||
            conditions.userIds.some((id) => typeof id !== 'string' || !id.trim()))
        ) {
          return 'Điều kiện userIds phải là mảng chuỗi ID người dùng hợp lệ';
        }
        return null;
      }
      case 'MIN_ORDER_AMOUNT': {
        if (parseNonNegativeMoney(conditions.value) === null) {
          return 'Điều kiện MIN_ORDER_AMOUNT phải có value là số tiền không âm hợp lệ';
        }
        return null;
      }
      case 'MIN_ITEM_COUNT': {
        if (
          typeof conditions.minItems !== 'number' ||
          !Number.isInteger(conditions.minItems) ||
          conditions.minItems < 1 ||
          conditions.minItems > MAX_INT32
        ) {
          return 'Điều kiện MIN_ITEM_COUNT phải có minItems là số nguyên dương';
        }
        return null;
      }
      case 'CATEGORY': {
        if (
          !Array.isArray(conditions.categorySlugs) ||
          conditions.categorySlugs.length === 0 ||
          conditions.categorySlugs.some((slug) => typeof slug !== 'string' || !slug.trim())
        ) {
          return 'Điều kiện CATEGORY phải có categorySlugs là mảng chuỗi không rỗng';
        }
        return null;
      }
      case 'TIME_WINDOW': {
        const checkHour = (h: unknown) =>
          typeof h === 'number' && Number.isInteger(h) && h >= 0 && h <= 23;
        if (conditions.startHour !== undefined && !checkHour(conditions.startHour)) {
          return 'Điều kiện TIME_WINDOW.startHour phải là số nguyên từ 0 đến 23';
        }
        if (conditions.endHour !== undefined && !checkHour(conditions.endHour)) {
          return 'Điều kiện TIME_WINDOW.endHour phải là số nguyên từ 0 đến 23';
        }
        if ((conditions.startHour !== undefined) !== (conditions.endHour !== undefined)) {
          return 'Điều kiện TIME_WINDOW phải truyền đủ cả startHour và endHour';
        }
        if (
          conditions.daysOfWeek !== undefined &&
          (!Array.isArray(conditions.daysOfWeek) ||
            conditions.daysOfWeek.some(
              (d) => typeof d !== 'number' || !Number.isInteger(d) || d < 0 || d > 6,
            ))
        ) {
          return 'Điều kiện TIME_WINDOW.daysOfWeek phải là mảng số nguyên từ 0 đến 6';
        }
        return null;
      }
      default:
        return `Loại điều kiện không được hỗ trợ: ${conditions.type}`;
    }
  }

  let matchedShorthand = 'tiers' in conditions && conditions.tiers !== undefined;
  if ('and' in conditions && conditions.and !== undefined) {
    matchedShorthand = true;
    if (!Array.isArray(conditions.and)) {
      return 'Điều kiện and phải là mảng điều kiện hợp lệ';
    }
    for (const child of conditions.and) {
      if (!isPlainObject(child)) return 'Mỗi phần tử trong and phải là một đối tượng điều kiện';
      const err = validatePromotionConditions(child, depth + 1);
      if (err) return err;
    }
  }
  if ('or' in conditions && conditions.or !== undefined) {
    matchedShorthand = true;
    if (!Array.isArray(conditions.or)) {
      return 'Điều kiện or phải là mảng điều kiện hợp lệ';
    }
    for (const child of conditions.or) {
      if (!isPlainObject(child)) return 'Mỗi phần tử trong or phải là một đối tượng điều kiện';
      const err = validatePromotionConditions(child, depth + 1);
      if (err) return err;
    }
  }

  if (!matchedShorthand) {
    return 'Cấu trúc điều kiện (conditions) không hợp lệ: thiếu type, and, or hoặc tiers';
  }
  return null;
}

export function IsValidPromotionConditions(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isValidPromotionConditions',
      target: object.constructor,
      propertyName,
      options: validationOptions,
      validator: {
        validate(value: unknown) {
          return validatePromotionConditions(value) === null;
        },
        defaultMessage(args: ValidationArguments) {
          return (
            validatePromotionConditions(args.value) ??
            'Cấu trúc điều kiện khuyến mãi (conditions) không hợp lệ'
          );
        },
      },
    });
  };
}
