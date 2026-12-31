import { describe, expect, it } from 'vitest';

import { buildPasswordChangedEmail, buildPasswordResetEmail } from './password-reset-email.js';
import { buildVerificationEmail } from './verification-email.js';

describe('thu cua phan he xac thuc', () => {
  const to = 'khach@example.com';
  const mails = [
    buildVerificationEmail({ to, code: '123456' }),
    buildPasswordResetEmail({ to, code: '123456' }),
    buildPasswordChangedEmail({ to, changedAt: new Date('2026-12-31T15:00:00Z') }),
  ];

  it('mang ten F.R.E.Y.A., viet co dau va khong chen hinh', () => {
    for (const mail of mails) {
      expect(mail.subject.startsWith('[F.R.E.Y.A.] ')).toBe(true);
      expect(`${mail.subject}${mail.text}${mail.html}`).not.toMatch(/Fashion Shop|<img/);
      expect(mail.text).toMatch(/[ạảãáàăâđêôơư]/);
    }
  });

  it('ma nam trong noi dung, khong nam tren tieu de de khong lo o thong bao man hinh khoa', () => {
    for (const mail of mails.slice(0, 2)) {
      expect(mail.text).toContain('123456');
      expect(mail.html).toContain('123456');
      expect(mail.subject).not.toContain('123456');
    }
  });
});
