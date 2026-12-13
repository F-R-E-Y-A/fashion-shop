import { describe, expect, it } from 'vitest';

import {
  base32Decode,
  base32Encode,
  buildOtpAuthUri,
  decryptTotpSecret,
  encryptTotpSecret,
  generateRecoveryCodes,
  generateTotpCode,
  generateTotpSecret,
  hashRecoveryCode,
  verifyTotpCode,
} from './totp.util.js';

describe('totp.util (RFC 6238 & AES-256-GCM)', () => {
  it('matches RFC 6238 SHA-1 test vectors', () => {
    // RFC 6238 Appendix B secret "12345678901234567890" -> Base32 GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ
    const secret = base32Encode(Buffer.from('12345678901234567890', 'ascii'));
    expect(secret).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
    expect(base32Decode(secret).toString('ascii')).toBe('12345678901234567890');
    // T = 59s -> 287082 (6-digit truncation of 94287082)
    expect(generateTotpCode(secret, 59_000)).toBe('287082');
    expect(verifyTotpCode(secret, '287082', 59_000)).toBe(true);
    // ±1 step drift (30s later) still verifies
    expect(verifyTotpCode(secret, '287082', 89_000)).toBe(true);
    // 2 steps away fails
    expect(verifyTotpCode(secret, '287082', 125_000)).toBe(false);
  });

  it('encrypts and decrypts TOTP secret cleanly with AES-256-GCM', () => {
    const secret = generateTotpSecret();
    const pepper = 'test-pepper-at-least-32-chars-long-0000';
    const encrypted = encryptTotpSecret(secret, pepper);
    expect(encrypted).not.toContain(secret);
    expect(decryptTotpSecret(encrypted, pepper)).toBe(secret);
    expect(() => decryptTotpSecret(encrypted, 'wrong-pepper-different-32-chars-1111')).toThrow();
  });

  it('builds valid otpauth URI and normalizes recovery codes consistently', () => {
    const uri = buildOtpAuthUri({
      issuer: 'F.R.E.Y.A.',
      accountName: 'admin@freya.test',
      secret: 'JBSWY3DPEHPK3PXP',
    });
    expect(uri).toContain('otpauth://totp/F.R.E.Y.A.:admin%40freya.test');
    expect(uri).toContain('secret=JBSWY3DPEHPK3PXP');

    const codes = generateRecoveryCodes(8);
    expect(codes).toHaveLength(8);
    expect(codes[0]).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    const pepper = 'test-pepper-at-least-32-chars-long-0000';
    const raw = codes[0]!;
    expect(hashRecoveryCode(raw, pepper)).toBe(
      hashRecoveryCode(raw.toLowerCase().replace('-', ' '), pepper),
    );
  });
});
