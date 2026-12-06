import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';

import { RegisterRequest } from './dto/auth-credentials.request.js';
import { PASSWORD_POLICY_MESSAGE } from './password-policy.js';

describe('RegisterRequest password policy', () => {
  it('accepts a password with eight characters, uppercase letter, and digit', async () => {
    const request = Object.assign(new RegisterRequest(), {
      email: 'customer@example.com',
      password: 'Password123',
    });

    await expect(validate(request)).resolves.toHaveLength(0);
  });

  it('rejects a password that misses the centralized strength policy', async () => {
    const request = Object.assign(new RegisterRequest(), {
      email: 'customer@example.com',
      password: 'weakpass',
    });

    const errors = await validate(request);

    expect(errors[0]?.constraints?.isStrongPassword).toBe(PASSWORD_POLICY_MESSAGE);
  });

  it('BUG-012 accepts 72 UTF-8 bytes and rejects passwords exceeding 72 UTF-8 bytes (bcrypt truncation)', async () => {
    const exact72 = Object.assign(new RegisterRequest(), {
      email: 'customer@example.com',
      password: `A1${'a'.repeat(70)}`,
    });
    await expect(validate(exact72)).resolves.toHaveLength(0);

    const ascii73 = Object.assign(new RegisterRequest(), {
      email: 'customer@example.com',
      password: `A1${'a'.repeat(71)}`,
    });
    const asciiErrors = await validate(ascii73);
    expect(asciiErrors[0]?.constraints?.isStrongPassword).toBe(PASSWORD_POLICY_MESSAGE);

    // Multi-byte UTF-8: 40 Vietnamese 'ệ' chars (3 bytes each = 120 bytes > 72)
    const multibyte = Object.assign(new RegisterRequest(), {
      email: 'customer@example.com',
      password: `A1${'ệ'.repeat(25)}`,
    });
    const multiErrors = await validate(multibyte);
    expect(multiErrors[0]?.constraints?.isStrongPassword).toBe(PASSWORD_POLICY_MESSAGE);
  });
});
