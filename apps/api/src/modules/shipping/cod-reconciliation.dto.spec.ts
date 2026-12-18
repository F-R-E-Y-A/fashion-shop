import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { describe, expect, it } from 'vitest';

import { ResolveCodReconciliationDto } from './dto/cod-reconciliation.dto.js';

describe('ResolveCodReconciliationDto (viec 146)', () => {
  const check = (note: unknown) => {
    const dto = plainToInstance(ResolveCodReconciliationDto, { note });
    return { dto, errors: validateSync(dto).map((error) => error.property) };
  };

  it('UC-12.2/AC16 ghi chu chi co khoang trang bi tu choi nhu ghi chu rong', () => {
    expect(check('').errors).toEqual(['note']);
    expect(check('   ').errors).toEqual(['note']);
    expect(check('\n\t ').errors).toEqual(['note']);
    expect(check(42).errors).toEqual(['note']);
    expect(check(undefined).errors).toEqual(['note']);
  });

  it('UC-12.2/AC16 ghi chu duoc cat khoang trang hai dau roi moi kiem do dai 1 den 500', () => {
    const ok = check('  GHN xac nhan thu thieu  ');
    expect(ok.errors).toHaveLength(0);
    expect(ok.dto.note).toBe('GHN xac nhan thu thieu');
    expect(check(`  ${'a'.repeat(500)}  `).errors).toHaveLength(0);
    expect(check('a'.repeat(501)).errors).toEqual(['note']);
  });
});
